import axios, { AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig,} from "axios";
import { ZodError, type ZodType } from "zod";
import { API_BASE_URL, apiErrorSchema, CSRF_HEADER, csrfCookieName, PERSONA_HEADER } from "@salgaapp/shared";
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

// Modo persona: o header com o nutricionista-alvo vai em todas as
// requisições de dados do nutricionista (pacientes, agenda, financeiro,
// relatórios, planos, alimentos, configurações, notificações...), para
// o admin ver e operar os dados do alvo em todas as telas (ver
// docs/decisoes.md). A API revalida o header a cada requisição (admin
// + alvo existente); um alvo inválido vira 422.
const ROTAS_SEM_PERSONA = ["/auth", "/admin", "/webhooks", "/public"];

// Ações bloqueadas em persona na API (ver docs/decisoes.md): o header
// não vai nelas — a API responde 403 se ele chegar por outro caminho.
// São as ações que mexem na identidade (senha, logo, dados de
// cadastro com CPF/endereço) ou no dinheiro (checkout e portal da
// assinatura) do nutricionista-alvo.
const ACOES_BLOQUEADAS_EM_PERSONA: { method: string; url: string }[] = [
  { method: "post", url: "/me/password" },
  { method: "post", url: "/me/sessions/revoke-others" },
  { method: "post", url: "/me/email/change-request" },
  { method: "post", url: "/me/email/confirm" },
  { method: "post", url: "/me/email/cancel" },
  { method: "post", url: "/me/logo" },
  { method: "delete", url: "/me/logo" },
  { method: "get", url: "/me/cadastro" },
  { method: "patch", url: "/me/cadastro" },
  // LGPD: consentir e pedir exclusão/exportação são atos do dono.
  { method: "get", url: "/me/termos" },
  { method: "post", url: "/me/consentimento" },
  { method: "get", url: "/me/pedidos-lgpd" },
  { method: "post", url: "/me/pedidos-lgpd" },
  // Tour de boas-vindas: o "já vi" é do dono da sessão, nunca do alvo.
  { method: "get", url: "/me/tour" },
  { method: "post", url: "/me/tour/visto" },
  { method: "post", url: "/me/subscription/checkout" },
  { method: "post", url: "/me/subscription/portal" },
];

type PersonaRequestConfig = InternalAxiosRequestConfig & {
  skipPersona?: boolean;
};

function levaHeaderPersona(config: PersonaRequestConfig): boolean {
  const url = config.url ?? "";
  if (config.skipPersona) return false;
  if (ROTAS_SEM_PERSONA.some((prefixo) => url.startsWith(prefixo))) {
    return false;
  }
  const method = (config.method ?? "get").toLowerCase();
  if (
    ACOES_BLOQUEADAS_EM_PERSONA.some(
      (acao) => acao.method === method && acao.url === url,
    )
  ) {
    return false;
  }
  return true;
}

// CSRF (double-submit): a API emite o token no cookie `nutri_csrf`
// (legível pelo JS; `__Host-nutri_csrf` quando Secure — produção/HTTPS,
// mesmo critério dos cookies de sessão) e exige o mesmo valor no header `x-csrf-token` em
// toda mutação autenticada por cookie. Como todas as chamadas do web
// passam por este cliente (inclusive upload de logo e importação CSV,
// que usam apiRequest com FormData), anexar aqui cobre tudo. O cookie
// é lido a cada requisição porque o token rotaciona no login/refresh.
const METODOS_MUTACAO = new Set(["post", "put", "patch", "delete"]);

function lerTokenCsrf(): string | undefined {
  if (typeof document === "undefined") return undefined;
  // Mesmo critério da API (B5): página HTTPS lê só o `__Host-`, dev
  // HTTP lê só o nome sem prefixo — sem fallback entre os dois.
  const nomeCookie = csrfCookieName(window.location.protocol === "https:");
  for (const parte of document.cookie.split(";")) {
    const [nome, ...resto] = parte.trim().split("=");
    if (nome === nomeCookie) return decodeURIComponent(resto.join("="));
  }
  return undefined;
}

api.interceptors.request.use((config) => {
  const persona = usePersonaStore.getState().persona;
  if (persona && levaHeaderPersona(config as PersonaRequestConfig)) {
    config.headers.set(PERSONA_HEADER, persona.nutricionistaId);
  }
  const method = (config.method ?? "get").toLowerCase();
  if (METODOS_MUTACAO.has(method)) {
    const token = lerTokenCsrf();
    if (token) config.headers.set(CSRF_HEADER, token);
  }
  return config;
});

type ApiRequestConfig<T> = Omit<AxiosRequestConfig, "url"> & {
  // Schema zod opcional para validar a resposta em runtime
  schema?: ZodType<T>;
  // Não envia o header de persona nesta requisição: para as leituras de
  // identidade do próprio admin (AuthBoundary, Administração e
  // Auditoria leem /me para saber quem está logado, não o alvo).
  skipPersona?: boolean;
};

export async function apiRequest<T>(
  path: string,
  { schema, skipPersona, ...config }: ApiRequestConfig<T> = {}
): Promise<T> {
  try {
    const { data } = await api.request<unknown>({
      url: path,
      ...config,
      ...(skipPersona ? { skipPersona: true } : {}),
    } as AxiosRequestConfig);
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
    parsed.success ? parsed.data.mensagem : "Não foi possível carregar os dados.",
    error.response.status,
    error.response.data
  );
}

// ---------- Refresh de sessão ----------

type RetryableConfig = InternalAxiosRequestConfig & {
  _retry?: boolean;
  _csrfRetry?: boolean;
};

// Rotas que nunca devem disparar refresh (senão entra em loop)
const AUTH_PATHS = ["/auth/login", "/auth/refresh"];

let refreshPromise: Promise<void> | null = null;

function refreshSession(): Promise<void> {
  // Todas as requisições que levarem 401 ao mesmo tempo compartilham UMA renovação
  // a API exige Content-Type: application/json em todo o POST por isso as {}, axios irá transformar e setar o header
  refreshPromise ??= postRefresh(false)
    .then(() => undefined)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

async function postRefresh(isRetry: boolean): Promise<void> {
  // axios "puro": não passa pelos interceptors, então o header CSRF
  // (refresh autentica por cookie) vai manualmente aqui.
  const token = lerTokenCsrf();
  try {
    await axios.post(`${API_BASE_URL}/auth/refresh`, {}, {
      withCredentials: true,
      ...(token ? { headers: { [CSRF_HEADER]: token } } : {}),
    });
  } catch (error) {
    // Sessão anterior à proteção CSRF (sem o cookie): a API responde
    // 403 emitindo um token novo — refaz uma vez já com ele.
    if (!isRetry && isCsrfError(error)) return postRefresh(true);
    throw error;
  }
}

function isCsrfError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  const data = error.response?.data as { codigo?: unknown } | undefined;
  return error.response?.status === 403 && data?.codigo === "CSRF_INVALIDO";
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

    // 403 de CSRF: a mutação não executou e a resposta emitiu um token
    // novo no cookie (sessão antiga sem cookie, cookie apagado) —
    // refaz uma vez; o interceptor de requisição relê o cookie.
    if (original && !original._csrfRetry && isCsrfError(error)) {
      original._csrfRetry = true;
      return api.request(original);
    }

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