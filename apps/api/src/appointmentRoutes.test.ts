import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";
import { createCsrfToken } from "./middleware/csrf.js";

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
const PACIENTE_ID = "20000000-0000-4000-8000-000000000001";
const PACIENTE_SEM_CONSULTAS_ID = "20000000-0000-4000-8000-000000000002";
const PACIENTE_INEXISTENTE_ID = "20000000-0000-4000-8000-000000000099";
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
// Pacientes cadastrados pelo novo atendimento (POST /appointments sem
// pacienteId): o stub guarda o registro para a listagem enxergá-lo.
let stubPacientes: Array<Record<string, unknown>> = [];
let stubAuditoria: Array<Record<string, unknown>> = [];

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
      findMany: async (args: {
        where: {
          nutricionistaId: string;
          pacienteId?: string;
          status?: { in?: string[]; not?: string };
          id?: { not?: string };
          data?: Date;
        };
        take?: number;
      }) => {
        let rows = stubAgendamentos.filter(
          (row) => row.nutricionistaId === args.where.nutricionistaId,
        );
        if (args.where.pacienteId) {
          rows = rows.filter((row) => row.pacienteId === args.where.pacienteId);
        }
        const statusIn = args.where.status?.in;
        if (statusIn) {
          rows = rows.filter((row) => statusIn.includes(row.status));
        }
        // `findConflicts` filtra por `status: { not: "cancelada" }` e
        // exclui a própria consulta (`id: { not: ... }`) — o stub precisa
        // honrar esses filtros, senão toda edição no mesmo horário
        // conflitaria com a consulta cancelada do mesmo dia.
        if (args.where.status?.not) {
          rows = rows.filter((row) => row.status !== args.where.status?.not);
        }
        if (args.where.id?.not) {
          rows = rows.filter((row) => row.id !== args.where.id?.not);
        }
        if (args.where.data) {
          rows = rows.filter(
            (row) => row.data.getTime() === (args.where.data as Date).getTime(),
          );
        }
        if (typeof args.take === "number") rows = rows.slice(0, args.take);
        return rows;
      },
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
          pacienteId:
            (args.data.paciente as { connect: { id: string } } | undefined)
              ?.connect.id ?? null,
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
    // Dono do paciente (a consulta e o vínculo) — inclui o paciente da
    // consulta do alvo (update valida o vínculo em persona).
    paciente: {
      findFirst: async (args: { where: { id: string; nutricionistaId: string } }) => {
        const conhecido =
          args.where.id === PACIENTE_ID ||
          args.where.id === PACIENTE_SEM_CONSULTAS_ID;
        if (conhecido && args.where.nutricionistaId === NUTRI_ID)
          return {
            id: args.where.id,
            nome: "Maria Silva",
            contato: "maria@example.com",
            dataNascimento: new Date("1990-05-20T00:00:00.000Z"),
            sexo: "F",
            status: "ativo",
          };
        if (
          args.where.id === "20000000-0000-4000-8000-000000000001" &&
          args.where.nutricionistaId === OUTRO_NUTRI_ID
        )
          return {
            id: args.where.id,
            nome: "Maria Silva",
            dataNascimento: new Date("1990-05-20T00:00:00.000Z"),
            sexo: "F",
          };
        // Paciente cadastrado pelo novo atendimento também é dono-válido
        // (o vínculo da consulta e a listagem passam por aqui).
        return (
          stubPacientes.find(
            (row) =>
              row.id === args.where.id &&
              row.nutricionistaId === args.where.nutricionistaId,
          ) ?? null
        );
      },
      create: async (args: { data: Record<string, unknown> }) => {
        const row: Record<string, unknown> = {
          id: `20000000-0000-4000-8000-00000000010${stubPacientes.length + 1}`,
          cpf: null,
          email: null,
          telefone: null,
          profissao: null,
          objetivo: null,
          metaPesoKg: null,
          metaPesoData: null,
          arquivadoEm: null,
          criadoEm: new Date(),
          atualizadoEm: new Date(),
          ...args.data,
        };
        stubPacientes.push(row);
        return row;
      },
      // Listagem de pacientes (GET /patients): mesmo filtro do
      // repositório — dono e não arquivado.
      findMany: async (args: {
        where: {
          nutricionistaId: string;
          arquivadoEm?: null;
          nome?: { contains: string };
        };
        skip?: number;
        take?: number;
      }) => {
        let rows = stubPacientes.filter(
          (row) => row.nutricionistaId === args.where.nutricionistaId,
        );
        if (args.where.arquivadoEm === null) {
          rows = rows.filter((row) => row.arquivadoEm === null);
        }
        if (args.where.nome) {
          rows = rows.filter((row) =>
            String(row.nome)
              .toLocaleLowerCase("pt-BR")
              .includes(args.where.nome!.contains.toLocaleLowerCase("pt-BR")),
          );
        }
        return rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      },
      count: async (args: {
        where: { nutricionistaId: string; arquivadoEm?: null };
      }) =>
        stubPacientes.filter(
          (row) =>
            row.nutricionistaId === args.where.nutricionistaId &&
            (args.where.arquivadoEm !== null || row.arquivadoEm === null),
        ).length,
    },
    // Configurações mínimas: a listagem de pacientes lê o fuso daqui.
    configuracaoNutricionista: {
      findUnique: async () => ({
        formulaPadrao: "mifflin",
        fatoresAtividade: {},
        timezone: "America/Sao_Paulo",
        valorConsultaBase: null,
        valorRetornoBase: null,
        valorRetornoUsaBase: false,
        horaInicioExpediente: "08:00",
        horaFimExpediente: "18:00",
        diasAtendimento: [1, 2, 3, 4, 5],
        duracaoConsultaPadraoMin: 50,
        intervaloEntreConsultasMin: 0,
        formasPagamento: ["pix"],
        primeiroDiaSemana: "domingo",
        lembretes: null,
        intervaloRetornoPadraoDias: 30,
        avisoCancelamentoHoras: 24,
        antecedenciaMarcacaoPacienteHoras: 2,
        horizonteMarcacaoPacienteDias: 60,
      }),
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

function authHeaders(sessionId: string = SESSION_ID) {
  // Mutação autenticada por cookie exige o token anti-CSRF
  // (double-submit): cookie + header com o mesmo valor.
  const csrf = createCsrfToken();
  return {
    cookie: `nutri_access=${accessToken(sessionId)}; nutri_csrf=${csrf}`,
    "x-csrf-token": csrf,
  };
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
    app = await buildApp(prismaStub(), { sendResetEmail: async () => undefined, sendVerificationEmail: async () => undefined });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  beforeEach(() => {
    stubAgendamentos = baseAgendamentos();
    stubPacientes = [];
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
    app = await buildApp(prismaStub(), { sendResetEmail: async () => undefined, sendVerificationEmail: async () => undefined });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  beforeEach(() => {
    stubAgendamentos = baseAgendamentos();
    stubPacientes = [];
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
    // Paciente novo cadastrado para o alvo e consulta vinculada a ele.
    expect(stubPacientes).toHaveLength(1);
    expect(stubPacientes[0]).toMatchObject({
      nutricionistaId: OUTRO_NUTRI_ID,
      nome: "Novo Paciente",
      status: "ativo",
      arquivadoEm: null,
    });
    expect(body.agendamento.pacienteId).toBe(stubPacientes[0]?.id);
    expect(stubAuditoria).toHaveLength(2);
    expect(stubAuditoria[0]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "PACIENTE_CRIADO",
      entidade: "paciente",
    });
    expect(stubAuditoria[1]).toMatchObject({
      nutricionistaId: ADMIN_ID,
      acao: "CONSULTA_CRIADA",
      entidade: "consulta",
    });
    expect(String(stubAuditoria[1]?.detalhes)).toContain("em nome de Nutricionista Alvo");
  });

  // Regressão (2026-12-20): paciente criado pelo botão "Novo
  // atendimento" não aparecia na aba Pacientes e a consulta não levava
  // à ficha — nenhum paciente era cadastrado, só o agendamento órfão.
  it("POST /appointments sem pacienteId cadastra o paciente, vincula a consulta e ele aparece na listagem", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/appointments",
      headers: { ...authHeaders(), "content-type": "application/json" },
      payload: {
        paciente: "Paciente Novo Atendimento",
        data: "2026-12-11",
        dataNascimento: "1990-05-20",
        sexo: "F",
        horario: "14:00",
        duracao: 60,
        atendimento: "particular",
        tipoConsulta: "primeira_consulta",
        local: "consultorio",
        contato: "novo-atendimento@example.com",
      },
    });

    expect(response.statusCode).toBe(201);
    const agendamento = response.json().agendamento;
    expect(agendamento.pacienteId).toBeTruthy();

    const listagem = await app.inject({
      method: "GET",
      url: "/patients",
      headers: authHeaders(),
    });
    expect(listagem.statusCode).toBe(200);
    const pacientes = listagem.json().pacientes.items as Array<{
      id: string;
      nome: string;
      dataNascimento: string;
      sexo: string;
      contato: string;
      status: string;
    }>;
    const cadastrado = pacientes.find(
      (paciente) => paciente.id === agendamento.pacienteId,
    );
    expect(cadastrado).toMatchObject({
      nome: "Paciente Novo Atendimento",
      dataNascimento: "20/05/1990",
      sexo: "F",
      contato: "novo-atendimento@example.com",
      status: "ativo",
    });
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

describe("GET /appointments/paciente/:pacienteId/proximos", () => {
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
    stubAgendamentos = baseAgendamentos();
    stubPacientes = [];
    stubAuditoria = [];
  });

  it("devolve a próxima consulta futura válida do paciente", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/appointments/paciente/${PACIENTE_ID}/proximos`,
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as { proximo: { id: string; status: string } | null };
    // Das consultas do paciente, só a confirmada é futura válida
    // (a cancelada e a concluída ficam fora).
    expect(body.proximo?.id).toBe(AGENDAMENTO_CONFIRMADO_ID);
    expect(body.proximo?.status).toBe("confirmada");
  });

  it("devolve proximo null quando o paciente não tem consulta futura", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/appointments/paciente/${PACIENTE_SEM_CONSULTAS_ID}/proximos`,
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ proximo: null });
  });

  it("responde 404 para paciente de outro nutricionista", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/appointments/paciente/${PACIENTE_INEXISTENTE_ID}/proximos`,
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().codigo).toBe("NAO_ENCONTRADO");
  });

  it("responde 404 para pacienteId inválido (não-UUID)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/appointments/paciente/nao-uuid/proximos",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().codigo).toBe("NAO_ENCONTRADO");
  });

  it("responde 401 sem sessão", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/appointments/paciente/${PACIENTE_ID}/proximos`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().codigo).toBe("NAO_AUTENTICADO");
  });
});

describe("rotas desconhecidas", () => {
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

  it("responde 404 no envelope { codigo, mensagem } em vez do corpo padrão do Fastify", async () => {
    // Regressão do item 4: sem setNotFoundHandler, uma rota inexistente
    // (ex.: API desatualizada sem o DELETE) devolvia
    // { statusCode, error, message } e o front mostrava o genérico
    // "Não foi possível carregar os dados." sem explicar nada.
    const response = await app.inject({
      method: "GET",
      url: "/rota-que-nao-existe",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      codigo: "NAO_ENCONTRADO",
      mensagem: "Rota não encontrada.",
    });
  });
});
