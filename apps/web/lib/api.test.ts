// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { z } from "zod";
import { api, apiRequest, ApiError, setSessionExpiredHandler } from "./api";
import { usePersonaStore } from "../stores/persona-store";

// Mock do axios: a instância criada por axios.create é controlada aqui,
// assim como axios.post (usado no refresh) e axios.isAxiosError.
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  request: vi.fn(),
  interceptorUse: vi.fn(),
  requestInterceptorUse: vi.fn(),
  isAxiosError: vi.fn(),
  post: vi.fn(),
}));

vi.mock("axios", () => {
  const mockInstance = {
    request: mocks.request,
    interceptors: {
      response: { use: mocks.interceptorUse },
      request: { use: mocks.requestInterceptorUse },
    },
  };
  mocks.create.mockImplementation(() => mockInstance);
  return {
    default: {
      create: mocks.create,
      isAxiosError: mocks.isAxiosError,
      post: mocks.post,
    },
  };
});

// O handler do interceptor de requisição é registrado na importação do
// módulo; captura aqui, antes de qualquer beforeEach limpar os mocks.
const requestInterceptorHandler = mocks.requestInterceptorUse.mock.calls[0]?.[0] as
  | ((config: {
      url?: string;
      headers: { set: (name: string, value: string) => void };
    }) => {
      url?: string;
      headers: { set: (name: string, value: string) => void };
    })
  | undefined;

const PERSONA_ALVO = {
  nutricionistaId: "00000000-0000-4000-8000-000000000010",
  nome: "Ana Souza",
  email: "ana@example.com",
};

const okBody = { codigo: "ERRO_EXEMPLO", mensagem: "Algo deu errado." };

function axiosError(partial: Record<string, unknown> = {}) {
  return {
    isAxiosError: true,
    response: { status: 400, data: okBody },
    ...partial,
  };
}

describe("api (instância axios)", () => {
  it("cria a instância com baseURL /api, credenciais e timeout de 15s", () => {
    expect(mocks.create).toHaveBeenCalledWith({
      baseURL: "/api",
      withCredentials: true,
      timeout: 15_000,
    });
  });

  it("registra um interceptor de resposta", () => {
    expect(mocks.interceptorUse).toHaveBeenCalledTimes(1);
    expect(typeof mocks.interceptorUse.mock.calls[0]![1]).toBe("function");
  });

  it("registra um interceptor de requisição (persona)", () => {
    expect(mocks.requestInterceptorUse).toHaveBeenCalledTimes(1);
    expect(typeof requestInterceptorHandler).toBe("function");
  });

  it("anexa o header de persona nas requisições de dados do nutricionista", () => {
    usePersonaStore.setState({ persona: PERSONA_ALVO });
    const set = vi.fn();
    for (const url of [
      "/appointments",
      "/patients",
      "/patients/1/measurements",
      "/finance/entries",
      "/plan-templates",
      "/meals",
      "/foods",
      "/me",
      "/me/settings",
      "/me/subscription",
      "/reports/overview",
      "/notifications",
    ]) {
      const config = { url, headers: { set } };
      expect(requestInterceptorHandler!(config)).toBe(config);
      expect(set).toHaveBeenCalledWith(
        "x-persona-nutricionista",
        PERSONA_ALVO.nutricionistaId
      );
      set.mockClear();
    }
    usePersonaStore.setState({ persona: null });
  });

  it("não anexa o header de persona nas rotas de admin, auth, webhook e identidade", () => {
    usePersonaStore.setState({ persona: PERSONA_ALVO });
    const set = vi.fn();
    for (const config of [
      { url: "/admin/notificacoes", headers: { set } },
      { url: "/auth/login", headers: { set } },
      { url: "/webhooks/asaas", headers: { set } },
      { url: "/me/password", method: "POST", headers: { set } },
      { url: "/me/logo", method: "POST", headers: { set } },
      { url: "/me/logo", method: "DELETE", headers: { set } },
      { url: "/me/subscription/checkout", method: "POST", headers: { set } },
      { url: "/me/subscription/portal", method: "POST", headers: { set } },
    ]) {
      requestInterceptorHandler!(config);
      expect(set).not.toHaveBeenCalled();
      set.mockClear();
    }
    // Nem com skipPersona (leituras de identidade do próprio admin).
    requestInterceptorHandler!({
      url: "/me",
      headers: { set },
      skipPersona: true,
    } as never);
    expect(set).not.toHaveBeenCalled();
    usePersonaStore.setState({ persona: null });
  });

  it("não anexa o header de persona sem persona ativa", () => {
    usePersonaStore.setState({ persona: null });
    const set = vi.fn();
    const config = { url: "/appointments", headers: { set } };

    requestInterceptorHandler!(config);
    expect(set).not.toHaveBeenCalled();
  });

  it("anexa o header CSRF (cookie nutri_csrf) nas mutações, não nos GETs", () => {
    document.cookie = "nutri_csrf=token-csrf-de-teste; path=/";
    try {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        const set = vi.fn();
        requestInterceptorHandler!({
          url: "/patients",
          method,
          headers: { set },
        } as never);
        expect(set).toHaveBeenCalledWith(
          "x-csrf-token",
          "token-csrf-de-teste",
        );
      }
      const set = vi.fn();
      requestInterceptorHandler!({
        url: "/patients",
        method: "GET",
        headers: { set },
      } as never);
      expect(set).not.toHaveBeenCalledWith(
        "x-csrf-token",
        expect.anything(),
      );
    } finally {
      document.cookie =
        "nutri_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    }
  });
});

describe("apiRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAxiosError.mockImplementation(
      (error: unknown) =>
        Boolean((error as { isAxiosError?: boolean } | null)?.isAxiosError),
    );
  });

  it("devolve os dados da resposta", async () => {
    mocks.request.mockResolvedValue({ data: { nome: "Ana" } });
    await expect(apiRequest("/patients")).resolves.toEqual({ nome: "Ana" });
    expect(mocks.request).toHaveBeenCalledWith({ url: "/patients" });
  });

  it("repassa method, params e headers para o axios", async () => {
    mocks.request.mockResolvedValue({ data: null });
    await apiRequest("/patients", {
      method: "POST",
      params: { q: "ana" },
      headers: { "X-Teste": "1" },
    });
    expect(mocks.request).toHaveBeenCalledWith({
      url: "/patients",
      method: "POST",
      params: { q: "ana" },
      headers: { "X-Teste": "1" },
    });
  });

  it("valida a resposta com o schema zod quando informado", async () => {
    const schema = z.object({ nome: z.string() });
    mocks.request.mockResolvedValue({ data: { nome: "Ana" } });
    await expect(apiRequest("/patients/1", { schema })).resolves.toEqual({
      nome: "Ana",
    });
  });

  it("lança ApiError genérico (sem o JSON cru do zod) quando a resposta não passa no schema", async () => {
    const schema = z.object({ nome: z.string() });
    mocks.request.mockResolvedValue({ data: { nome: 123 } });
    const error = (await apiRequest("/patients/1", { schema }).catch(
      (e) => e,
    )) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("Resposta inválida do servidor. Tente novamente.");
    expect(error.message).not.toContain("invalid_type");
  });

  it("lança ApiError de conexão quando não há resposta", async () => {
    mocks.request.mockRejectedValue({ isAxiosError: true });
    const error = (await apiRequest("/patients").catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("Não foi possível conectar à API.");
    expect(error.status).toBeUndefined();
  });

  it("lança ApiError de timeout quando o código é ECONNABORTED", async () => {
    mocks.request.mockRejectedValue({
      isAxiosError: true,
      code: "ECONNABORTED",
    });
    const error = (await apiRequest("/patients").catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("A requisição demorou demais. Tente novamente.");
  });

  it("usa mensagem, status e payload do corpo de erro da API", async () => {
    mocks.request.mockRejectedValue(axiosError());
    const error = (await apiRequest("/patients").catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("Algo deu errado.");
    expect(error.status).toBe(400);
    expect(error.payload).toEqual(okBody);
  });

  it("usa mensagem genérica quando o corpo de erro não segue o schema", async () => {
    mocks.request.mockRejectedValue(
      axiosError({ response: { status: 500, data: { erro: "x" } } }),
    );
    const error = (await apiRequest("/patients").catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("Não foi possível carregar os dados.");
    expect(error.status).toBe(500);
    expect(error.payload).toEqual({ erro: "x" });
  });

  it("relança erros que não são do axios sem transformar", async () => {
    const boom = new Error("bug próprio");
    mocks.request.mockRejectedValue(boom);
    await expect(apiRequest("/patients")).rejects.toBe(boom);
  });
});

describe("ApiError", () => {
  it("carrega mensagem, status e payload e tem nome ApiError", () => {
    const error = new ApiError("falhou", 404, { codigo: "X" });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("ApiError");
    expect(error.message).toBe("falhou");
    expect(error.status).toBe(404);
    expect(error.payload).toEqual({ codigo: "X" });
  });

  it("aceita status e payload opcionais", () => {
    const error = new ApiError("falhou");
    expect(error.status).toBeUndefined();
    expect(error.payload).toBeUndefined();
  });
});

describe("interceptor de refresh de sessão", () => {
  // O handler de rejeição registrado no interceptor no import do módulo.
  const errorHandler = mocks.interceptorUse.mock.calls[0]![1] as (
    error: unknown,
  ) => Promise<unknown>;
  const successHandler = mocks.interceptorUse.mock.calls[0]![0] as (
    response: unknown,
  ) => unknown;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAxiosError.mockImplementation(
      (error: unknown) =>
        Boolean((error as { isAxiosError?: boolean } | null)?.isAxiosError),
    );
    setSessionExpiredHandler(() => {});
  });

  it("devolve a resposta sem alteração no caminho de sucesso", () => {
    const response = { data: "ok" };
    expect(successHandler(response)).toBe(response);
  });

  it("renova a sessão e refaz a requisição original no 401", async () => {
    const original = { url: "/patients", method: "GET" };
    const error = { isAxiosError: true, response: { status: 401 }, config: original };
    mocks.post.mockResolvedValue({ data: {} });
    mocks.request.mockResolvedValue({ data: "refeita" });

    await expect(errorHandler(error)).resolves.toEqual({ data: "refeita" });
    expect(mocks.post).toHaveBeenCalledWith(
      "/api/auth/refresh",
      {},
      { withCredentials: true },
    );
    expect(mocks.request).toHaveBeenCalledWith(
      expect.objectContaining({ url: "/patients", _retry: true }),
    );
  });

  it("não renova a sessão para a rota de login", async () => {
    const original = { url: "/auth/login", method: "POST" };
    const error = { isAxiosError: true, response: { status: 401 }, config: original };
    await expect(errorHandler(error)).rejects.toBe(error);
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("não renova a sessão para a rota de refresh", async () => {
    const original = { url: "/auth/refresh", method: "POST" };
    const error = { isAxiosError: true, response: { status: 401 }, config: original };
    await expect(errorHandler(error)).rejects.toBe(error);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("não renova a sessão para erros que não são 401", async () => {
    const original = { url: "/patients" };
    const error = { isAxiosError: true, response: { status: 500 }, config: original };
    await expect(errorHandler(error)).rejects.toBe(error);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("não renova de novo uma requisição que já foi refeita", async () => {
    const original = { url: "/patients", _retry: true };
    const error = { isAxiosError: true, response: { status: 401 }, config: original };
    await expect(errorHandler(error)).rejects.toBe(error);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("refaz a mutação uma vez no 403 de CSRF (token novo emitido na resposta)", async () => {
    const original = { url: "/patients", method: "POST" };
    const error = {
      isAxiosError: true,
      response: { status: 403, data: { codigo: "CSRF_INVALIDO" } },
      config: original,
    };
    mocks.request.mockResolvedValue({ data: "refeita" });

    await expect(errorHandler(error)).resolves.toEqual({ data: "refeita" });
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(mocks.request).toHaveBeenCalledWith(
      expect.objectContaining({ url: "/patients", _csrfRetry: true }),
    );
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("não refaz de novo uma mutação que já foi refeita por CSRF", async () => {
    const original = { url: "/patients", method: "POST", _csrfRetry: true };
    const error = {
      isAxiosError: true,
      response: { status: 403, data: { codigo: "CSRF_INVALIDO" } },
      config: original,
    };
    await expect(errorHandler(error)).rejects.toBe(error);
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("refresh envia o header CSRF do cookie", async () => {
    document.cookie = "nutri_csrf=token-csrf-refresh; path=/";
    try {
      const original = { url: "/patients", method: "GET" };
      const error = {
        isAxiosError: true,
        response: { status: 401 },
        config: original,
      };
      mocks.post.mockResolvedValue({ data: {} });
      mocks.request.mockResolvedValue({ data: "refeita" });

      await expect(errorHandler(error)).resolves.toEqual({ data: "refeita" });
      expect(mocks.post).toHaveBeenCalledWith("/api/auth/refresh", {}, {
        withCredentials: true,
        headers: { "x-csrf-token": "token-csrf-refresh" },
      });
    } finally {
      document.cookie =
        "nutri_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    }
  });

  it("chama o handler de sessão expirada e devolve o 401 original quando o refresh falha", async () => {
    const onSessionExpired = vi.fn();
    setSessionExpiredHandler(onSessionExpired);
    const original = { url: "/patients" };
    const error = { isAxiosError: true, response: { status: 401 }, config: original };
    mocks.post.mockRejectedValue(new Error("refresh falhou"));

    await expect(errorHandler(error)).rejects.toBe(error);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
