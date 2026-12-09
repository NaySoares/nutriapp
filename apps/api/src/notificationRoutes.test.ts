import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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

const TEST_SECRET = "test-secret-for-notification-routes";
// precisa ser UUID: o readAccessToken valida o sessionId do token
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";
const NUTRI_ID = "00000000-0000-4000-8000-000000000001";
const NOTIF_ID = "11111111-1111-4111-8111-111111111111";
const OUTRA_NOTIF_ID = "22222222-2222-4222-8222-222222222222";

const notifRow = {
  id: NOTIF_ID,
  nutricionistaId: NUTRI_ID,
  tipo: "falta",
  titulo: "Maria Silva faltou à consulta",
  mensagem: "Consulta de 09/12/2026 às 09:00 não foi realizada.",
  lida: false,
  link: "/app/agenda",
  agendamentoId: "33333333-3333-4333-8333-333333333333",
  pacienteId: "44444444-4444-4444-8444-444444444444",
  criadoEm: new Date("2026-12-09T12:00:00.000Z"),
  atualizadoEm: new Date("2026-12-09T12:00:00.000Z"),
};

function prismaStub(): PrismaClient {
  return {
    nutricionista: {
      findUnique: async () => ({
        id: NUTRI_ID,
        email: "ana@example.com",
        nome: "Ana Souza",
        crn: "CRN-3 12345",
        papel: "NUTRICIONISTA",
      }),
    },
    sessao: {
      create: async () => ({ id: SESSION_ID, nutricionistaId: NUTRI_ID }),
      findFirst: async () => null,
      findUnique: async () => ({ nutricionistaId: NUTRI_ID }),
    },
    configuracaoNutricionista: {
      findUnique: async () => null,
    },
    agendamento: {
      // Sem agendamentos de amanhã: nenhuma derivada é gerada na leitura.
      findMany: async () => [],
    },
    notificacao: {
      upsert: async (args: { create: Record<string, unknown> }) => ({
        id: "55555555-5555-4555-8555-555555555555",
        criadoEm: new Date(),
        atualizadoEm: new Date(),
        ...args.create,
      }),
      findMany: async () => [notifRow],
      count: async () => 1,
      // Simula o isolamento por nutricionista: a notificação de outro
      // nutricionista não é encontrada pelo `where` (id + nutricionistaId).
      updateMany: async (args: { where: { id: string } }) => ({
        count: args.where.id === OUTRA_NOTIF_ID ? 0 : 1,
      }),
      deleteMany: async (args: { where: { id: string } }) => ({
        count: args.where.id === OUTRA_NOTIF_ID ? 0 : 1,
      }),
      findFirst: async () => ({ ...notifRow, lida: true }),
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

describe("GET /notifications", () => {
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

  it("devolve as notificações do nutricionista com a contagem de não lidas", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/notifications",
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.notificacoes.items).toHaveLength(1);
    expect(body.notificacoes.items[0].titulo).toBe(
      "Maria Silva faltou à consulta"
    );
    expect(body.notificacoes.total).toBe(1);
    expect(body.notificacoes.naoLidas).toBe(1);
  });

  it("responde 401 sem o cookie de acesso", async () => {
    const response = await app.inject({ method: "GET", url: "/notifications" });

    expect(response.statusCode).toBe(401);
  });

  it("marca uma notificação como lida", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/notifications/${NOTIF_ID}/read`,
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().notificacao.lida).toBe(true);
  });

  it("responde 404 ao marcar a notificação de outro nutricionista", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/notifications/${OUTRA_NOTIF_ID}/read`,
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(404);
  });

  it("responde 404 para id inválido", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: "/notifications/nao-e-uuid/read",
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(404);
  });

  it("marca todas como lidas", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/notifications/read-all",
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().atualizadas).toBe(1);
  });

  it("remove a notificação do nutricionista", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/notifications/${NOTIF_ID}`,
      headers: { cookie: `nutri_access=${accessToken(SESSION_ID)}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });
});
