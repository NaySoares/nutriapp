import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";
import { createCsrfToken } from "./middleware/csrf.js";

// Mesmo padrão do notificationRoutes.test.ts: o app importa o Prisma
// Client de verdade (valor); sem o client gerado o módulo é mockado e o
// `buildApp` recebe um stub do Prisma.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: { JsonNull: null },
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const TEST_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";
const NUTRI_ID = "00000000-0000-4000-8000-000000000002";
const PATIENT_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_PATIENT_ID = "44444444-4444-4444-8444-444444444444";

type StubProntuario = {
  id: string;
  pacienteId: string;
  nivelAtividade: string | null;
  esporte: string | null;
  frequenciaSemanal: string | null;
  duracaoMediaMin: number | null;
  tempoSentado: string | null;
  sonoHoras: { toNumber: () => number } | null;
  aguaLitros: { toNumber: () => number } | null;
  alergias: string[];
  medicamentos: string | null;
  precaucoes: string | null;
  anamnese: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
};

type StubLembrete = {
  id: string;
  pacienteId: string;
  nutricionistaId: string;
  titulo: string;
  descricao: string | null;
  data: Date | null;
  concluido: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
};

let stubProntuarios: StubProntuario[] = [];
let stubLembretes: StubLembrete[] = [];

function decimal(value: number | null) {
  return value === null ? null : { toNumber: () => value };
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
    sessao: {
      findUnique: async (args: { where: { id: string } }) =>
        args.where.id === SESSION_ID
          ? { id: SESSION_ID, nutricionistaId: NUTRI_ID }
          : null,
    },
    // Guard somente-leitura da conta restaurada consulta o dono.
    nutricionista: {
      findUnique: async () => ({
        id: NUTRI_ID,
        nome: "Nutri Teste",
        prefixoNome: null,
        email: "nutri@example.com",
        crn: null,
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        bloqueioMotivo: null,
        deveTrocarSenhaEm: null,
        deletadoEm: null,
        ultimoLoginEm: null,
        restauradaEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
        assinatura: null,
      }),
    },
    paciente: {
      findFirst: async (args: {
        where: { id: string; nutricionistaId: string };
      }) =>
        args.where.id === PATIENT_ID &&
        args.where.nutricionistaId === NUTRI_ID
          ? { id: PATIENT_ID, nome: "Maria Silva" }
          : null,
      updateMany: async (args: {
        where: { id: string; nutricionistaId: string };
      }) =>
        args.where.id === PATIENT_ID &&
        args.where.nutricionistaId === NUTRI_ID
          ? { count: 1 }
          : { count: 0 },
    },
    prontuario: {
      findUnique: async (args: { where: { pacienteId: string } }) =>
        stubProntuarios.find(
          (row) => row.pacienteId === args.where.pacienteId,
        ) ?? null,
      upsert: async (args: {
        where: { pacienteId: string };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const existente = stubProntuarios.find(
          (row) => row.pacienteId === args.where.pacienteId,
        );
        if (existente) {
          Object.assign(existente, {
            nivelAtividade:
              args.update.nivelAtividade ?? existente.nivelAtividade,
            esporte: args.update.esporte ?? existente.esporte,
            frequenciaSemanal:
              args.update.frequenciaSemanal ?? existente.frequenciaSemanal,
            duracaoMediaMin:
              args.update.duracaoMediaMin ?? existente.duracaoMediaMin,
            tempoSentado: args.update.tempoSentado ?? existente.tempoSentado,
            sonoHoras:
              args.update.sonoHoras === undefined
                ? existente.sonoHoras
                : decimal(args.update.sonoHoras as number | null),
            aguaLitros:
              args.update.aguaLitros === undefined
                ? existente.aguaLitros
                : decimal(args.update.aguaLitros as number | null),
            alergias: args.update.alergias ?? existente.alergias,
            medicamentos: args.update.medicamentos ?? existente.medicamentos,
            precaucoes: args.update.precaucoes ?? existente.precaucoes,
            anamnese: args.update.anamnese ?? existente.anamnese,
            atualizadoEm: new Date(),
          });
          return existente;
        }
        const row: StubProntuario = {
          id: randomUUID(),
          pacienteId: args.where.pacienteId,
          nivelAtividade: (args.create.nivelAtividade as string | null) ?? null,
          esporte: (args.create.esporte as string | null) ?? null,
          frequenciaSemanal:
            (args.create.frequenciaSemanal as string | null) ?? null,
          duracaoMediaMin:
            (args.create.duracaoMediaMin as number | null) ?? null,
          tempoSentado: (args.create.tempoSentado as string | null) ?? null,
          sonoHoras: decimal(args.create.sonoHoras as number | null),
          aguaLitros: decimal(args.create.aguaLitros as number | null),
          alergias: (args.create.alergias as string[] | undefined) ?? [],
          medicamentos: (args.create.medicamentos as string | null) ?? null,
          precaucoes: (args.create.precaucoes as string | null) ?? null,
          anamnese: (args.create.anamnese as string | null) ?? null,
          criadoEm: new Date(),
          atualizadoEm: new Date(),
        };
        stubProntuarios.push(row);
        return row;
      },
    },
    lembrete: {
      findMany: async (args: { where: { pacienteId: string } }) =>
        stubLembretes.filter(
          (row) => row.pacienteId === args.where.pacienteId,
        ),
      create: async (args: { data: Record<string, unknown> }) => {
        const row: StubLembrete = {
          id: randomUUID(),
          pacienteId: args.data.pacienteId as string,
          nutricionistaId: args.data.nutricionistaId as string,
          titulo: args.data.titulo as string,
          descricao: (args.data.descricao as string | null) ?? null,
          data: (args.data.data as Date | null) ?? null,
          concluido: false,
          criadoEm: new Date(),
          atualizadoEm: new Date(),
        };
        stubLembretes.push(row);
        return row;
      },
      findFirst: async (args: {
        where: { id: string; nutricionistaId: string };
      }) =>
        stubLembretes.find(
          (row) =>
            row.id === args.where.id &&
            row.nutricionistaId === args.where.nutricionistaId,
        ) ?? null,
      update: async (args: {
        where: { id: string };
        data: { concluido: boolean };
      }) => {
        const row = stubLembretes.find((item) => item.id === args.where.id);
        if (!row) throw new Error("registro não encontrado");
        row.concluido = args.data.concluido;
        return row;
      },
      delete: async (args: { where: { id: string } }) => {
        stubLembretes = stubLembretes.filter(
          (row) => row.id !== args.where.id,
        );
        return { id: args.where.id };
      },
    },
    auditoriaAcesso: {
      create: async () => ({ id: randomUUID() }),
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
    }),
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

describe("prontuário e lembretes — rotas", () => {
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
    stubProntuarios = [];
    stubLembretes = [];
  });

  it("GET /patients/:id/prontuario devolve null sem prontuário e o prontuário depois do PUT", async () => {
    const vazio = await app.inject({
      method: "GET",
      url: `/patients/${PATIENT_ID}/prontuario`,
      headers: authHeaders(),
    });
    expect(vazio.statusCode).toBe(200);
    expect(vazio.json()).toEqual({ prontuario: null });

    const salvo = await app.inject({
      method: "PUT",
      url: `/patients/${PATIENT_ID}/prontuario`,
      headers: authHeaders(),
      payload: {
        nivelAtividade: "Moderadamente ativo",
        esporte: "Musculação",
        alergias: ["Leite e derivados"],
        sonoHoras: 7,
      },
    });
    expect(salvo.statusCode).toBe(200);
    expect(salvo.json().prontuario.alergias).toEqual(["Leite e derivados"]);
    expect(salvo.json().prontuario.sonoHoras).toBe(7);

    const lido = await app.inject({
      method: "GET",
      url: `/patients/${PATIENT_ID}/prontuario`,
      headers: authHeaders(),
    });
    expect(lido.json().prontuario.esporte).toBe("Musculação");
  });

  it("PUT com nível de atividade inválido devolve 400", async () => {
    const resposta = await app.inject({
      method: "PUT",
      url: `/patients/${PATIENT_ID}/prontuario`,
      headers: authHeaders(),
      payload: { nivelAtividade: "Super ativo" },
    });
    expect(resposta.statusCode).toBe(400);
  });

  it("paciente de outro nutricionista devolve 404 no prontuário e nos lembretes", async () => {
    const prontuario = await app.inject({
      method: "GET",
      url: `/patients/${OTHER_PATIENT_ID}/prontuario`,
      headers: authHeaders(),
    });
    expect(prontuario.statusCode).toBe(404);
    const lembretes = await app.inject({
      method: "GET",
      url: `/patients/${OTHER_PATIENT_ID}/lembretes`,
      headers: authHeaders(),
    });
    expect(lembretes.statusCode).toBe(404);
  });

  it("sem sessão devolve 401", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: `/patients/${PATIENT_ID}/prontuario`,
    });
    expect(resposta.statusCode).toBe(401);
  });

  it("lembretes: criar, listar, concluir e excluir", async () => {
    const criado = await app.inject({
      method: "POST",
      url: `/patients/${PATIENT_ID}/lembretes`,
      headers: authHeaders(),
      payload: { titulo: "Revisar tolerância ao plano", data: "2026-12-20" },
    });
    expect(criado.statusCode).toBe(201);
    const id = criado.json().lembrete.id as string;
    expect(criado.json().lembrete.concluido).toBe(false);

    const lista = await app.inject({
      method: "GET",
      url: `/patients/${PATIENT_ID}/lembretes`,
      headers: authHeaders(),
    });
    expect(lista.json().lembretes).toHaveLength(1);

    const concluido = await app.inject({
      method: "PATCH",
      url: `/lembretes/${id}`,
      headers: authHeaders(),
      payload: { concluido: true },
    });
    expect(concluido.statusCode).toBe(200);
    expect(concluido.json().lembrete.concluido).toBe(true);

    const excluido = await app.inject({
      method: "DELETE",
      url: `/lembretes/${id}`,
      headers: authHeaders(),
    });
    expect(excluido.statusCode).toBe(200);
    const listaDepois = await app.inject({
      method: "GET",
      url: `/patients/${PATIENT_ID}/lembretes`,
      headers: authHeaders(),
    });
    expect(listaDepois.json().lembretes).toHaveLength(0);
  });

  it("POST /patients/:id/restore devolve o paciente com arquivadoEm nulo e 404 para outro nutricionista", async () => {
    const restaurado = await app.inject({
      method: "POST",
      url: `/patients/${PATIENT_ID}/restore`,
      headers: authHeaders(),
    });
    expect(restaurado.statusCode).toBe(200);
    expect(restaurado.json().paciente.nome).toBe("Maria Silva");
    expect(restaurado.json().paciente.arquivadoEm).toBeNull();

    const outro = await app.inject({
      method: "POST",
      url: `/patients/${OTHER_PATIENT_ID}/restore`,
      headers: authHeaders(),
    });
    expect(outro.statusCode).toBe(404);
  });

  it("POST de lembrete sem título devolve 400 e PATCH de lembrete inexistente devolve 404", async () => {
    const semTitulo = await app.inject({
      method: "POST",
      url: `/patients/${PATIENT_ID}/lembretes`,
      headers: authHeaders(),
      payload: { titulo: "  " },
    });
    expect(semTitulo.statusCode).toBe(400);
    const inexistente = await app.inject({
      method: "PATCH",
      url: `/lembretes/${randomUUID()}`,
      headers: authHeaders(),
      payload: { concluido: true },
    });
    expect(inexistente.statusCode).toBe(404);
  });
});
