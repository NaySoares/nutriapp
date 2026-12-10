import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";

// Mesmo padrão do adminAuditoria.test.ts: o app importa o Prisma Client de
// verdade (valor); sem o client gerado o módulo é mockado e o `buildApp`
// recebe um stub do Prisma.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const TEST_SECRET = "test-secret-for-admin-routes-32-chars";
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";
const ADMIN_ID = "00000000-0000-4000-8000-000000000001";
const NUTRI_ID = "00000000-0000-4000-8000-000000000002";

// O papel do perfil devolvido pelo stub — cada teste escolhe qual usar.
let stubPapel: "NUTRICIONISTA" | "ADMINISTRADOR" = "ADMINISTRADOR";

type StubUser = {
  id: string;
  nome: string;
  email: string;
  crn: string | null;
  papel: "NUTRICIONISTA" | "ADMINISTRADOR";
  criadoEm: Date;
  atualizadoEm: Date;
  assinatura: {
    planoId: string;
    status: "ativa" | "inadimplente" | "cancelada" | "teste";
    currentPeriodEnd: Date | null;
  } | null;
};

function baseUsers(): StubUser[] {
  return [
    {
      id: ADMIN_ID,
      nome: "Admin",
      email: "admin@salgaapp.local",
      crn: null,
      papel: "ADMINISTRADOR",
      criadoEm: new Date("2026-11-01T10:00:00.000Z"),
      atualizadoEm: new Date("2026-11-01T10:00:00.000Z"),
      assinatura: null,
    },
    {
      id: NUTRI_ID,
      nome: "Ana Souza",
      email: "ana@example.com",
      crn: "CRN-3 12345",
      papel: "NUTRICIONISTA",
      criadoEm: new Date("2026-12-01T10:00:00.000Z"),
      atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
      assinatura: {
        planoId: "unico",
        status: "ativa",
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
      },
    },
  ];
}

let stubUsers: StubUser[] = baseUsers();
let stubAuditoria: Array<Record<string, unknown>> = [];

function prismaStub(): PrismaClient {
  return {
    nutricionista: {
      findUnique: async (args: { where: { id: string } }) => {
        const user = stubUsers.find((item) => item.id === args.where.id);
        if (!user) return null;
        // O `findProfile` do requireAdmin lê o papel da sessão; os demais
        // usos leem a linha completa com assinatura.
        return { ...user, papel: user.id === ADMIN_ID ? stubPapel : user.papel };
      },
      findMany: async () => stubUsers,
      count: async (args?: { where?: { papel?: string } }) =>
        args?.where?.papel
          ? stubUsers.filter((item) => item.papel === args.where?.papel).length
          : stubUsers.length,
      update: async (args: {
        where: { id: string };
        data: { papel: "NUTRICIONISTA" | "ADMINISTRADOR" };
      }) => {
        const user = stubUsers.find((item) => item.id === args.where.id);
        if (!user) throw new Error("registro não encontrado");
        user.papel = args.data.papel;
        return user;
      },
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
      findMany: async () => [],
      count: async () => 0,
      create: async (args: { data: Record<string, unknown> }) => {
        const row = {
          id: "audit-new",
          ...args.data,
          ocorridoEm: new Date(),
          criadoEm: new Date(),
        };
        stubAuditoria.push(row);
        return row;
      },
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

function authHeaders() {
  return { cookie: `nutri_access=${accessToken(SESSION_ID)}` };
}

describe("GET /admin/usuarios", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET = TEST_SECRET;
    app = await buildApp(prismaStub(), async () => undefined);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("devolve usuários com status de pagamento para administrador", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();

    const response = await app.inject({
      method: "GET",
      url: "/admin/usuarios?page=1&pageSize=20",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.usuarios.total).toBe(2);
    expect(body.usuarios.items[0]).toEqual({
      id: ADMIN_ID,
      nome: "Admin",
      email: "admin@salgaapp.local",
      crn: null,
      papel: "ADMINISTRADOR",
      criadoEm: "2026-11-01T10:00:00.000Z",
      planoId: null,
      planoNome: null,
      statusPagamento: "sem_plano",
    });
    expect(body.usuarios.items[1].statusPagamento).toBe("ativa");
    expect(body.usuarios.items[1].planoNome).toBe("Único");
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";

    const response = await app.inject({
      method: "GET",
      url: "/admin/usuarios",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({
      codigo: "ACESSO_NEGADO",
      mensagem: "Acesso restrito a administradores.",
    });
  });

  it("responde 401 sem sessão", async () => {
    stubPapel = "ADMINISTRADOR";

    const response = await app.inject({ method: "GET", url: "/admin/usuarios" });

    expect(response.statusCode).toBe(401);
    expect(response.json().codigo).toBe("NAO_AUTENTICADO");
  });

  it("responde 400 com query inválida", async () => {
    stubPapel = "ADMINISTRADOR";

    const response = await app.inject({
      method: "GET",
      url: "/admin/usuarios?statusPagamento=invalido",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().codigo).toBe("VALIDACAO_INVALIDA");
  });
});

describe("PATCH /admin/usuarios/:id/papel", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET = TEST_SECRET;
    app = await buildApp(prismaStub(), async () => undefined);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("concede administrador", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();

    const response = await app.inject({
      method: "PATCH",
      url: `/admin/usuarios/${NUTRI_ID}/papel`,
      headers: authHeaders(),
      payload: { papel: "ADMINISTRADOR" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().usuario.papel).toBe("ADMINISTRADOR");
  });

  it("recusa alterar o próprio papel", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();

    const response = await app.inject({
      method: "PATCH",
      url: `/admin/usuarios/${ADMIN_ID}/papel`,
      headers: authHeaders(),
      payload: { papel: "NUTRICIONISTA" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().codigo).toBe("DADOS_INVALIDOS");
  });

  it("revoga administrador quando há outro admin", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubUsers[1]!.papel = "ADMINISTRADOR";

    const response = await app.inject({
      method: "PATCH",
      url: `/admin/usuarios/${NUTRI_ID}/papel`,
      headers: authHeaders(),
      payload: { papel: "NUTRICIONISTA" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().usuario.papel).toBe("NUTRICIONISTA");
  });

  it("responde 404 para usuário inexistente", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();

    const response = await app.inject({
      method: "PATCH",
      url: "/admin/usuarios/00000000-0000-4000-8000-000000000199/papel",
      headers: authHeaders(),
      payload: { papel: "ADMINISTRADOR" },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().codigo).toBe("NAO_ENCONTRADO");
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";
    stubUsers = baseUsers();

    const response = await app.inject({
      method: "PATCH",
      url: `/admin/usuarios/${NUTRI_ID}/papel`,
      headers: authHeaders(),
      payload: { papel: "ADMINISTRADOR" },
    });

    expect(response.statusCode).toBe(403);
  });
});

describe("GET /admin/metricas", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET = TEST_SECRET;
    app = await buildApp(prismaStub(), async () => undefined);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("devolve as métricas para administrador", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();

    const response = await app.inject({
      method: "GET",
      url: "/admin/metricas",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.metricas.totalUsuarios).toBe(2);
    expect(body.metricas.usuariosAtivos).toBe(1);
    expect(body.metricas.inadimplentes.total).toBe(0);
    expect(body.metricas.porStatus).toEqual(
      expect.arrayContaining([
        { status: "sem_plano", total: 1 },
        { status: "ativa", total: 1 },
      ])
    );
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";

    const response = await app.inject({
      method: "GET",
      url: "/admin/metricas",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(403);
  });
});

describe("POST /admin/persona e DELETE /admin/persona", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET = TEST_SECRET;
    app = await buildApp(prismaStub(), async () => undefined);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  beforeEach(() => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubAuditoria = [];
  });

  it("inicia o modo persona e registra PERSONA_INICIADA", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/admin/persona",
      headers: authHeaders(),
      payload: { nutricionistaId: NUTRI_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      persona: {
        nutricionistaId: NUTRI_ID,
        nome: "Ana Souza",
        email: "ana@example.com",
      },
    });
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "PERSONA_INICIADA",
      entidade: "nutricionista",
      entidadeId: NUTRI_ID,
    });
  });

  it("encerra o modo persona e registra PERSONA_ENCERRADA", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: "/admin/persona",
      headers: authHeaders(),
      payload: { nutricionistaId: NUTRI_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      persona: {
        nutricionistaId: NUTRI_ID,
        nome: "Ana Souza",
        email: "ana@example.com",
      },
    });
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "PERSONA_ENCERRADA",
      entidade: "nutricionista",
      entidadeId: NUTRI_ID,
    });
  });

  it("responde 404 para alvo inexistente", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/admin/persona",
      headers: authHeaders(),
      payload: { nutricionistaId: "00000000-0000-4000-8000-000000000099" },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().codigo).toBe("NAO_ENCONTRADO");
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 400 para persona como si mesmo", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/admin/persona",
      headers: authHeaders(),
      payload: { nutricionistaId: ADMIN_ID },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().codigo).toBe("DADOS_INVALIDOS");
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 400 para alvo administrador", async () => {
    stubUsers = baseUsers();
    stubUsers.push({
      id: "00000000-0000-4000-8000-000000000004",
      nome: "Outro Admin",
      email: "outro-admin@salgaapp.local",
      crn: null,
      papel: "ADMINISTRADOR",
      criadoEm: new Date("2026-11-01T10:00:00.000Z"),
      atualizadoEm: new Date("2026-11-01T10:00:00.000Z"),
      assinatura: null,
    });

    const response = await app.inject({
      method: "POST",
      url: "/admin/persona",
      headers: authHeaders(),
      payload: { nutricionistaId: "00000000-0000-4000-8000-000000000004" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().codigo).toBe("DADOS_INVALIDOS");
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 400 com corpo inválido", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/admin/persona",
      headers: authHeaders(),
      payload: { nutricionistaId: "nao-um-uuid" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().codigo).toBe("VALIDACAO_INVALIDA");
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";

    const response = await app.inject({
      method: "POST",
      url: "/admin/persona",
      headers: authHeaders(),
      payload: { nutricionistaId: NUTRI_ID },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().codigo).toBe("ACESSO_NEGADO");
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 401 sem sessão", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/admin/persona",
      payload: { nutricionistaId: NUTRI_ID },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().codigo).toBe("NAO_AUTENTICADO");
  });
});
