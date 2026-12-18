import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";

// Mesmo padrão do rateLimit.test.ts: o app importa o Prisma Client de
// verdade (valor); sem o client gerado o módulo é mockado e o `buildApp`
// recebe um stub do Prisma.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const TEST_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
// precisa ser UUID: o readAccessToken valida o sessionId do token
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";
const ADMIN_ID = "admin-id";

// O papel do perfil devolvido pelo stub — cada teste escolhe qual usar.
let stubPapel: "NUTRICIONISTA" | "ADMINISTRADOR" = "ADMINISTRADOR";

const auditRow = {
  id: "audit-1",
  nutricionistaId: ADMIN_ID,
  acao: "LOGIN_SUCESSO",
  entidade: "nutricionista",
  entidadeId: ADMIN_ID,
  sucesso: true,
  detalhes: null,
  ocorridoEm: new Date("2026-12-06T12:00:00.000Z"),
  criadoEm: new Date("2026-12-06T12:00:00.000Z"),
  nutricionista: { id: ADMIN_ID, nome: "Admin", email: "admin@salgaapp.local" },
};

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
      findUnique: async () => ({
        id: ADMIN_ID,
        email: "admin@salgaapp.local",
        nome: "Admin",
        crn: null,
        papel: stubPapel,
      }),
      findMany: async () => [
        { id: ADMIN_ID, nome: "Admin", email: "admin@salgaapp.local" },
      ],
    },
    sessao: {
      create: async () => ({ id: SESSION_ID, nutricionistaId: ADMIN_ID }),
      findFirst: async () => null,
      findUnique: async () => ({ nutricionistaId: ADMIN_ID }),
    },
    resetSenha: {
      findFirst: async () => null,
    },
    auditoriaAcesso: {
      // O `listUsers` usa o mesmo `findMany` (com `select` + `distinct`)
      // para levantar os ids distintos; o stub devolve a linha completa
      // e o repositório extrai só o `nutricionistaId`.
      findMany: async () => [auditRow],
      count: async () => 5,
      create: async (args: { data: Record<string, unknown> }) => ({
        id: "audit-new",
        ...args.data,
        ocorridoEm: new Date(),
        criadoEm: new Date(),
      }),
    },
  } as unknown as PrismaClient;
}

// Replica o createAccessToken do authController (não exportado): o teste
// precisa de um cookie de acesso válido para a sessão do stub.
function accessToken(sessionId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sessionId,
      exp: Math.floor(Date.now() / 1000) + 15 * 60,
    })
  ).toString("base64url");
  const signature = createHmac("sha256", TEST_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

describe("GET /admin/auditoria", () => {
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

  it("devolve itens e resumo para administrador", async () => {
    stubPapel = "ADMINISTRADOR";

    const response = await app.inject({
      method: "GET",
      url: "/admin/auditoria?page=1&pageSize=20",
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.auditoria.items).toHaveLength(1);
    expect(body.auditoria.items[0].acao).toBe("LOGIN_SUCESSO");
    expect(body.auditoria.total).toBe(5);
    expect(body.resumo).toEqual({
      totalEventos: 5,
      loginsSucesso: 5,
      loginsFalha: 5,
      usuariosAtivos: 1,
      usuarios: [
        { id: ADMIN_ID, nome: "Admin", email: "admin@salgaapp.local" },
      ],
    });
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";

    const response = await app.inject({
      method: "GET",
      url: "/admin/auditoria",
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({
      codigo: "ACESSO_NEGADO",
      mensagem: "Acesso restrito a administradores.",
    });
  });

  it("responde 401 sem sessão", async () => {
    stubPapel = "ADMINISTRADOR";

    const response = await app.inject({
      method: "GET",
      url: "/admin/auditoria",
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().codigo).toBe("NAO_AUTENTICADO");
  });

  it("responde 400 com query inválida", async () => {
    stubPapel = "ADMINISTRADOR";

    const response = await app.inject({
      method: "GET",
      url: "/admin/auditoria?page=0",
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().codigo).toBe("VALIDACAO_INVALIDA");
  });

  it("filtra por ação e resultado", async () => {
    stubPapel = "ADMINISTRADOR";

    const response = await app.inject({
      method: "GET",
      url: "/admin/auditoria?acao=LOGIN_FALHA&sucesso=false",
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().auditoria).toBeDefined();
  });
});
