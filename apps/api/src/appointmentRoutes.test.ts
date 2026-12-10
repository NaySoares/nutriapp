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
const NUTRI_ID = "00000000-0000-4000-8000-000000000002";
const OUTRO_NUTRI_ID = "00000000-0000-4000-8000-000000000003";

const AGENDAMENTO_CANCELADO_ID = "10000000-0000-4000-8000-000000000001";
const AGENDAMENTO_CONFIRMADO_ID = "10000000-0000-4000-8000-000000000002";
const AGENDAMENTO_CONCLUIDO_ID = "10000000-0000-4000-8000-000000000003";
const AGENDAMENTO_OUTRO_NUTRI_ID = "10000000-0000-4000-8000-000000000004";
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
  ];
}

let stubAgendamentos: StubAgendamento[] = baseAgendamentos();
let stubAuditoria: Array<Record<string, unknown>> = [];

function prismaStub(): PrismaClient {
  return {
    sessao: {
      findUnique: async (args: { where: { id: string } }) =>
        args.where.id === SESSION_ID ? { nutricionistaId: NUTRI_ID } : null,
    },
    agendamento: {
      findFirst: async (args: { where: { id: string; nutricionistaId: string } }) =>
        stubAgendamentos.find(
          (row) => row.id === args.where.id && row.nutricionistaId === args.where.nutricionistaId,
        ) ?? null,
      deleteMany: async (args: { where: { id: string; nutricionistaId: string } }) => {
        const antes = stubAgendamentos.length;
        stubAgendamentos = stubAgendamentos.filter(
          (row) => !(row.id === args.where.id && row.nutricionistaId === args.where.nutricionistaId),
        );
        return { count: antes - stubAgendamentos.length };
      },
    },
    auditoriaAcesso: {
      create: async (args: { data: Record<string, unknown> }) => {
        const row = { id: "auditoria-id", ...args.data, ocorridoEm: new Date() };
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
