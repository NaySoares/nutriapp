import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";
import { createCsrfToken } from "./middleware/csrf.js";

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
  bloqueadoEm: Date | null;
  bloqueioMotivo: string | null;
  deveTrocarSenhaEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
  assinatura: {
    planoId: string;
    status: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
    currentPeriodEnd: Date | null;
    cancelamentoMotivo: string | null;
    trialInicioEm: Date | null;
    trialFimEm: Date | null;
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
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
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
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      criadoEm: new Date("2026-12-01T10:00:00.000Z"),
      atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
      assinatura: {
        planoId: "unico",
        status: "ativa",
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelamentoMotivo: null,
        trialInicioEm: null,
        trialFimEm: null,
      },
    },
  ];
}

let stubUsers: StubUser[] = baseUsers();
let stubAuditoria: Array<Record<string, unknown>> = [];
// Cobranças da plataforma para GET /admin/financeiro e /admin/relatorios.
let stubCobrancas: Array<Record<string, unknown>> = [];
let stubPacientes: Array<Record<string, unknown>> = [];
let stubAgendamentos: Array<Record<string, unknown>> = [];
let stubMedicoes: Array<Record<string, unknown>> = [];
let stubPlanos: Array<Record<string, unknown>> = [];
// Senha padrão atual do stub de `configuracoes_sistema` (null = sem nenhuma definida).
let stubSenhaPadrao: string | null = "senha-padrao-123";
// Broadcasts de e-mail do admin (linhas já no formato do `select` do repositório).
let stubBroadcastsEmail: Array<Record<string, unknown>> = [];

function baseBroadcastsEmail(): Array<Record<string, unknown>> {
  return [
    {
      id: "00000000-0000-4000-8000-000000000201",
      remetenteId: ADMIN_ID,
      assunto: "Manutenção no sábado",
      texto: "O sistema ficará fora do ar.",
      totalDestinatarios: 1,
      enviados: 1,
      falhas: 0,
      status: "enviado",
      criadoEm: new Date("2026-12-13T10:00:00.000Z"),
      remetente: { nome: "Admin" },
      destinatarios: [
        {
          nutricionistaId: "00000000-0000-4000-8000-000000000002",
          email: "ana@example.com",
          nutricionista: { nome: "Ana Souza" },
        },
      ],
    },
  ];
}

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
        data: {
          papel?: "NUTRICIONISTA" | "ADMINISTRADOR";
          bloqueadoEm?: Date | null;
          bloqueioMotivo?: string | null;
          senhaHash?: string;
          deveTrocarSenhaEm?: Date | null;
        };
      }) => {
        const user = stubUsers.find((item) => item.id === args.where.id);
        if (!user) throw new Error("registro não encontrado");
        if (args.data.papel !== undefined) user.papel = args.data.papel;
        if (args.data.bloqueadoEm !== undefined) {
          user.bloqueadoEm = args.data.bloqueadoEm;
        }
        if (args.data.bloqueioMotivo !== undefined) {
          user.bloqueioMotivo = args.data.bloqueioMotivo;
        }
        if (args.data.deveTrocarSenhaEm !== undefined) {
          user.deveTrocarSenhaEm = args.data.deveTrocarSenhaEm;
        }
        return user;
      },
    },
    sessao: {
      create: async () => ({ id: SESSION_ID, nutricionistaId: ADMIN_ID }),
      findFirst: async () => null,
      findUnique: async () => ({ nutricionistaId: ADMIN_ID }),
      updateMany: async () => ({ count: 1 }),
    },
    assinatura: {
      findMany: async () =>
        stubUsers
          .filter((item) => item.assinatura)
          .map((item) => ({
            id: `assinatura-${item.id}`,
            nutricionistaId: item.id,
            asaasCustomerId: null,
            asaasSubscriptionId: null,
            planoId: item.assinatura?.planoId ?? "unico",
            status: item.assinatura?.status ?? "ativa",
            currentPeriodEnd: item.assinatura?.currentPeriodEnd ?? null,
            cancelAtPeriodEnd: false,
            cancelamentoMotivo: item.assinatura?.cancelamentoMotivo ?? null,
            trialInicioEm: item.assinatura?.trialInicioEm ?? null,
            trialFimEm: item.assinatura?.trialFimEm ?? null,
            proximaFormaPagamento: null,
            criadoEm: new Date("2026-12-01T10:00:00.000Z"),
            atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
          })),
      findUnique: async (args: { where: { nutricionistaId: string } }) => {
        const user = stubUsers.find(
          (item) => item.id === args.where.nutricionistaId
        );
        return user?.assinatura ? { id: "assinatura-1" } : null;
      },
      update: async (args: {
        where: { nutricionistaId: string };
        data: {
          status: "cancelada";
          cancelAtPeriodEnd: boolean;
          cancelamentoMotivo: string;
        };
      }) => {
        const user = stubUsers.find(
          (item) => item.id === args.where.nutricionistaId
        );
        if (!user?.assinatura) throw new Error("registro não encontrado");
        user.assinatura.status = args.data.status;
        user.assinatura.cancelamentoMotivo = args.data.cancelamentoMotivo;
        return {
          id: "assinatura-1",
          nutricionistaId: user.id,
          asaasCustomerId: null,
          asaasSubscriptionId: null,
          planoId: user.assinatura.planoId,
          status: user.assinatura.status,
          currentPeriodEnd: user.assinatura.currentPeriodEnd,
          cancelAtPeriodEnd: args.data.cancelAtPeriodEnd,
          cancelamentoMotivo: args.data.cancelamentoMotivo,
          trialInicioEm: user.assinatura.trialInicioEm,
          trialFimEm: user.assinatura.trialFimEm,
          proximaFormaPagamento: null,
          criadoEm: new Date("2026-12-01T10:00:00.000Z"),
        };
      },
      upsert: async (args: {
        where: { nutricionistaId: string };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const user = stubUsers.find(
          (item) => item.id === args.where.nutricionistaId
        );
        if (!user) throw new Error("registro não encontrado");
        const data = { ...args.create, ...args.update } as {
          planoId: string;
          status: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
          currentPeriodEnd: Date | null;
          cancelAtPeriodEnd: boolean;
          cancelamentoMotivo: string | null;
          trialInicioEm: Date | null;
          trialFimEm: Date | null;
          proximaFormaPagamento: string | null;
        };
        user.assinatura = {
          planoId: data.planoId,
          status: data.status,
          currentPeriodEnd: data.currentPeriodEnd,
          cancelamentoMotivo: data.cancelamentoMotivo,
          trialInicioEm: data.trialInicioEm,
          trialFimEm: data.trialFimEm,
        };
        return {
          id: "assinatura-1",
          nutricionistaId: user.id,
          asaasCustomerId: null,
          asaasSubscriptionId: null,
          planoId: data.planoId,
          status: data.status,
          currentPeriodEnd: data.currentPeriodEnd,
          cancelAtPeriodEnd: data.cancelAtPeriodEnd,
          cancelamentoMotivo: data.cancelamentoMotivo,
          trialInicioEm: data.trialInicioEm,
          trialFimEm: data.trialFimEm,
          proximaFormaPagamento: data.proximaFormaPagamento,
          criadoEm: new Date("2026-12-01T10:00:00.000Z"),
        };
      },
    },
    cobrancaAssinatura: {
      findMany: async () => stubCobrancas,
      upsert: async () => {
        throw new Error("cobrancaAssinatura.upsert não mockado neste teste");
      },
    },
    paciente: {
      findMany: async () => stubPacientes,
    },
    agendamento: {
      findMany: async () => stubAgendamentos,
    },
    medicao: {
      findMany: async () => stubMedicoes,
    },
    plano: {
      findMany: async () => stubPlanos,
    },
    resetSenha: {
      findFirst: async () => null,
    },
    configuracaoSistema: {
      findUnique: async () => ({ senhaPadrao: stubSenhaPadrao }),
      upsert: async (args: { create: { senhaPadrao: string }; update: { senhaPadrao: string } }) => {
        stubSenhaPadrao = args.update.senhaPadrao;
        return { senhaPadrao: stubSenhaPadrao };
      },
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
    broadcastEmail: {
      findMany: async () => stubBroadcastsEmail,
      count: async () => stubBroadcastsEmail.length,
      create: async () => {
        throw new Error("broadcastEmail.create não mockado neste teste");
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
  // Mutação autenticada por cookie exige o token anti-CSRF
  // (double-submit): cookie + header com o mesmo valor.
  const csrf = createCsrfToken();
  return {
    cookie: `nutri_access=${accessToken(SESSION_ID)}; nutri_csrf=${csrf}`,
    "x-csrf-token": csrf,
  };
}

describe("GET /admin/usuarios", () => {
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
      bloqueado: false,
      bloqueioMotivo: null,
      deveTrocarSenha: false,
      cancelamentoMotivo: null,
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
    app = await buildApp(prismaStub(), { sendResetEmail: async () => undefined, sendVerificationEmail: async () => undefined });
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
    app = await buildApp(prismaStub(), { sendResetEmail: async () => undefined, sendVerificationEmail: async () => undefined });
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
    app = await buildApp(prismaStub(), { sendResetEmail: async () => undefined, sendVerificationEmail: async () => undefined });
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
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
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

describe("POST /admin/usuarios/:id/assinatura/cancelar, /bloquear e /desbloquear", () => {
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

  beforeEach(() => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubAuditoria = [];
  });

  it("cancela a assinatura com motivo e registra ASSINATURA_CANCELADA", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/assinatura/cancelar`,
      headers: authHeaders(),
      payload: { observacoes: "Inadimplência reiterada." },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.usuario.statusPagamento).toBe("cancelada");
    expect(body.usuario.cancelamentoMotivo).toBe("Inadimplência reiterada.");
    expect(body.usuario.bloqueado).toBe(false);
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "ASSINATURA_CANCELADA",
      entidade: "nutricionista",
      entidadeId: NUTRI_ID,
      detalhes: "Assinatura cancelada. Motivo: Inadimplência reiterada.",
    });
  });

  it("bloqueia com motivo, revoga as sessões e registra USUARIO_BLOQUEADO", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/bloquear`,
      headers: authHeaders(),
      payload: { observacoes: "Uso indevido da conta." },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.usuario.bloqueado).toBe(true);
    expect(body.usuario.bloqueioMotivo).toBe("Uso indevido da conta.");
    // Bloquear não cancela a assinatura: ações independentes.
    expect(body.usuario.statusPagamento).toBe("ativa");
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "USUARIO_BLOQUEADO",
      entidade: "nutricionista",
      entidadeId: NUTRI_ID,
      detalhes: "Usuário bloqueado: Ana Souza. Motivo: Uso indevido da conta.",
    });
  });

  it("desbloqueia com motivo e registra USUARIO_DESBLOQUEADO", async () => {
    stubUsers[1]!.bloqueadoEm = new Date("2026-12-10T10:00:00.000Z");
    stubUsers[1]!.bloqueioMotivo = "Uso indevido da conta.";

    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/desbloquear`,
      headers: authHeaders(),
      payload: { observacoes: "Regularizado." },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.usuario.bloqueado).toBe(false);
    expect(body.usuario.bloqueioMotivo).toBeNull();
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      acao: "USUARIO_DESBLOQUEADO",
      detalhes: "Usuário desbloqueado. Motivo: Regularizado.",
    });
  });

  it("responde 400 sem observações (motivo obrigatório)", async () => {
    for (const rota of [
      `/admin/usuarios/${NUTRI_ID}/assinatura/cancelar`,
      `/admin/usuarios/${NUTRI_ID}/bloquear`,
      `/admin/usuarios/${NUTRI_ID}/desbloquear`,
    ]) {
      const response = await app.inject({
        method: "POST",
        url: rota,
        headers: authHeaders(),
        payload: { observacoes: "" },
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().codigo).toBe("VALIDACAO_INVALIDA");
    }
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 400 ao cancelar usuário sem assinatura", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${ADMIN_ID}/assinatura/cancelar`,
      headers: authHeaders(),
      payload: { observacoes: "Sem motivo." },
    });

    // O admin não pode cancelar a própria assinatura (o alvo é ele
    // mesmo); sem assinatura, a recusa seria a mesma.
    expect(response.statusCode).toBe(400);
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 400 ao bloquear a si mesmo", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${ADMIN_ID}/bloquear`,
      headers: authHeaders(),
      payload: { observacoes: "Teste." },
    });

    expect(response.statusCode).toBe(400);
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 404 para usuário inexistente", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/admin/usuarios/00000000-0000-4000-8000-000000000199/bloquear",
      headers: authHeaders(),
      payload: { observacoes: "Teste." },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().codigo).toBe("NAO_ENCONTRADO");
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";

    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/bloquear`,
      headers: authHeaders(),
      payload: { observacoes: "Teste." },
    });

    expect(response.statusCode).toBe(403);
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 401 sem sessão", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/bloquear`,
      payload: { observacoes: "Teste." },
    });

    expect(response.statusCode).toBe(401);
  });

  it("concede o VIP com motivo e registra VIP_CONCEDIDO", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/assinatura/vip`,
      headers: authHeaders(),
      payload: { observacoes: "Parceira do lançamento." },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.usuario.statusPagamento).toBe("vip");
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "VIP_CONCEDIDO",
      entidade: "nutricionista",
      entidadeId: NUTRI_ID,
      detalhes:
        "Assinatura VIP concedida a Ana Souza. Motivo: Parceira do lançamento.",
    });
  });

  it("revoga o VIP com motivo e registra VIP_REVOGADO", async () => {
    stubUsers[1]!.assinatura = {
      planoId: "unico",
      status: "vip",
      currentPeriodEnd: null,
      cancelamentoMotivo: null,
      trialInicioEm: null,
      trialFimEm: null,
    };

    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/assinatura/vip/revogar`,
      headers: authHeaders(),
      payload: { observacoes: "Fim da parceria." },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.usuario.statusPagamento).toBe("cancelada");
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      acao: "VIP_REVOGADO",
      detalhes: "Assinatura VIP revogada de Ana Souza. Motivo: Fim da parceria.",
    });
  });

  it("responde 400 ao revogar VIP de quem não tem VIP", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/assinatura/vip/revogar`,
      headers: authHeaders(),
      payload: { observacoes: "Teste." },
    });

    expect(response.statusCode).toBe(400);
    expect(stubAuditoria).toHaveLength(0);
  });
});

describe("GET/PATCH /admin/configuracoes/senha-padrao e POST /admin/usuarios/:id/senha/reset", () => {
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

  beforeEach(() => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubAuditoria = [];
    stubSenhaPadrao = "senha-padrao-123";
  });

  it("devolve a senha padrão atual", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/admin/configuracoes/senha-padrao",
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ senhaPadrao: "senha-padrao-123" });
  });

  it("altera a senha padrão e registra SENHA_PADRAO_ALTERADA", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: "/admin/configuracoes/senha-padrao",
      headers: authHeaders(),
      payload: { senhaPadrao: "Nova-senha-padrao1" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ senhaPadrao: "Nova-senha-padrao1" });
    expect(stubSenhaPadrao).toBe("Nova-senha-padrao1");
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      acao: "SENHA_PADRAO_ALTERADA",
      entidade: "configuracoes",
    });
  });

  it("responde 400 para senha padrão curta", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: "/admin/configuracoes/senha-padrao",
      headers: authHeaders(),
      payload: { senhaPadrao: "curta" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().codigo).toBe("VALIDACAO_INVALIDA");
  });

  it("reseta a senha, marca a troca obrigatória e registra SENHA_RESETADA_PELO_ADMIN", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/senha/reset`,
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.usuario.deveTrocarSenha).toBe(true);
    expect(body.usuario).not.toHaveProperty("senhaPadrao");
    expect(stubUsers[1]!.deveTrocarSenhaEm).not.toBeNull();
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "SENHA_RESETADA_PELO_ADMIN",
      entidade: "nutricionista",
      entidadeId: NUTRI_ID,
    });
  });

  it("responde 400 ao resetar sem senha padrão definida", async () => {
    stubSenhaPadrao = null;
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${NUTRI_ID}/senha/reset`,
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(stubUsers[1]!.deveTrocarSenhaEm).toBeNull();
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 400 ao resetar a própria senha", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/admin/usuarios/${ADMIN_ID}/senha/reset`,
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";
    const response = await app.inject({
      method: "GET",
      url: "/admin/configuracoes/senha-padrao",
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(403);
  });

  it("responde 401 sem sessão", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/admin/configuracoes/senha-padrao",
    });
    expect(response.statusCode).toBe(401);
  });
});

describe("GET /admin/financeiro", () => {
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

  it("devolve o financeiro da plataforma para administrador", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubCobrancas = [
      {
        id: "00000000-0000-4000-8000-000000000401",
        assinaturaId: `assinatura-${NUTRI_ID}`,
        asaasPaymentId: null,
        valor: { toNumber: () => 35 },
        vencimento: new Date("2026-12-05T00:00:00.000Z"),
        formaPagamento: "pix",
        status: "paga",
        pagoEm: new Date("2026-12-05T10:00:00.000Z"),
      },
      {
        id: "00000000-0000-4000-8000-000000000402",
        assinaturaId: `assinatura-${NUTRI_ID}`,
        asaasPaymentId: null,
        valor: { toNumber: () => 35 },
        vencimento: new Date("2027-01-05T00:00:00.000Z"),
        formaPagamento: "cartao",
        status: "pendente",
        pagoEm: null,
      },
    ];

    const response = await app.inject({
      method: "GET",
      url: "/admin/financeiro?mes=2026-12",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.financeiro.mes).toBe("2026-12");
    expect(body.financeiro.receitaRecebida).toBe(35);
    expect(body.financeiro.receitaMensalRecorrente).toBe(35);
    expect(body.financeiro.porNutricionista).toHaveLength(1);
    expect(body.financeiro.porNutricionista[0]).toMatchObject({
      nome: "Ana Souza",
      statusPagamento: "ativa",
      recebidoNoMes: 35,
      proximaCobranca: { vencimento: "2027-01-05", valor: 35 },
    });
    expect(body.financeiro.cobrancasRecentes).toHaveLength(2);
    expect(body.financeiro.totalCobrancasRegistradas).toBe(2);
    // A conta do próprio admin não entra nas contagens por situação.
    const semPlano = body.financeiro.porStatus.find(
      (item: { status: string }) => item.status === "sem_plano"
    );
    expect(semPlano.total).toBe(0);
  });

  it("filtra as cobranças por situação e busca na query", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubCobrancas = [
      {
        id: "00000000-0000-4000-8000-000000000401",
        assinaturaId: `assinatura-${NUTRI_ID}`,
        asaasPaymentId: null,
        valor: { toNumber: () => 35 },
        vencimento: new Date("2026-12-05T00:00:00.000Z"),
        formaPagamento: "boleto",
        status: "paga",
        pagoEm: new Date("2026-12-05T10:00:00.000Z"),
      },
      {
        id: "00000000-0000-4000-8000-000000000402",
        assinaturaId: `assinatura-${NUTRI_ID}`,
        asaasPaymentId: null,
        valor: { toNumber: () => 35 },
        vencimento: new Date("2027-01-05T00:00:00.000Z"),
        formaPagamento: "cartao",
        status: "pendente",
        pagoEm: null,
      },
    ];

    const filtrada = await app.inject({
      method: "GET",
      url: "/admin/financeiro?mes=2026-12&cobrancaStatus=paga&busca=ana",
      headers: authHeaders(),
    });
    expect(filtrada.statusCode).toBe(200);
    const body = filtrada.json();
    expect(body.financeiro.cobrancasRecentes).toHaveLength(1);
    expect(body.financeiro.cobrancasRecentes[0].formaPagamento).toBe("boleto");
    expect(body.financeiro.cobrancasFiltradasTotal).toBe(1);
    expect(body.financeiro.totalCobrancasRegistradas).toBe(2);

    const invalida = await app.inject({
      method: "GET",
      url: "/admin/financeiro?mes=2026-12&cobrancaStatus=atrasada",
      headers: authHeaders(),
    });
    expect(invalida.statusCode).toBe(400);
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";

    const response = await app.inject({
      method: "GET",
      url: "/admin/financeiro?mes=2026-12",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(403);
  });

  it("responde 400 para mês inválido", async () => {
    stubPapel = "ADMINISTRADOR";

    const response = await app.inject({
      method: "GET",
      url: "/admin/financeiro?mes=12-2026",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(400);
  });
});

describe("GET /admin/relatorios", () => {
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

  it("devolve o relatório da plataforma para administrador", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubCobrancas = [
      {
        id: "00000000-0000-4000-8000-000000000401",
        assinaturaId: `assinatura-${NUTRI_ID}`,
        asaasPaymentId: null,
        valor: { toNumber: () => 35 },
        vencimento: new Date("2026-12-05T00:00:00.000Z"),
        formaPagamento: "pix",
        status: "paga",
        pagoEm: new Date("2026-12-05T10:00:00.000Z"),
      },
    ];
    stubPacientes = [
      {
        id: "paciente-1",
        nutricionistaId: NUTRI_ID,
        criadoEm: new Date("2026-12-03T10:00:00.000Z"),
        arquivadoEm: null,
      },
    ];
    stubAgendamentos = [
      {
        nutricionistaId: NUTRI_ID,
        pacienteId: "paciente-1",
        data: new Date("2026-12-04T00:00:00.000Z"),
        status: "concluida",
        tipoConsulta: "primeira_consulta",
      },
    ];
    stubMedicoes = [
      {
        pacienteId: "paciente-1",
        data: new Date("2026-12-04T00:00:00.000Z"),
        paciente: { nutricionistaId: NUTRI_ID },
      },
    ];
    stubPlanos = [
      {
        criadoPor: NUTRI_ID,
        criadoEm: new Date("2026-12-06T10:00:00.000Z"),
        modelo: false,
      },
    ];

    const response = await app.inject({
      method: "GET",
      url: "/admin/relatorios?inicio=2026-12-01&fim=2026-12-31",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.relatorio.inicio).toBe("2026-12-01");
    expect(body.relatorio.fim).toBe("2026-12-31");
    expect(body.relatorio.pacientes).toEqual({
      total: 1,
      ativos: 1,
      novosNoPeriodo: 1,
    });
    expect(body.relatorio.atendimentos.concluidos).toBe(1);
    expect(body.relatorio.medicoes.total).toBe(1);
    expect(body.relatorio.planos.total).toBe(1);
    expect(body.relatorio.assinaturas.receitaRecebida).toBe(35);
    expect(body.relatorio.porNutricionista[0]).toMatchObject({
      nome: "Ana Souza",
      pacientesAtivos: 1,
      consultasConcluidas: 1,
      medicoes: 1,
      planos: 1,
      receitaRecebida: 35,
    });
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";

    const response = await app.inject({
      method: "GET",
      url: "/admin/relatorios?inicio=2026-12-01&fim=2026-12-31",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(403);
  });

  it("responde 400 para período invertido", async () => {
    stubPapel = "ADMINISTRADOR";

    const response = await app.inject({
      method: "GET",
      url: "/admin/relatorios?inicio=2026-12-31&fim=2026-12-01",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(400);
  });
});

describe("GET/POST /admin/email/broadcasts", () => {
  const previousSecret = process.env.SESSION_SECRET;
  const previousSesFrom = process.env.SES_FROM;
  const previousSesRegion = process.env.SES_REGION;
  const previousAwsRegion = process.env.AWS_DEFAULT_REGION;
  let app: FastifyInstance;

  beforeAll(async () => {
process.env.SESSION_SECRET = TEST_SECRET;
    // Sem SES configurado: o POST é recusado antes de qualquer envio.
    delete process.env.SES_FROM;
    delete process.env.SES_REGION;
    delete process.env.AWS_DEFAULT_REGION;
    app = await buildApp(prismaStub(), { sendResetEmail: async () => undefined, sendVerificationEmail: async () => undefined });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
else process.env.SESSION_SECRET = previousSecret;
    if (previousSesFrom === undefined) delete process.env.SES_FROM;
    else process.env.SES_FROM = previousSesFrom;
    if (previousSesRegion === undefined) delete process.env.SES_REGION;
    else process.env.SES_REGION = previousSesRegion;
    if (previousAwsRegion === undefined) delete process.env.AWS_DEFAULT_REGION;
    else process.env.AWS_DEFAULT_REGION = previousAwsRegion;
  });

  it("lista os broadcasts enviados para administrador", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubBroadcastsEmail = baseBroadcastsEmail();

    const response = await app.inject({
      method: "GET",
      url: "/admin/email/broadcasts?page=1&pageSize=20",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.broadcasts.total).toBe(1);
    expect(body.broadcasts.items[0]).toEqual(
      expect.objectContaining({
        assunto: "Manutenção no sábado",
        status: "enviado",
        remetenteNome: "Admin",
        totalDestinatarios: 1,
        enviados: 1,
        falhas: 0,
        destinatarios: [
          {
            nutricionistaId: "00000000-0000-4000-8000-000000000002",
            nome: "Ana Souza",
            email: "ana@example.com",
          },
        ],
      })
    );
  });

  it("responde 403 para nutricionista comum no GET e no POST", async () => {
    stubPapel = "NUTRICIONISTA";

    const getResponse = await app.inject({
      method: "GET",
      url: "/admin/email/broadcasts",
      headers: authHeaders(),
    });
    expect(getResponse.statusCode).toBe(403);

    const postResponse = await app.inject({
      method: "POST",
      url: "/admin/email/broadcasts",
      headers: authHeaders(),
      payload: { assunto: "Aviso", texto: "Texto do aviso." },
    });
    expect(postResponse.statusCode).toBe(403);
  });

  it("responde 400 no POST quando o SES não está configurado", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();

    const response = await app.inject({
      method: "POST",
      url: "/admin/email/broadcasts",
      headers: authHeaders(),
      payload: { assunto: "Aviso", texto: "Texto do aviso." },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().detalhes.erro).toMatch(/configurado/);
  });

  it("responde 400 no POST com assunto vazio", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();

    const response = await app.inject({
      method: "POST",
      url: "/admin/email/broadcasts",
      headers: authHeaders(),
      payload: { assunto: " ", texto: "Texto do aviso." },
    });

    expect(response.statusCode).toBe(400);
  });

  it("responde 400 no POST individual com destino sem UUID", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();

    const response = await app.inject({
      method: "POST",
      url: "/admin/email/broadcasts",
      headers: authHeaders(),
      payload: {
        assunto: "Aviso",
        texto: "Texto do aviso.",
        destino: { tipo: "nutricionista", nutricionistaId: "ana" },
      },
    });

    expect(response.statusCode).toBe(400);
  });
});

// M9: nenhuma rota /admin/* pode existir fora do grupo protegido
// (authenticate + requireAdmin). O teste lê o registro de rotas do
// app.ts — toda rota "/admin..." precisa ser registrada via `adminApp`
// — e ainda injeta cada uma delas como nutricionista comum e sem
// sessão, esperando 403/401. Uma rota admin nova registrada no grupo
// errado falha aqui antes de chegar em produção.
describe("grupo protegido das rotas /admin/* (M9)", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET = TEST_SECRET;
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

  function rotasAdminRegistradas() {
    const fonte = readFileSync(join(__dirname, "app.ts"), "utf8");
    const rotas = [
      ...fonte.matchAll(
        /adminApp\.(get|post|patch|put|delete)\(\s*"([^"]+)"/g
      ),
    ].map((match) => ({
      method: match[1]!.toUpperCase(),
      url: match[2]!,
    }));
    // Todo literal "/admin..." do arquivo tem que ser uma dessas rotas:
    // se alguém registrar /admin/* em `app`/`privateApp` (ou outro
    // receptor), a contagem diverge e o teste falha.
    const literaisAdmin = fonte.match(/"\/admin/g) ?? [];
    expect(literaisAdmin.length).toBe(rotas.length);
    expect(rotas.length).toBeGreaterThan(0);
    expect(rotas.every((rota) => rota.url.startsWith("/admin"))).toBe(true);
    return rotas;
  }

  it("toda rota /admin/* é registrada no grupo adminApp", () => {
    rotasAdminRegistradas();
  });

  it("toda rota /admin/* responde 403 para nutricionista comum e 401 sem sessão", async () => {
    stubPapel = "NUTRICIONISTA";
    stubUsers = baseUsers();

    for (const rota of rotasAdminRegistradas()) {
      const url = rota.url.replace(/:[^/]+/g, NUTRI_ID);
      const comoNutricionista = await app.inject({
        method: rota.method as "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
        url,
        headers: authHeaders(),
        payload: {},
      });
      expect(
        comoNutricionista.statusCode,
        `${rota.method} ${rota.url} como nutricionista comum`
      ).toBe(403);

      const semSessao = await app.inject({
        method: rota.method as "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
        url,
        payload: {},
      });
      expect(
        semSessao.statusCode,
        `${rota.method} ${rota.url} sem sessão`
      ).toBe(401);
    }
  });
});
