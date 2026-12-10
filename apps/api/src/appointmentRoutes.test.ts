import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";

// Mesmo padrão do notificationRoutes.test.ts: o app importa o Prisma Client
// de verdade (valor); sem o client gerado o módulo é mockado e o `buildApp`
// recebe um stub do Prisma.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: { JsonNull: null },
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const TEST_SECRET = "test-session-secret-para-testes-32+";
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";
const ADMIN_SESSION_ID = "123e4567-e89b-12d3-a456-426614174001";
const ADMIN_ID = "00000000-0000-4000-8000-000000000001";
const NUTRI_ID = "00000000-0000-4000-8000-000000000002";
const OUTRO_NUTRI_ID = "00000000-0000-4000-8000-000000000003";
const ALVO_INEXISTENTE_ID = "00000000-0000-4000-8000-000000000099";

const AGENDAMENTO_CANCELADO_ID = "10000000-0000-4000-8000-000000000001";
const AGENDAMENTO_CONFIRMADO_ID = "10000000-0000-4000-8000-000000000002";
const AGENDAMENTO_CONCLUIDO_ID = "10000000-0000-4000-8000-000000000003";
const AGENDAMENTO_OUTRO_NUTRI_ID = "10000000-0000-4000-8000-000000000004";
const AGENDAMENTO_OUTRO_CONFIRMADO_ID = "10000000-0000-4000-8000-000000000005";
const AGENDAMENTO_INEXISTENTE_ID = "10000000-0000-4000-8000-000000000009";

type StubAgendamento = {
  id: string;
  nutricionistaId: string;
  pacienteId: string | null;
  pacienteNome: string;
  data: Date;
  horario: string;
  duracao: number;
  atendimento: string;
  tipoConsulta: string;
  local: string;
  observacao: string | null;
  status: string;
  criadoEm: Date;
  atualizadoEm: Date;
};

function baseAgendamentos(): StubAgendamento[] {
  const base = {
    pacienteId: "20000000-0000-4000-8000-000000000001",
    pacienteNome: "Maria Silva",
    data: new Date("2026-12-10T00:00:00.000Z"),
    horario: "09:00",
    duracao: 60,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    observacao: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
  };
  return [
    { ...base, id: AGENDAMENTO_CANCELADO_ID, nutricionistaId: NUTRI_ID, status: "cancelada" },
    { ...base, id: AGENDAMENTO_CONFIRMADO_ID, nutricionistaId: NUTRI_ID, status: "confirmada" },
    { ...base, id: AGENDAMENTO_CONCLUIDO_ID, nutricionistaId: NUTRI_ID, status: "concluida" },
    { ...base, id: AGENDAMENTO_OUTRO_NUTRI_ID, nutricionistaId: OUTRO_NUTRI_ID, status: "cancelada" },
    { ...base, id: AGENDAMENTO_OUTRO_CONFIRMADO_ID, nutricionistaId: OUTRO_NUTRI_ID, status: "confirmada" },
  ];
}

let stubAgendamentos: StubAgendamento[] = baseAgendamentos();
let stubAuditoria: Array<Record<string, unknown>> = [];

function prismaStub(): PrismaClient {
  return {
    sessao: {
      findUnique: async (args: { where: { id: string } }) => {
        if (args.where.id === SESSION_ID) return { nutricionistaId: NUTRI_ID };
        if (args.where.id === ADMIN_SESSION_ID)
          return { nutricionistaId: ADMIN_ID };
        return null;
      },
    },
    // Perfis para a validação do modo persona (findProfile): o admin e
    // os dois nutricionistas do stub.
    nutricionista: {
      findUnique: async (args: { where: { id: string } }) => {
        if (args.where.id === ADMIN_ID)
          return {
            id: ADMIN_ID,
            email: "admin@salgaapp.local",
            nome: "Admin",
            crn: null,
            logoPath: null,
            papel: "ADMINISTRADOR",
          };
        if (args.where.id === NUTRI_ID || args.where.id === OUTRO_NUTRI_ID)
          return {
            id: args.where.id,
            email: "nutri@example.com",
            nome: "Nutricionista Alvo",
            crn: "CRN-3 12345",
            logoPath: null,
            papel: "NUTRICIONISTA",
          };
        return null;
      },
    },
    agendamento: {
      findFirst: async (args: { where: { id: string; nutricionistaId: string } }) =>
        stubAgendamentos.find(
          (row) => row.id === args.where.id && row.nutricionistaId === args.where.nutricionistaId,
        ) ?? null,
      findMany: async (args: { where: { nutricionistaId: string } }) =>
        stubAgendamentos.filter(
          (row) => row.nutricionistaId === args.where.nutricionistaId,
        ),
      deleteMany: async (args: { where: { id: string; nutricionistaId: string } }) => {
        const antes = stubAgendamentos.length;
        stubAgendamentos = stubAgendamentos.filter(
          (row) => !(row.id === args.where.id && row.nutricionistaId === args.where.nutricionistaId),
        );
        return { count: antes - stubAgendamentos.length };
      },
      create: async (args: { data: Record<string, unknown> }) => {
        const row: StubAgendamento = {
          id: "30000000-0000-4000-8000-000000000001",
          nutricionistaId: (args.data.nutricionista as { connect: { id: string } }).connect.id,
          pacienteId: null,
          pacienteNome: args.data.pacienteNome as string,
          data: args.data.data as Date,
          horario: args.data.horario as string,
          duracao: args.data.duracao as number,
          atendimento: args.data.atendimento as string,
          tipoConsulta: args.data.tipoConsulta as string,
          local: args.data.local as string,
          observacao: (args.data.observacao as string | null) ?? null,
          status: "aguardando_confirmacao",
          criadoEm: new Date(),
          atualizadoEm: new Date(),
        };
        stubAgendamentos.push(row);
        return row;
      },
      updateMany: async (args: {
        where: { id: string; nutricionistaId: string };
        data: Record<string, unknown>;
      }) => {
        const row = stubAgendamentos.find(
          (item) => item.id === args.where.id && item.nutricionistaId === args.where.nutricionistaId,
        );
        if (!row) return { count: 0 };
        Object.assign(row, args.data, {
          ...(args.data.data ? { data: args.data.data as Date } : {}),
          ...(args.data.observacao !== undefined
            ? { observacao: args.data.observacao as string | null }
            : {}),
        });
        return { count: 1 };
      },
    },
    auditoriaAcesso: {
      create: async (args: { data: Record<string, unknown> }) => {
        const row = { id: "auditoria-id", ...args.data, ocorridoEm: new Date() };
        stubAuditoria.push(row);
        return row;
      },
    },
    // Dono do paciente da consulta do alvo (update valida o vínculo).
    paciente: {
      findFirst: async (args: { where: { id: string; nutricionistaId: string } }) =>
        args.where.id === "20000000-0000-4000-8000-000000000001" &&
        args.where.nutricionistaId === OUTRO_NUTRI_ID
          ? {
              id: args.where.id,
              nome: "Maria Silva",
              dataNascimento: new Date("1990-05-20T00:00:00.000Z"),
              sexo: "F",
            }
          : null,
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

function authHeaders(sessionId: string = SESSION_ID) {
  return { cookie: `nutri_access=${accessToken(sessionId)}` };
}

function personaHeaders(sessionId: string, alvoId: string) {
  return {
    ...authHeaders(sessionId),
    "x-persona-nutricionista": alvoId,
  };
}

describe("DELETE /appointments/:id", () => {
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
    stubAgendamentos = baseAgendamentos();
    stubAuditoria = [];
  });

  it("exclui a consulta cancelada e registra CONSULTA_EXCLUIDA", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_CANCELADO_ID}`,
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(
      stubAgendamentos.some((row) => row.id === AGENDAMENTO_CANCELADO_ID),
    ).toBe(false);
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: NUTRI_ID,
      acao: "CONSULTA_EXCLUIDA",
      entidade: "consulta",
      entidadeId: AGENDAMENTO_CANCELADO_ID,
    });
  });

  it("rejeita a exclusão de consulta confirmada com 422", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_CONFIRMADO_ID}`,
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({
      codigo: "CONSULTA_NAO_CANCELADA",
      mensagem:
        "Somente consultas canceladas podem ser excluídas. Cancele a consulta antes de excluí-la.",
    });
    expect(
      stubAgendamentos.some((row) => row.id === AGENDAMENTO_CONFIRMADO_ID),
    ).toBe(true);
    expect(stubAuditoria).toHaveLength(0);
  });

  it("rejeita a exclusão de consulta concluída com 422", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_CONCLUIDO_ID}`,
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().codigo).toBe("CONSULTA_NAO_CANCELADA");
    expect(
      stubAgendamentos.some((row) => row.id === AGENDAMENTO_CONCLUIDO_ID),
    ).toBe(true);
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 404 para consulta inexistente", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_INEXISTENTE_ID}`,
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().codigo).toBe("NAO_ENCONTRADO");
  });

  it("responde 404 para consulta cancelada de outro nutricionista", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_OUTRO_NUTRI_ID}`,
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().codigo).toBe("NAO_ENCONTRADO");
    expect(
      stubAgendamentos.some((row) => row.id === AGENDAMENTO_OUTRO_NUTRI_ID),
    ).toBe(true);
    expect(stubAuditoria).toHaveLength(0);
  });

  it("responde 401 sem sessão", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_CANCELADO_ID}`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().codigo).toBe("NAO_AUTENTICADO");
  });
});

describe("modo persona nas rotas de agendamentos", () => {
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
    stubAgendamentos = baseAgendamentos();
    stubAuditoria = [];
  });

  it("admin em persona exclui consulta confirmada do alvo e registra CONSULTA_EXCLUIDA_EM_PERSONA", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_OUTRO_CONFIRMADO_ID}`,
      headers: personaHeaders(ADMIN_SESSION_ID, OUTRO_NUTRI_ID),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(
      stubAgendamentos.some((row) => row.id === AGENDAMENTO_OUTRO_CONFIRMADO_ID),
    ).toBe(false);
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "CONSULTA_EXCLUIDA_EM_PERSONA",
      entidade: "consulta",
      entidadeId: AGENDAMENTO_OUTRO_CONFIRMADO_ID,
    });
    expect(String(stubAuditoria[0]?.detalhes)).toContain("em nome de Nutricionista Alvo");
  });

  it("admin em persona não exclui consulta de outro nutricionista que não é o alvo", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_CONFIRMADO_ID}`,
      headers: personaHeaders(ADMIN_SESSION_ID, OUTRO_NUTRI_ID),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().codigo).toBe("NAO_ENCONTRADO");
    expect(stubAuditoria).toHaveLength(0);
  });

  it("nutricionista comum com header de persona recebe 422 PERSONA_INVALIDA", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_OUTRO_CONFIRMADO_ID}`,
      headers: personaHeaders(SESSION_ID, OUTRO_NUTRI_ID),
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().codigo).toBe("PERSONA_INVALIDA");
    expect(
      stubAgendamentos.some((row) => row.id === AGENDAMENTO_OUTRO_CONFIRMADO_ID),
    ).toBe(true);
    expect(stubAuditoria).toHaveLength(0);
  });

  it("admin com alvo inexistente recebe 422 PERSONA_INVALIDA", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_OUTRO_CONFIRMADO_ID}`,
      headers: personaHeaders(ADMIN_SESSION_ID, ALVO_INEXISTENTE_ID),
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().codigo).toBe("PERSONA_INVALIDA");
    expect(stubAuditoria).toHaveLength(0);
  });

  it("admin com persona de si mesmo recebe 422 PERSONA_INVALIDA", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/appointments/${AGENDAMENTO_OUTRO_CONFIRMADO_ID}`,
      headers: personaHeaders(ADMIN_SESSION_ID, ADMIN_ID),
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().codigo).toBe("PERSONA_INVALIDA");
    expect(stubAuditoria).toHaveLength(0);
  });

  it("GET /appointments em persona lista a agenda do alvo", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/appointments",
      headers: personaHeaders(ADMIN_SESSION_ID, OUTRO_NUTRI_ID),
    });

    expect(response.statusCode).toBe(200);
    const ids = (response.json().agendamentos as Array<{ id: string }>).map(
      (item) => item.id
    );
    expect(ids).toEqual(
      expect.arrayContaining([
        AGENDAMENTO_OUTRO_NUTRI_ID,
        AGENDAMENTO_OUTRO_CONFIRMADO_ID,
      ])
    );
    expect(ids).not.toContain(AGENDAMENTO_CONFIRMADO_ID);
  });

  it("GET /appointments com persona inválida recebe 422 PERSONA_INVALIDA", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/appointments",
      headers: personaHeaders(SESSION_ID, OUTRO_NUTRI_ID),
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().codigo).toBe("PERSONA_INVALIDA");
  });

  it("GET /appointments sem header continua listando a agenda do dono da sessão", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/appointments",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const ids = (response.json().agendamentos as Array<{ id: string }>).map(
      (item) => item.id
    );
    expect(ids).toEqual(
      expect.arrayContaining([
        AGENDAMENTO_CANCELADO_ID,
        AGENDAMENTO_CONFIRMADO_ID,
        AGENDAMENTO_CONCLUIDO_ID,
      ])
    );
    expect(ids).not.toContain(AGENDAMENTO_OUTRO_NUTRI_ID);
  });

  it("POST /appointments em persona cria a consulta do alvo e audita em nome dele", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/appointments",
      headers: {
        ...personaHeaders(ADMIN_SESSION_ID, OUTRO_NUTRI_ID),
        "content-type": "application/json",
      },
      payload: {
        paciente: "Novo Paciente",
        data: "2026-12-10",
        dataNascimento: "1990-05-20",
        sexo: "F",
        horario: "14:00",
        duracao: 60,
        atendimento: "particular",
        tipoConsulta: "primeira_consulta",
        local: "consultorio",
        contato: "novo@example.com",
      },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.agendamento.nutricionistaId).toBe(OUTRO_NUTRI_ID);
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "CONSULTA_CRIADA",
      entidade: "consulta",
    });
    expect(String(stubAuditoria[0]?.detalhes)).toContain("em nome de Nutricionista Alvo");
  });

  it("PATCH /appointments/:id em persona muda o status da consulta do alvo", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/appointments/${AGENDAMENTO_OUTRO_CONFIRMADO_ID}`,
      headers: {
        ...personaHeaders(ADMIN_SESSION_ID, OUTRO_NUTRI_ID),
        "content-type": "application/json",
      },
      payload: { status: "cancelada" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().agendamento.status).toBe("cancelada");
    expect(stubAuditoria).toHaveLength(1);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "CONSULTA_ATUALIZADA",
      entidade: "consulta",
      entidadeId: AGENDAMENTO_OUTRO_CONFIRMADO_ID,
    });
    expect(String(stubAuditoria[0]?.detalhes)).toContain("em nome de Nutricionista Alvo");
  });

  it("POST /appointments com persona inválida recebe 422 PERSONA_INVALIDA", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/appointments",
      headers: {
        ...personaHeaders(SESSION_ID, OUTRO_NUTRI_ID),
        "content-type": "application/json",
      },
      payload: {
        paciente: "Novo Paciente",
        data: "2026-12-10",
        dataNascimento: "1990-05-20",
        sexo: "F",
        horario: "14:00",
        duracao: 60,
        atendimento: "particular",
        tipoConsulta: "primeira_consulta",
        local: "consultorio",
        contato: "novo@example.com",
      },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().codigo).toBe("PERSONA_INVALIDA");
    expect(stubAuditoria).toHaveLength(0);
  });
});
