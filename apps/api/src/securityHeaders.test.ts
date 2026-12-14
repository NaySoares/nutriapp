import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";
import { authCookieSecure } from "./controllers/authController.js";

// Mesmo mock de rateLimit.test.ts: o app importa o Prisma Client de
// verdade e o client gerado pode não existir neste ambiente.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

function prismaStub(): PrismaClient {
  return {} as unknown as PrismaClient;
}

describe("cabeçalhos de segurança da API (A4)", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp(prismaStub(), {
      sendResetEmail: async () => undefined,
      sendVerificationEmail: async () => undefined,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("responde /health com CSP fechada, nosniff, frame e referrer", async () => {
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-security-policy"]).toContain(
      "default-src 'none'"
    );
    expect(response.headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'"
    );
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["referrer-policy"]).toBe(
      "strict-origin-when-cross-origin"
    );
    expect(response.headers["permissions-policy"]).toContain("camera=()");
  });

  it("também aplica os cabeçalhos em rota inexistente (404)", async () => {
    const response = await app.inject({ method: "GET", url: "/nao-existe" });

    expect(response.statusCode).toBe(404);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
  });

  it("não envia HSTS em HTTP fora de produção (não fixa HTTPS no dev)", async () => {
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.headers["strict-transport-security"]).toBeUndefined();
  });

  it("envia HSTS quando a requisição chega por HTTPS (atrás do Caddy)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/health",
      remoteAddress: "127.0.0.1",
      headers: { "x-forwarded-proto": "https" },
    });

    expect(response.headers["strict-transport-security"]).toBe(
      "max-age=31536000; includeSubDomains"
    );
  });
});

describe("cookie Secure da sessão (A4)", () => {
  const previousNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  });

  it("é Secure em produção mesmo se o protocolo vier como http", () => {
    process.env.NODE_ENV = "production";
    expect(authCookieSecure("http")).toBe(true);
    expect(authCookieSecure("https")).toBe(true);
  });

  it("é Secure sobre HTTPS mesmo sem NODE_ENV=production", () => {
    process.env.NODE_ENV = "development";
    expect(authCookieSecure("https")).toBe(true);
  });

  it("não é Secure em dev HTTP (localhost), senão o login local quebra", () => {
    process.env.NODE_ENV = "development";
    expect(authCookieSecure("http")).toBe(false);
  });
});
