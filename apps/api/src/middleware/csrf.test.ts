import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import argon2 from "argon2";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "../app.js";
import { createCsrfToken } from "./csrf.js";

// Mesmo padrão dos testes de rota (alergicoRoutes.test.ts): Prisma
// mockado e buildApp com stub. Aqui o alvo é o preHandler de CSRF
// (double-submit) nas rotas reais: mutação privada, GET, webhook,
// login, refresh e logout.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const TEST_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";
const NUTRI_ID = "00000000-0000-4000-8000-000000000002";
const SENHA = "senha-de-teste-123";

let senhaHash = "";

function prismaStub(): PrismaClient {
  const db = {
    // Consentimento LGPD vigente: sem ele o guard recusa as rotas
    // privadas/admin (ver middleware/consentimento.ts).
    consentimento: {
      findFirst: async () => ({
        versaoTermo: "1",
        aceitoEm: new Date("2026-12-18T10:00:00.000Z"),
        ip: "127.0.0.1",
      }),
    },
    sessao: {
      findUnique: async (args: { where: { id: string } }) =>
        args.where.id === SESSION_ID
          ? { id: SESSION_ID, nutricionistaId: NUTRI_ID, criadoEm: new Date() }
          : null,
      create: async () => ({ id: SESSION_ID, nutricionistaId: NUTRI_ID, criadoEm: new Date() }),
      findFirst: async () => ({ id: SESSION_ID, nutricionistaId: NUTRI_ID, criadoEm: new Date() }),
      updateMany: async () => ({ count: 1 }),
    },
    nutricionista: {
      findUnique: async (args: { where: { email?: string } }) =>
        args.where.email === "ana@example.com"
          ? {
              id: NUTRI_ID,
              email: "ana@example.com",
              nome: "Ana",
              senhaHash,
              papel: "NUTRICIONISTA",
              bloqueadoEm: null,
              bloqueioMotivo: null,
              deveTrocarSenhaEm: null,
              emailVerificadoEm: new Date(),
              assinatura: null,
            }
          : null,
    },
    alergico: {
      findMany: async () => [],
      count: async () => 0,
      findFirst: async () => null,
      create: async (args: { data: Record<string, unknown> }) => ({
        id: randomUUID(),
        nome: args.data.nome,
        nomeBusca: args.data.nomeBusca,
        criadoPor: args.data.criadoPor ?? null,
        arquivadoEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      }),
    },
    auditoriaAcesso: {
      create: async () => ({ id: randomUUID() }),
    },
    // Rotação de refresh da #124 grava o hash anterior na mesma
    // transação; o stub executa a função com o próprio db.
    sessaoRefreshTokenAnterior: {
      create: async () => ({ id: randomUUID() }),
      findUnique: async () => null,
    },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return db as unknown as PrismaClient;
}

// Replica o createAccessToken do authController (não exportado).
function accessToken(sessionId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sessionId,
      exp: Math.floor(Date.now() / 1000) + 15 * 60,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", TEST_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

function setCookies(response: { headers: Record<string, unknown> }): string[] {
  const raw = response.headers["set-cookie"];
  return Array.isArray(raw) ? (raw as string[]) : raw ? [String(raw)] : [];
}

describe("CSRF (double-submit) — rotas", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET = TEST_SECRET;
    senhaHash = await argon2.hash(SENHA, { type: argon2.argon2id });
    app = await buildApp(prismaStub(), {
      sendResetEmail: async () => undefined,
      sendVerificationEmail: async () => undefined,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("mutação autenticada sem header CSRF responde 403 e emite token novo", async () => {
    const csrf = createCsrfToken();
    const response = await app.inject({
      method: "POST",
      url: "/alergicos",
      headers: {
        cookie: `nutri_access=${accessToken(SESSION_ID)}; nutri_csrf=${csrf}`,
      },
      payload: { nome: "Amendoim" },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ codigo: "CSRF_INVALIDO" });
    // O 403 emite um cookie novo para o cliente legítimo refazer.
    expect(
      setCookies(response).some((c) => c.startsWith("nutri_csrf=")),
    ).toBe(true);
  });

  it("mutação com header CSRF errado responde 403", async () => {
    const csrf = createCsrfToken();
    const response = await app.inject({
      method: "POST",
      url: "/alergicos",
      headers: {
        cookie: `nutri_access=${accessToken(SESSION_ID)}; nutri_csrf=${csrf}`,
        "x-csrf-token": createCsrfToken(),
      },
      payload: { nome: "Amendoim" },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ codigo: "CSRF_INVALIDO" });
  });

  it("mutação com cookie plantado sem assinatura válida responde 403 mesmo com header igual", async () => {
    const plantado = "token-plantado-por-subdominio.assinatura-invalida";
    const response = await app.inject({
      method: "POST",
      url: "/alergicos",
      headers: {
        cookie: `nutri_access=${accessToken(SESSION_ID)}; nutri_csrf=${plantado}`,
        "x-csrf-token": plantado,
      },
      payload: { nome: "Amendoim" },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ codigo: "CSRF_INVALIDO" });
  });

  it("mutação com header CSRF certo passa", async () => {
    const csrf = createCsrfToken();
    const response = await app.inject({
      method: "POST",
      url: "/alergicos",
      headers: {
        cookie: `nutri_access=${accessToken(SESSION_ID)}; nutri_csrf=${csrf}`,
        "x-csrf-token": csrf,
      },
      payload: { nome: "Amendoim" },
    });
    expect(response.statusCode).toBe(201);
  });

  it("GET autenticado sem header passa e emite o cookie CSRF (sessão antiga)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/alergicos",
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });
    expect(response.statusCode).toBe(200);
    const cookie = setCookies(response).find((c) =>
      c.startsWith("nutri_csrf="),
    );
    expect(cookie).toBeDefined();
    // Legível pelo JS (sem HttpOnly), SameSite=Lax e Path=/.
    expect(cookie).not.toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
  });

  it("webhook do Asaas sem token CSRF não é barrado pelo CSRF", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/webhooks/asaas",
      payload: { event: "PAYMENT_CONFIRMED" },
    });
    // Sem o token próprio do Asaas o webhook recusa pelo motivo dele,
    // nunca pelo CSRF.
    expect(response.json()).not.toMatchObject({ codigo: "CSRF_INVALIDO" });
  });

  it("login sem token CSRF continua funcionando e emite o cookie", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: "ana@example.com", senha: SENHA },
    });
    expect(response.statusCode).toBe(200);
    expect(
      setCookies(response).some((c) => c.startsWith("nutri_csrf=")),
    ).toBe(true);
  });

  it("refresh sem header CSRF responde 403; com header certo rotaciona", async () => {
    const semHeader = await app.inject({
      method: "POST",
      url: "/auth/refresh",
      headers: { cookie: "nutri_refresh=refresh-de-teste" },
      payload: {},
    });
    expect(semHeader.statusCode).toBe(403);
    expect(semHeader.json()).toMatchObject({ codigo: "CSRF_INVALIDO" });

    const csrf = createCsrfToken();
    const comHeader = await app.inject({
      method: "POST",
      url: "/auth/refresh",
      headers: {
        cookie: `nutri_refresh=refresh-de-teste; nutri_csrf=${csrf}`,
        "x-csrf-token": csrf,
      },
      payload: {},
    });
    expect(comHeader.statusCode).toBe(200);
    const novo = setCookies(comHeader).find((c) =>
      c.startsWith("nutri_csrf="),
    );
    expect(novo).toBeDefined();
    expect(novo).not.toContain(csrf);
  });

  it("logout sem header CSRF responde 403; com header certo limpa o cookie", async () => {
    const semHeader = await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
      payload: {},
    });
    expect(semHeader.statusCode).toBe(403);

    const csrf = createCsrfToken();
    const comHeader = await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: {
        cookie: `nutri_access=${accessToken(SESSION_ID)}; nutri_csrf=${csrf}`,
        "x-csrf-token": csrf,
      },
      payload: {},
    });
    expect(comHeader.statusCode).toBe(200);
    expect(
      setCookies(comHeader).some(
        (c) => c.startsWith("nutri_csrf=;") || c.startsWith("nutri_csrf="),
      ),
    ).toBe(true);
  });

  it("produção: cookie CSRF é __Host- sem fallback para o nome antigo (B5)", async () => {
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const csrf = createCsrfToken();
      // Só o cookie antigo sem prefixo: recusado, e o 403 emite o
      // __Host- (limpando o legado) para o retry do web.
      const legado = await app.inject({
        method: "POST",
        url: "/alergicos",
        headers: {
          cookie: `__Host-nutri_access=${accessToken(SESSION_ID)}; nutri_csrf=${csrf}`,
          "x-csrf-token": csrf,
        },
        payload: { nome: "Amendoim" },
      });
      expect(legado.statusCode).toBe(403);
      expect(legado.json()).toMatchObject({ codigo: "CSRF_INVALIDO" });
      const emitidos = setCookies(legado);
      expect(
        emitidos.some(
          (c) => c.startsWith("__Host-nutri_csrf=") && c.includes("Secure"),
        ),
      ).toBe(true);
      expect(emitidos.some((c) => c.startsWith("nutri_csrf=;"))).toBe(true);

      const atual = await app.inject({
        method: "POST",
        url: "/alergicos",
        headers: {
          cookie: `__Host-nutri_access=${accessToken(SESSION_ID)}; __Host-nutri_csrf=${csrf}`,
          "x-csrf-token": csrf,
        },
        payload: { nome: "Amendoim" },
      });
      expect(atual.statusCode).toBe(201);
    } finally {
      if (previousEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousEnv;
    }
  });
});
