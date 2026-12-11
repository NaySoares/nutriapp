import axios, { AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig,} from "axios";
import { ZodError, type ZodType } from "zod";
import { API_BASE_URL, apiErrorSchema, PERSONA_HEADER } from "@salgaapp/shared";
import { usePersonaStore } from "../stores/persona-store";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly payload?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 15_000,
});

// Modo persona: o header com o nutricionista-alvo só vai nas
// requisições de agenda — a única superfície da persona nesta PR (ver
// docs/decisoes.md). Outras rotas não leem o header, então o admin
// continua vendo os próprios dados nelas. A API revalida o header a
// cada requisição (admin + alvo existente); um alvo inválido vira 422.
api.interceptors.request.use((config) => {
  const persona = usePersonaStore.getState().persona;
  if (persona && config.url?.startsWith("/appointments")) {
    config.headers.set(PERSONA_HEADER, persona.nutricionistaId);
  }
  return config;
});

type ApiRequestConfig<T> = Omit<AxiosRequestConfig, "url"> & {
  // Schema zod opcional para validar a resposta em runtime
  schema?: ZodType<T>;
};

export async function apiRequest<T>(
  path: string,
  { schema, ...config }: ApiRequestConfig<T> = {}
): Promise<T> {
  try {
    const { data } = await api.request<unknown>({ url: path, ...config });
    return schema ? schema.parse(data) : (data as T);
  } catch (error) {
    if (axios.isAxiosError(error)) {
      throw toApiError(error);
    }
    if (error instanceof ZodError) {
      // Resposta fora do contrato (ex.: web com o shared desatualizado):
      // o JSON cru do Zod nunca chega à UI — vira mensagem genérica.
      throw new ApiError("Resposta inválida do servidor. Tente novamente.");
    }
    throw error; // bug próprio
  }
}

function toApiError(error: AxiosError): ApiError {
  if (!error.response) {
    return error.code === "ECONNABORTED"
      ? new ApiError("A requisição demorou demais. Tente novamente.")
      : new ApiError("Não foi possível conectar à API.");
  }

  const parsed = apiErrorSchema.safeParse(error.response.data);
  return new ApiError(
    parsed.success ? parsed.data.mensagem : "Não foi possível carregar dos dados.",
    error.response.status,
    error.response.data
  );
}

// ---------- Refresh de sessão ----------

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

// Rotas que nunca devem disparar refresh (senão entra em loop)
const AUTH_PATHS = ["/auth/login", "/auth/refresh"];

let refreshPromise: Promise<void> | null = null;

function refreshSession(): Promise<void> {
  // Todas as requisições que levarem 401 ao mesmo tempo compartilham UMA renovação
  // a API exige Content-Type: application/json em todo o POST por isso as {}, axios irá transformar e setar o header
  refreshPromise ??= axios
    .post(`${API_BASE_URL}/auth/refresh`, {}, { withCredentials: true }) // axios "puro": não passa pelos interceptors
    .then(() => undefined)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

type SessionExpiredHandler = () => void;
let onSessionExpired: SessionExpiredHandler = () => {};

export function setSessionExpiredHandler(handler: SessionExpiredHandler) {
  onSessionExpired = handler;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryableConfig | undefined;

    const shouldRefresh =
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !AUTH_PATHS.some((p) => original.url?.startsWith(p));

    if (!shouldRefresh) {
      return Promise.reject(error);
    }

    original._retry = true;

    try {
      await refreshSession();
    } catch {
      onSessionExpired();
      return Promise.reject(error); // devolve o 401 original
    }

    return api.request(original); // refaz a requisição com o cookie novo
  }
);