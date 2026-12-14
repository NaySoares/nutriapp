import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AuthService } from "../services/authService.js";
import {
  createAuthController,
  readSessionCookies,
  sessionCookieConfig,
} from "./authController.js";

// Cookies de sessão (B5): prefixo __Host- só em produção (Secure),
// nomes/caminhos consistentes entre set, clear, refresh e leitura.

const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";

type CookieCall = {
  kind: "set" | "clear";
  name: string;
  value?: string;
  options: Record<string, unknown>;
};

function createReply(calls: CookieCall[]): FastifyReply {
  const reply = {
    status() {
      return this;
    },
    send() {
      return this;
    },
    setCookie(name: string, value: string, options: Record<string, unknown>) {
      calls.push({ kind: "set", name, value, options });
      return this;
    },
    clearCookie(name: string, options: Record<string, unknown>) {
      calls.push({ kind: "clear", name, options });
      return this;
    },
  };
  return reply as unknown as FastifyReply;
}

function createService(overrides: Partial<AuthService> = {}): AuthService {
  return {
    login: async () => ({
      nutricionista: {
        id: "owner-id",
        email: "maria@example.com",
        nome: "Maria",
        role: "NUTRICIONISTA" as const,
      },
      session: { id: SESSION_ID, refreshToken: "refresh-novo" },
      acesso: {
        bloqueado: false as const,
        assinaturaCancelada: false,
        deveTrocarSenha: false,
      },
    }),
    refresh: async () => ({ sessionId: SESSION_ID, refreshToken: "refresh-rotacionado" }),
    revokeSession: async () => 1,
    ...overrides,
  } as unknown as AuthService;
}

function requestWith(cookies: Record<string, string>, body?: unknown): FastifyRequest {
  return { cookies, body } as unknown as FastifyRequest;
}

describe("sessionCookieConfig", () => {
  it("produção: __Host-, Secure, Path=/ nos dois, sem Domain", () => {
    expect(sessionCookieConfig("http", "production")).toEqual({
      secure: true,
      accessName: "__Host-nutri_access",
      refreshName: "__Host-nutri_refresh",
      accessPath: "/",
      refreshPath: "/",
    });
  });

  it("HTTPS fora de produção: __Host- também (critério Secure da #111)", () => {
    expect(sessionCookieConfig("https", "development")).toEqual({
      secure: true,
      accessName: "__Host-nutri_access",
      refreshName: "__Host-nutri_refresh",
      accessPath: "/",
      refreshPath: "/",
    });
  });

  it("dev/teste: nomes sem prefixo e refresh em /api/auth (sem HTTPS local)", () => {
    for (const env of ["development", "test", undefined]) {
      expect(sessionCookieConfig("http", env)).toEqual({
        secure: false,
        accessName: "nutri_access",
        refreshName: "nutri_refresh",
        accessPath: "/",
        refreshPath: "/api/auth",
      });
    }
  });
});

describe("authController — cookies por ambiente", () => {
  const previousEnv = process.env.NODE_ENV;
  const previousSecret = process.env.SESSION_SECRET;

  beforeEach(() => {
    process.env.SESSION_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
  });

  afterEach(() => {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("login em produção grava __Host- com Secure/Path=/ e limpa os legados", async () => {
    process.env.NODE_ENV = "production";
    const calls: CookieCall[] = [];
    const controller = createAuthController(createService());

    await controller.login(
      requestWith({}, { email: "maria@example.com", senha: "senha-certa-123" }),
      createReply(calls)
    );

    const sets = calls.filter((call) => call.kind === "set");
    expect(sets.map((call) => call.name)).toEqual([
      "__Host-nutri_access",
      "__Host-nutri_refresh",
      "__Host-nutri_csrf",
    ]);
    for (const call of sets.slice(0, 2)) {
      expect(call.options).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
      });
      expect(call.options).not.toHaveProperty("domain");
    }
    // CSRF segue o mesmo critério __Host-/Secure, mas legível pelo JS.
    expect(sets[2]?.options).toMatchObject({
      httpOnly: false,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
    expect(sets[1]?.value).toBe("refresh-novo");

    // Cookies sem prefixo de sessões anteriores são apagados.
    const clears = calls.filter((call) => call.kind === "clear");
    expect(clears.map((call) => [call.name, call.options.path])).toEqual([
      ["nutri_access", "/"],
      ["nutri_refresh", "/api/auth"],
      ["nutri_csrf", "/"],
    ]);
  });

  it("login em dev grava os nomes sem prefixo, sem Secure, refresh em /api/auth", async () => {
    process.env.NODE_ENV = "development";
    const calls: CookieCall[] = [];
    const controller = createAuthController(createService());

    await controller.login(
      requestWith({}, { email: "maria@example.com", senha: "senha-certa-123" }),
      createReply(calls)
    );

    expect(calls).toHaveLength(3);
    expect(calls[0]).toMatchObject({
      kind: "set",
      name: "nutri_access",
      options: { httpOnly: true, secure: false, sameSite: "lax", path: "/" },
    });
    expect(calls[1]).toMatchObject({
      kind: "set",
      name: "nutri_refresh",
      value: "refresh-novo",
      options: {
        httpOnly: true,
        secure: false,
        sameSite: "lax",
        path: "/api/auth",
      },
    });
    expect(calls[2]).toMatchObject({
      kind: "set",
      name: "nutri_csrf",
      options: { httpOnly: false, secure: false, sameSite: "lax", path: "/" },
    });
  });

  it("refresh em produção lê só o __Host- e regrava com o mesmo nome/atributos", async () => {
    process.env.NODE_ENV = "production";
    const seen: Array<string | undefined> = [];
    const controller = createAuthController(
      createService({
        refresh: async (token: string) => {
          seen.push(token);
          return { sessionId: SESSION_ID, refreshToken: "refresh-rotacionado" };
        },
      } as Partial<AuthService>)
    );

    // Cookie antigo sem prefixo não é aceito em produção.
    const legacyCalls: CookieCall[] = [];
    await controller.refresh(
      requestWith({ nutri_refresh: "refresh-antigo" }),
      createReply(legacyCalls)
    );
    expect(seen).toEqual([]);
    expect(legacyCalls.filter((call) => call.kind === "set")).toEqual([]);
    // E os cookies antigos são limpos na resposta.
    expect(
      legacyCalls.filter((call) => call.kind === "clear").map((call) => call.name)
    ).toEqual([
      "__Host-nutri_access",
      "__Host-nutri_refresh",
      "nutri_access",
      "nutri_refresh",
      "__Host-nutri_csrf",
      "nutri_csrf",
    ]);

    const calls: CookieCall[] = [];
    await controller.refresh(
      requestWith({ "__Host-nutri_refresh": "refresh-atual" }),
      createReply(calls)
    );
    expect(seen).toEqual(["refresh-atual"]);
    const sets = calls.filter((call) => call.kind === "set");
    expect(sets.map((call) => call.name)).toEqual([
      "__Host-nutri_access",
      "__Host-nutri_refresh",
      "__Host-nutri_csrf",
    ]);
    expect(sets[1]?.value).toBe("refresh-rotacionado");
    for (const call of sets) {
      expect(call.options).toMatchObject({ secure: true, path: "/" });
    }
  });

  it("logout em produção limpa __Host- com Secure/Path=/ (e os legados)", async () => {
    process.env.NODE_ENV = "production";
    const revoked: Array<[string | undefined, string | undefined]> = [];
    const controller = createAuthController(
      createService({
        revokeSession: async (sessionId?: string, refreshToken?: string) => {
          revoked.push([sessionId, refreshToken]);
          return 1;
        },
      } as Partial<AuthService>)
    );
    const calls: CookieCall[] = [];

    await controller.logout(
      requestWith({ "__Host-nutri_refresh": "refresh-atual" }),
      createReply(calls)
    );

    expect(revoked).toEqual([[undefined, "refresh-atual"]]);
    expect(calls.map((call) => [call.kind, call.name, call.options])).toEqual([
      [
        "clear",
        "__Host-nutri_access",
        { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
      ],
      [
        "clear",
        "__Host-nutri_refresh",
        { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
      ],
      [
        "clear",
        "nutri_access",
        { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
      ],
      [
        "clear",
        "nutri_refresh",
        { httpOnly: true, secure: true, sameSite: "lax", path: "/api/auth" },
      ],
      [
        "clear",
        "__Host-nutri_csrf",
        { httpOnly: false, secure: true, sameSite: "lax", path: "/" },
      ],
      [
        "clear",
        "nutri_csrf",
        { httpOnly: false, secure: true, sameSite: "lax", path: "/" },
      ],
    ]);
  });

  it("logout em dev limpa os nomes sem prefixo nos caminhos de sempre", async () => {
    process.env.NODE_ENV = "development";
    const controller = createAuthController(createService());
    const calls: CookieCall[] = [];

    await controller.logout(
      requestWith({ nutri_refresh: "refresh-atual" }),
      createReply(calls)
    );

    expect(calls.map((call) => [call.kind, call.name, call.options])).toEqual([
      [
        "clear",
        "nutri_access",
        { httpOnly: true, secure: false, sameSite: "lax", path: "/" },
      ],
      [
        "clear",
        "nutri_refresh",
        { httpOnly: true, secure: false, sameSite: "lax", path: "/api/auth" },
      ],
      [
        "clear",
        "nutri_csrf",
        { httpOnly: false, secure: false, sameSite: "lax", path: "/" },
      ],
    ]);
  });

  it("readSessionCookies segue o ambiente sem fallback para o outro nome", () => {
    process.env.NODE_ENV = "production";
    expect(
      readSessionCookies({
        nutri_access: "legado",
        "__Host-nutri_access": "atual",
        nutri_refresh: "legado",
      })
    ).toEqual({ accessToken: "atual", refreshToken: undefined });

    process.env.NODE_ENV = "development";
    expect(
      readSessionCookies({
        nutri_access: "dev",
        "__Host-nutri_access": "producao",
        nutri_refresh: "dev-refresh",
      })
    ).toEqual({ accessToken: "dev", refreshToken: "dev-refresh" });
  });
});
