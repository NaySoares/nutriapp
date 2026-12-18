import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";
import { ASAAS_WEBHOOK_RATE_LIMIT, AUTH_RATE_LIMITS, RATE_LIMIT_ERROR_CODE } from "./rateLimit.js";
import { createCsrfToken } from "./middleware/csrf.js";

// O app importa o Prisma Client de verdade (valor); sem o client gerado
// (o `prisma generate` não roda neste ambiente) o módulo é mockado —
// igual ao que `foodService.test.ts` já faz com o enum `FonteAlimento`.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const TEST_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
const LOGIN_IP = "203.0.113.10";
const REGISTER_IP = "203.0.113.20";
const FORGOT_IP = "203.0.113.30";
const RESET_IP = "203.0.113.40";
const REFRESH_IP = "203.0.113.50";
const VERIFY_IP = "203.0.113.60";
const RESEND_IP = "203.0.113.70";
const FRESH_IP = "203.0.113.99";

const loginBody = { email: "maria@example.com", senha: "Senha123" };
const registerBody = {
  email: "maria@example.com",
  senha: "Senha-Forte-123",
  nome: "Maria",
};
const forgotBody = { email: "maria@example.com" };
const resetBody = { token: "a".repeat(32), novaSenha: "NovaSenha123456" };
const verifyBody = { token: "a".repeat(32) };
const resendBody = { email: "maria@example.com" };

function prismaStub(): PrismaClient {
  return {
    // Consentimento LGPD vigente: sem ele o guard recusa as rotas
    // privadas/admin (ver middleware/consentimento.ts).
    consentimento: {
      findFirst: async () => ({
        versaoTermo: "1",
        aceitoEm: new Date("2026-12-18T10:00:00.000Z"),
        ip: "127.0.0.1",
      }),
    },
    nutricionista: {
      findUnique: async () => null,
      create: async () => ({
        id: "owner-id",
        nome: "Maria",
        email: "maria@example.com",
      }),
    },
    sessao: {
      create: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findFirst: async () => null,
    },
    sessaoRefreshTokenAnterior: {
      findUnique: async () => null,
    },
    resetSenha: {
      findFirst: async () => null,
    },
    verificacaoEmail: {
      findFirst: async () => null,
      create: async () => ({}),
      updateMany: async () => ({ count: 0 }),
    },
  } as unknown as PrismaClient;
}

async function post(
  app: FastifyInstance,
  url: string,
  ip: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
) {
  return app.inject({
    method: "POST",
    url,
    remoteAddress: ip,
    payload: body,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("rate limit nas rotas de auth", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET = TEST_SECRET;
    app = await buildApp(prismaStub(), { sendResetEmail: async () => undefined, sendVerificationEmail: async () => undefined });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("limita o login após o máximo configurado para o mesmo IP", async () => {
    // E-mails distintos a cada tentativa: isola o balde por IP do
    // limite por conta (5 falhas no mesmo e-mail bloqueariam antes).
    for (let i = 0; i < AUTH_RATE_LIMITS.login.max; i++) {
      const response = await post(app, "/auth/login", LOGIN_IP, {
        email: `maria${i}@example.com`,
        senha: loginBody.senha,
      });
      expect(response.statusCode).toBe(401);
    }

    const limited = await post(app, "/auth/login", LOGIN_IP, {
      email: "outra@example.com",
      senha: loginBody.senha,
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({
      codigo: RATE_LIMIT_ERROR_CODE,
      mensagem: expect.stringContaining("Tente novamente em"),
    });
    expect(limited.headers["retry-after"]).toBeDefined();
    expect(limited.headers["x-ratelimit-limit"]).toBe(
      String(AUTH_RATE_LIMITS.login.max)
    );
    expect(limited.headers["x-ratelimit-remaining"]).toBe("0");
    // Timeout maior: cada login paga argon2.verify mesmo com e-mail
    // inexistente (hash descartável, segurança A2) — o laço inteiro
    // passa do timeout padrão em máquina lenta.
  }, 30_000);

  it("o limite é por rota: login esgotado não bloqueia a recuperação de senha", async () => {
    const response = await post(
      app,
      "/auth/forgot-password",
      LOGIN_IP,
      forgotBody
    );
    expect(response.statusCode).toBe(200);
  });

  it("o limite é por IP: outro IP continua podendo logar", async () => {
    const response = await post(app, "/auth/login", FRESH_IP, loginBody);
    expect(response.statusCode).toBe(401);
  });

  it("limita o cadastro após o máximo configurado", async () => {
    for (let i = 0; i < AUTH_RATE_LIMITS.register.max; i++) {
      const response = await post(
        app,
        "/auth/register",
        REGISTER_IP,
        registerBody
      );
      expect(response.statusCode).toBe(201);
    }

    const limited = await post(
      app,
      "/auth/register",
      REGISTER_IP,
      registerBody
    );
    expect(limited.statusCode).toBe(429);
    expect(limited.json().codigo).toBe(RATE_LIMIT_ERROR_CODE);
    // Timeout maior: cada cadastro calcula o hash argon2 da senha.
  }, 30_000);

  it("limita a recuperação de senha após o máximo configurado", async () => {
    for (let i = 0; i < AUTH_RATE_LIMITS.forgotPassword.max; i++) {
      const response = await post(
        app,
        "/auth/forgot-password",
        FORGOT_IP,
        forgotBody
      );
      expect(response.statusCode).toBe(200);
    }

    const limited = await post(
      app,
      "/auth/forgot-password",
      FORGOT_IP,
      forgotBody
    );
    expect(limited.statusCode).toBe(429);
    expect(limited.json().codigo).toBe(RATE_LIMIT_ERROR_CODE);
  });

  it("limita a redefinição de senha após o máximo configurado", async () => {
    for (let i = 0; i < AUTH_RATE_LIMITS.resetPassword.max; i++) {
      const response = await post(
        app,
        "/auth/reset-password",
        RESET_IP,
        resetBody
      );
      expect(response.statusCode).toBe(400);
    }

    const limited = await post(
      app,
      "/auth/reset-password",
      RESET_IP,
      resetBody
    );
    expect(limited.statusCode).toBe(429);
    expect(limited.json().codigo).toBe(RATE_LIMIT_ERROR_CODE);
  });

  it("limita a confirmação de e-mail após o máximo configurado", async () => {
    for (let i = 0; i < AUTH_RATE_LIMITS.verifyEmail.max; i++) {
      const response = await post(
        app,
        "/auth/verify-email",
        VERIFY_IP,
        verifyBody
      );
      expect(response.statusCode).toBe(400);
    }

    const limited = await post(
      app,
      "/auth/verify-email",
      VERIFY_IP,
      verifyBody
    );
    expect(limited.statusCode).toBe(429);
    expect(limited.json().codigo).toBe(RATE_LIMIT_ERROR_CODE);
  });

  it("limita o reenvio do link de confirmação após o máximo configurado", async () => {
    for (let i = 0; i < AUTH_RATE_LIMITS.resendVerification.max; i++) {
      const response = await post(
        app,
        "/auth/resend-verification",
        RESEND_IP,
        resendBody
      );
      expect(response.statusCode).toBe(200);
    }

    const limited = await post(
      app,
      "/auth/resend-verification",
      RESEND_IP,
      resendBody
    );
    expect(limited.statusCode).toBe(429);
    expect(limited.json().codigo).toBe(RATE_LIMIT_ERROR_CODE);
  });

  it("limita o refresh após o máximo configurado", async () => {
    // Refresh autentica por cookie: exige o token anti-CSRF.
    const csrf = createCsrfToken();
    const headers = {
      cookie: `nutri_refresh=token-qualquer; nutri_csrf=${csrf}`,
      "x-csrf-token": csrf,
    };
    for (let i = 0; i < AUTH_RATE_LIMITS.refresh.max; i++) {
      const response = await post(app, "/auth/refresh", REFRESH_IP, {}, headers);
      expect(response.statusCode).toBe(401);
    }

    const limited = await post(app, "/auth/refresh", REFRESH_IP, {}, headers);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().codigo).toBe(RATE_LIMIT_ERROR_CODE);
  });

  it("limita o login por conta: falhas de IPs diferentes contra o mesmo e-mail bloqueiam", async () => {
    const alvo = { email: "alvo@example.com", senha: "Senha123" };
    // 5 falhas, cada uma de um IP diferente (força bruta distribuída):
    // o limite por IP nunca dispara, o por conta sim.
    for (let i = 0; i < 5; i++) {
      const response = await post(app, "/auth/login", `198.51.100.${10 + i}`, alvo);
      expect(response.statusCode).toBe(401);
    }

    const limited = await post(app, "/auth/login", "198.51.100.99", alvo);
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({
      codigo: RATE_LIMIT_ERROR_CODE,
      mensagem: expect.stringContaining("Tente novamente em"),
    });
    expect(limited.headers["retry-after"]).toBeDefined();

    // Outra conta, do mesmo IP novo, não está bloqueada.
    const outra = await post(app, "/auth/login", "198.51.100.99", {
      email: "outra-conta@example.com",
      senha: "Senha123",
    });
    expect(outra.statusCode).toBe(401);
  });

  it("recuperação de senha acima do limite por conta responde o mesmo 200 genérico", async () => {
    // IPs rotativos (sem disparar o limite por IP) pedindo reset para
    // o mesmo e-mail: acima do limite por conta o envio para em
    // silêncio, mas a resposta é idêntica — sem revelar se o e-mail
    // existe nem que houve limite.
    for (let i = 0; i < 6; i++) {
      const response = await post(
        app,
        "/auth/forgot-password",
        `198.51.101.${10 + i}`,
        { email: "alvo-reset@example.com" }
      );
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        status: "ok",
        mensagem:
          "Se o e-mail estiver cadastrado, enviaremos instruções para redefinir a senha.",
      });
    }
  });

  it("limita o webhook do Asaas só acima do teto generoso por IP", async () => {
    // Sem o token do webhook, o serviço responde 400; o limite só
    // aparece depois do teto configurado (300/min), muito acima de
    // qualquer rajada legítima de retries do gateway.
    for (let i = 0; i < ASAAS_WEBHOOK_RATE_LIMIT.max; i++) {
      const response = await post(app, "/webhooks/asaas", "198.51.102.10", {
        event: "PAYMENT_RECEIVED",
      });
      expect(response.statusCode).toBe(400);
    }

    const limited = await post(app, "/webhooks/asaas", "198.51.102.10", {
      event: "PAYMENT_RECEIVED",
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().codigo).toBe(RATE_LIMIT_ERROR_CODE);

    // Outro IP (ex.: o gateway de verdade) continua sendo atendido.
    const outroIp = await post(app, "/webhooks/asaas", "198.51.102.11", {
      event: "PAYMENT_RECEIVED",
    });
    expect(outroIp.statusCode).toBe(400);
  });

  it("não limita o logout nem o health", async () => {
    const csrf = createCsrfToken();
    const logout = await post(app, "/auth/logout", LOGIN_IP, {}, {
      cookie: `nutri_csrf=${csrf}`,
      "x-csrf-token": csrf,
    });
    expect(logout.statusCode).toBe(200);

    const health = await app.inject({
      method: "GET",
      url: "/health",
      remoteAddress: LOGIN_IP,
    });
    expect(health.statusCode).toBe(200);
  });
});
