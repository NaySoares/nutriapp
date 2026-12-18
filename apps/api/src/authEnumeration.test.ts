import argon2 from "argon2";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";

// Mesmo mock do rateLimit.test.ts: o app importa o Prisma Client de
// verdade (valor) e o client gerado pode não existir no ambiente.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

// Segurança A2 — enumeração de contas: nenhuma rota pública de auth
// pode revelar se um e-mail tem conta, nem pela resposta nem por uma
// falha do SES virando 500 só para e-mail existente.
const EXISTENTE = "existente@example.com";
const NOVO = "novo@example.com";
const INEXISTENTE = "inexistente@example.com";

let senhaHashExistente = "";
const avisosAoDono: string[] = [];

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
      findUnique: async ({ where }: { where: { email: string } }) =>
        where.email === EXISTENTE
          ? {
              id: "owner-id",
              email: EXISTENTE,
              nome: "Maria",
              senhaHash: senhaHashExistente,
              papel: "NUTRICIONISTA",
              bloqueadoEm: null,
              bloqueioMotivo: null,
              deveTrocarSenhaEm: null,
              // Não verificado: é o caso em que o reenvio tentaria enviar.
              emailVerificadoEm: null,
              assinatura: null,
            }
          : null,
      create: async ({ data }: { data: { email: string; nome: string } }) => {
        if (data.email === EXISTENTE) {
          // Unicidade do e-mail no banco (Prisma P2002).
          throw Object.assign(new Error("Unique constraint failed"), {
            code: "P2002",
          });
        }
        return { id: "new-id", nome: data.nome, email: data.email };
      },
    },
    assinatura: {
      upsert: async () => ({}),
    },
    verificacaoEmail: {
      create: async () => ({}),
      findFirst: async () => null,
      updateMany: async () => ({ count: 0 }),
    },
    resetSenha: {
      create: async () => ({}),
      findFirst: async () => null,
    },
    auditoriaAcesso: {
      create: async () => ({}),
    },
    sessao: {
      create: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findFirst: async () => null,
    },
  } as unknown as PrismaClient;
}

let ipSeq = 0;
async function post(app: FastifyInstance, url: string, body: Record<string, unknown>) {
  ipSeq += 1;
  return app.inject({
    method: "POST",
    url,
    // IP novo a cada pedido: o rate limit por IP não interfere.
    remoteAddress: `203.0.113.${ipSeq}`,
    payload: body,
    headers: { "content-type": "application/json" },
  });
}

describe("auth sem enumeração de contas (A2)", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
    senhaHashExistente = await argon2.hash("senha-certa-123", {
      type: argon2.argon2id,
    });
    app = await buildApp(prismaStub(), {
      // SES fora do ar: é o cenário do oráculo original (500 só para
      // e-mail existente).
      sendResetEmail: async () => {
        throw new Error("SES fora do ar");
      },
      sendVerificationEmail: async () => {
        throw new Error("SES fora do ar");
      },
      sendExistingAccountEmail: async ({ to }) => {
        avisosAoDono.push(to);
      },
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("cadastro com e-mail já existente responde igual ao cadastro aceito e avisa o dono", async () => {
    const aceito = await post(app, "/auth/register", {
      email: NOVO,
      senha: "Senha-Forte-123",
      nome: "Ana",
    });
    const duplicado = await post(app, "/auth/register", {
      email: EXISTENTE,
      senha: "Senha-Forte-123",
      nome: "Ana",
    });

    expect(aceito.statusCode).toBe(201);
    expect(duplicado.statusCode).toBe(aceito.statusCode);
    expect(duplicado.json()).toEqual(aceito.json());
    expect(duplicado.body).not.toContain("EMAIL_JA_CADASTRADO");
    expect(duplicado.body).not.toContain("Já existe");
    // Quem fica sabendo da tentativa é o dono do e-mail.
    expect(avisosAoDono).toEqual([EXISTENTE]);
    // Timeout maior: os dois cadastros calculam o hash argon2.
  }, 30_000);

  it("recuperação de senha responde 200 idêntico para e-mail existente com SES falhando e para e-mail inexistente", async () => {
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const existente = await post(app, "/auth/forgot-password", {
        email: EXISTENTE,
      });
      const inexistente = await post(app, "/auth/forgot-password", {
        email: INEXISTENTE,
      });

      expect(existente.statusCode).toBe(200);
      expect(inexistente.statusCode).toBe(200);
      expect(existente.json()).toEqual(inexistente.json());
      // A falha do SES fica só no log do servidor.
      expect(logSpy).toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
    }
  });

  it("reenvio de verificação responde 200 idêntico para e-mail existente não verificado com SES falhando e para e-mail inexistente", async () => {
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const existente = await post(app, "/auth/resend-verification", {
        email: EXISTENTE,
      });
      const inexistente = await post(app, "/auth/resend-verification", {
        email: INEXISTENTE,
      });

      expect(existente.statusCode).toBe(200);
      expect(inexistente.statusCode).toBe(200);
      expect(existente.json()).toEqual(inexistente.json());
      expect(logSpy).toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
    }
  });

  it("login responde 401 idêntico para e-mail inexistente e para senha errada", async () => {
    const inexistente = await post(app, "/auth/login", {
      email: INEXISTENTE,
      senha: "qualquer-senha",
    });
    const senhaErrada = await post(app, "/auth/login", {
      email: EXISTENTE,
      senha: "senha-errada-123",
    });

    expect(inexistente.statusCode).toBe(401);
    expect(senhaErrada.statusCode).toBe(401);
    expect(inexistente.json()).toEqual(senhaErrada.json());
    // Timeout maior: os dois logins pagam argon2.verify de propósito
    // (o de e-mail inexistente, contra o hash descartável).
  }, 30_000);
});
