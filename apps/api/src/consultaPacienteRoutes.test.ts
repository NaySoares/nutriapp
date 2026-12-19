import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { TERMO_VERSAO_ATUAL } from "@salgaapp/shared";
import { buildApp } from "./app.js";
import { createPacienteAccessToken } from "./sessionSecret.js";

// Rotas de consultas do paciente (pacote 8) com stub do Prisma em
// memória, no padrão dos testes de rotas existentes. A nutricionista
// começa somente-leitura (assinatura cancelada com período vencido e
// cobrança configurada): o atendimento fica pausado — marcar nova e
// remarcar pausam (403 acolhedor, sem motivo financeiro), mas listar
// e cancelar a já marcada continuam (decisão de 2026-12-19). Depois
// a assinatura volta a ativa e o fluxo completo roda.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: { JsonNull: null },
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const NUTRI = "00000000-0000-4000-8000-0000000000a1";
const PACIENTE = "00000000-0000-4000-8000-0000000000a2";
const CONTA_PACIENTE = "00000000-0000-4000-8000-0000000000a4";
const SESSAO_PACIENTE = "00000000-0000-4000-8000-0000000000a5";
const CONSULTA_EXISTENTE = "00000000-0000-4000-8000-0000000000a6";

type Row = Record<string, unknown> & { id: string };

let nutricionistas: Row[];
let pacientes: Row[];
let contas: Row[];
let sessoesPaciente: Row[];
let agendamentos: Row[];
let notificacoes: Row[];
let auditoria: Row[];
let seq: number;

function dataFutura(dias: number): string {
  const data = new Date(Date.now() + dias * 86_400_000);
  return data.toISOString().slice(0, 10);
}

function matches(row: Row, where: Record<string, unknown> = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    const value = row[key];
    if (cond === null) return value === null || value === undefined;
    if (cond instanceof Date)
      return value instanceof Date && +value === +cond;
    if (typeof cond === "object") {
      const c = cond as Record<string, unknown>;
      if ("not" in c)
        return c.not === null
          ? value !== null && value !== undefined
          : value !== c.not;
      if ("in" in c) return (c.in as unknown[]).includes(value);
      if ("gt" in c) return value instanceof Date && value > (c.gt as Date);
      if ("gte" in c) return value instanceof Date && value >= (c.gte as Date);
      if ("lt" in c) return value instanceof Date && value < (c.lt as Date);
      if ("lte" in c) return value instanceof Date && value <= (c.lte as Date);
      return true;
    }
    return value === cond;
  });
}

/** Achata `connect` de relação em chave estrangeira, como o Prisma. */
function achatar(data: Record<string, unknown>): Record<string, unknown> {
  const resultado: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    const connect = (value as { connect?: { id: string } } | null)?.connect;
    if (connect) resultado[`${key}Id`] = connect.id;
    else resultado[key] = value;
  }
  return resultado;
}

function model(rows: () => Row[], decorate?: (row: Row) => Row) {
  const find = (where?: Record<string, unknown>) =>
    rows().find((row) => matches(row, where));
  const novo = (data: Record<string, unknown>): Row => {
    const row: Row = {
      id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      ...achatar(data),
    } as Row;
    rows().push(row);
    return row;
  };
  const saida = (row: Row) => (decorate ? decorate(row) : { ...row });
  return {
    findUnique: async ({ where }: { where: Record<string, unknown> }) => {
      const row = find(where);
      return row ? saida(row) : null;
    },
    findFirst: async ({ where }: { where?: Record<string, unknown> } = {}) => {
      const row = find(where);
      return row ? saida(row) : null;
    },
    findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
      rows()
        .filter((row) => matches(row, where))
        .map(saida),
    create: async ({ data }: { data: Record<string, unknown> }) =>
      saida(novo(data)),
    update: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      const row = find(where)!;
      Object.assign(row, achatar(data), { atualizadoEm: new Date() });
      return saida(row);
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      let count = 0;
      for (const row of rows()) {
        if (matches(row, where)) {
          Object.assign(row, achatar(data), { atualizadoEm: new Date() });
          count += 1;
        }
      }
      return { count };
    },
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: Record<string, unknown>;
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      const row = find(where);
      if (row) {
        Object.assign(row, achatar(update));
        return saida(row);
      }
      return saida(novo(create));
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      const antes = rows().length;
      const restantes = rows().filter((row) => !matches(row, where));
      rows().splice(0, rows().length, ...restantes);
      return { count: antes - restantes.length };
    },
    count: async ({ where }: { where?: Record<string, unknown> } = {}) =>
      rows().filter((row) => matches(row, where)).length,
  };
}

function contaComVinculo(conta: Row): Row {
  const paciente = pacientes.find((p) => p.id === conta.pacienteId)!;
  const nutricionista = nutricionistas.find(
    (n) => n.id === paciente.nutricionistaId,
  )!;
  return {
    ...conta,
    paciente: {
      id: paciente.id,
      nome: paciente.nome,
      email: paciente.email,
      contato: paciente.contato,
      arquivadoEm: paciente.arquivadoEm,
      nutricionistaId: paciente.nutricionistaId,
      nutricionista: {
        id: nutricionista.id,
        nome: nutricionista.nome,
        prefixoNome: nutricionista.prefixoNome,
        bloqueadoEm: nutricionista.bloqueadoEm,
        deletadoEm: nutricionista.deletadoEm,
        papel: nutricionista.papel,
        restauradaEm: nutricionista.restauradaEm,
        assinatura: nutricionista.assinatura,
      },
    },
  };
}

function prismaStub() {
  const stub: Record<string, unknown> = {
    nutricionista: model(() => nutricionistas),
    sessao: model(() => []),
    consentimento: model(() => []),
    paciente: model(() => pacientes),
    contaPaciente: model(() => contas, contaComVinculo),
    sessaoPaciente: model(() => sessoesPaciente, (row) => ({
      ...row,
      contaPaciente: contaComVinculo(
        contas.find((c) => c.id === row.contaPacienteId)!,
      ),
    })),
    consentimentoPaciente: model(() => [
      {
        id: "consentimento-paciente",
        contaPacienteId: CONTA_PACIENTE,
        versaoTermo: TERMO_VERSAO_ATUAL,
        aceitoEm: new Date(),
        ip: "127.0.0.1",
      },
    ]),
    configuracaoSistema: model(() => [
      { id: "sistema", senhaPadrao: null, atualizadoEm: new Date() },
    ]),
    configuracaoNutricionista: model(() => [
      {
        id: "config-a",
        nutricionistaId: NUTRI,
        formulaPadrao: "mifflin",
        fatoresAtividade: null,
        timezone: "America/Sao_Paulo",
        valorConsultaBase: null,
        valorRetornoBase: null,
        valorRetornoUsaBase: false,
        horaInicioExpediente: "08:00",
        horaFimExpediente: "18:00",
        diasAtendimento: [0, 1, 2, 3, 4, 5, 6],
        duracaoConsultaPadraoMin: 45,
        intervaloEntreConsultasMin: 10,
        formasPagamento: ["pix"],
        primeiroDiaSemana: "segunda",
        lembretes: null,
        intervaloRetornoPadraoDias: 30,
        avisoCancelamentoHoras: 24,
        antecedenciaMarcacaoPacienteHoras: 2,
        horizonteMarcacaoPacienteDias: 60,
      },
    ]),
    agendamento: model(() => agendamentos),
    notificacao: model(() => notificacoes, (row) => ({
      lida: false,
      link: null,
      agendamentoId: null,
      pacienteId: null,
      acoes: null,
      remetenteId: null,
      loteId: null,
      ...row,
    })),
    notificacaoDispensada: model(() => []),
    auditoriaAcesso: model(() => auditoria),
  };
  stub.$transaction = async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(stub);
  return stub as unknown as PrismaClient;
}

describe("rotas de consultas do paciente", () => {
  const previousSecret = process.env.SESSION_SECRET;
  const previousAsaas = process.env.ASAAS_API_KEY;
  let app: FastifyInstance;
  const headers = () => ({
    authorization: `Bearer ${createPacienteAccessToken(SESSAO_PACIENTE)}`,
  });

  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "segredo-de-teste-com-mais-de-32-caracteres!!";
    process.env.ASAAS_API_KEY = "chave-de-teste";
    seq = 100;
    nutricionistas = [
      {
        id: NUTRI,
        nome: "Ana Souza",
        prefixoNome: "dra",
        email: "ana@example.com",
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        deletadoEm: null,
        restauradaEm: null,
        // Somente-leitura: cancelada com período já vencido.
        assinatura: {
          status: "cancelada",
          currentPeriodEnd: new Date(Date.now() - 86_400_000),
          trialFimEm: null,
          cancelAtPeriodEnd: true,
          atualizadoEm: new Date(),
          cobrancas: [],
        },
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    pacientes = [
      {
        id: PACIENTE,
        nutricionistaId: NUTRI,
        nome: "Maria Silva",
        email: "maria@example.com",
        contato: "91999990000",
        arquivadoEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    contas = [
      {
        id: CONTA_PACIENTE,
        pacienteId: PACIENTE,
        email: "maria@example.com",
        senhaHash: "hash",
        deveTrocarSenhaEm: null,
        liberadoEm: new Date(),
        revogadoEm: null,
        ultimoLoginEm: new Date(),
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    sessoesPaciente = [
      {
        id: SESSAO_PACIENTE,
        contaPacienteId: CONTA_PACIENTE,
        refreshTokenHash: "hash-refresh",
        revogadaEm: null,
        expiraEm: new Date(Date.now() + 86_400_000),
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    agendamentos = [
      {
        id: CONSULTA_EXISTENTE,
        nutricionistaId: NUTRI,
        pacienteId: PACIENTE,
        pacienteNome: "Maria Silva",
        contato: "91999990000",
        data: new Date(`${dataFutura(7)}T00:00:00.000Z`),
        horario: "10:00",
        duracao: 45,
        atendimento: "particular",
        tipoConsulta: "consulta_de_retorno",
        local: "consultorio",
        observacao: null,
        status: "confirmada",
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    notificacoes = [];
    auditoria = [];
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
    if (previousAsaas === undefined) delete process.env.ASAAS_API_KEY;
    else process.env.ASAAS_API_KEY = previousAsaas;
  });

  it("pausado: lista e cancela a já marcada, mas não marca nova nem remarca", async () => {
    const lista = await app.inject({
      method: "GET",
      url: "/paciente/consultas",
      headers: headers(),
    });
    expect(lista.statusCode).toBe(200);
    expect(lista.json().proximas).toHaveLength(1);
    expect(lista.json().regras.avisoCancelamentoHoras).toBe(24);

    const marcar = await app.inject({
      method: "POST",
      url: "/paciente/consultas",
      headers: headers(),
      payload: {
        data: dataFutura(9),
        horario: "10:00",
        tipoConsulta: "consulta_de_retorno",
        local: "online",
      },
    });
    expect(marcar.statusCode).toBe(403);
    expect(marcar.json().codigo).toBe("ATENDIMENTO_PAUSADO");
    expect(marcar.json().mensagem).not.toMatch(/assinatura|pagamento|fatura/i);

    const remarcar = await app.inject({
      method: "POST",
      url: `/paciente/consultas/${CONSULTA_EXISTENTE}/remarcar`,
      headers: headers(),
      payload: { data: dataFutura(9), horario: "11:00" },
    });
    expect(remarcar.statusCode).toBe(403);
    expect(remarcar.json().codigo).toBe("ATENDIMENTO_PAUSADO");

    const cancelar = await app.inject({
      method: "POST",
      url: `/paciente/consultas/${CONSULTA_EXISTENTE}/cancelar`,
      headers: headers(),
      payload: {},
    });
    expect(cancelar.statusCode).toBe(200);
    expect(cancelar.json().consulta.status).toBe("cancelada");
    expect(
      notificacoes.some((item) =>
        String(item.titulo).includes("cancelou a consulta"),
      ),
    ).toBe(true);
  });

  it("ativo: horários livres, marcar, remarcar e cancelar", async () => {
    // Voltou a pagar: atendimento ativo de novo, sem perda.
    nutricionistas[0]!.assinatura = {
      status: "ativa",
      currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      trialFimEm: null,
      cancelAtPeriodEnd: false,
      atualizadoEm: new Date(),
      cobrancas: [],
    };

    const horarios = await app.inject({
      method: "GET",
      url: `/paciente/consultas/horarios?data=${dataFutura(9)}`,
      headers: headers(),
    });
    expect(horarios.statusCode).toBe(200);
    expect(horarios.json().horarios).toContain("10:00");

    const marcar = await app.inject({
      method: "POST",
      url: "/paciente/consultas",
      headers: headers(),
      payload: {
        data: dataFutura(9),
        horario: "10:00",
        tipoConsulta: "consulta_de_retorno",
        local: "online",
        observacao: "Quero rever o plano",
      },
    });
    expect(marcar.statusCode).toBe(201);
    expect(marcar.json().consulta.status).toBe("aguardando_confirmacao");
    const novaId = marcar.json().consulta.id as string;
    expect(
      notificacoes.some((item) =>
        String(item.titulo).includes("Nova consulta"),
      ),
    ).toBe(true);

    const conflito = await app.inject({
      method: "POST",
      url: "/paciente/consultas",
      headers: headers(),
      payload: {
        data: dataFutura(9),
        horario: "10:00",
        tipoConsulta: "acompanhamento",
        local: "consultorio",
      },
    });
    expect(conflito.statusCode).toBe(409);
    expect(conflito.json().codigo).toBe("CONFLITO_AGENDAMENTO");

    const remarcar = await app.inject({
      method: "POST",
      url: `/paciente/consultas/${novaId}/remarcar`,
      headers: headers(),
      payload: { data: dataFutura(10), horario: "11:00" },
    });
    expect(remarcar.statusCode).toBe(200);
    expect(remarcar.json().consulta).toMatchObject({
      data: dataFutura(10),
      horario: "11:00",
      status: "aguardando_confirmacao",
    });

    const cancelar = await app.inject({
      method: "POST",
      url: `/paciente/consultas/${novaId}/cancelar`,
      headers: headers(),
      payload: {},
    });
    expect(cancelar.statusCode).toBe(200);
    expect(cancelar.json().consulta.status).toBe("cancelada");
  });

  it("sem token é 401 e consulta inexistente é 404 amigável", async () => {
    const semToken = await app.inject({
      method: "GET",
      url: "/paciente/consultas",
    });
    expect(semToken.statusCode).toBe(401);

    const inexistente = await app.inject({
      method: "POST",
      url: "/paciente/consultas/00000000-0000-4000-8000-0000000000ff/cancelar",
      headers: headers(),
      payload: {},
    });
    expect(inexistente.statusCode).toBe(404);
    expect(inexistente.json().codigo).toBe("CONSULTA_NAO_ENCONTRADA");
  });
});
