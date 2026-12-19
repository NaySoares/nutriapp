import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { TERMO_VERSAO_ATUAL } from "@salgaapp/shared";
import { buildApp } from "./app.js";
import { createCsrfToken } from "./middleware/csrf.js";
import {
  createAccessToken,
  createPacienteAccessToken,
} from "./sessionSecret.js";

// Rotas das mensagens paciente–nutricionista (pacote 9) com stub do
// Prisma em memória, no padrão dos testes de rotas existentes. A
// nutricionista começa com assinatura ativa; no meio do teste ela
// fica somente-leitura (cancelada com período vencido e cobrança
// configurada) para provar a pausa: enviar mensagem nova do
// paciente pausa com aviso acolhedor, o histórico continua legível
// e responder na ficha é recusado como mutação somente-leitura.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: { JsonNull: null },
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const NUTRI_A = "00000000-0000-4000-8000-0000000000a1";
const NUTRI_B = "00000000-0000-4000-8000-0000000000b1";
const PACIENTE_A = "00000000-0000-4000-8000-0000000000a2";
const SESSAO_A = "00000000-0000-4000-8000-0000000000a3";
const SESSAO_B = "00000000-0000-4000-8000-0000000000b3";
const CONTA_PACIENTE = "00000000-0000-4000-8000-0000000000a4";
const SESSAO_PACIENTE = "00000000-0000-4000-8000-0000000000a5";

type Row = Record<string, unknown> & { id: string };

let nutricionistas: Row[];
let pacientes: Row[];
let contas: Row[];
let sessoesPaciente: Row[];
let mensagens: Row[];
let notificacoes: Row[];
let auditoria: Row[];
let seq: number;

function matches(row: Row, where: Record<string, unknown> = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    const value = row[key];
    if (cond === null) return value === null || value === undefined;
    if (cond instanceof Date)
      return value instanceof Date && +value === +cond;
    if (typeof cond === "object") {
      const c = cond as Record<string, unknown>;
      if ("gt" in c) return value instanceof Date && value > (c.gt as Date);
      if ("in" in c) return (c.in as unknown[]).includes(value);
      return true;
    }
    return value === cond;
  });
}

function model(rows: () => Row[], decorate?: (row: Row) => Row) {
  const find = (where?: Record<string, unknown>) =>
    rows().find((row) => matches(row, where));
  const novo = (data: Record<string, unknown>): Row => {
    const row: Row = {
      id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      lidaEm: null,
      lida: false,
      ...data,
    } as Row;
    rows().push(row);
    return row;
  };
  const sair = (row: Row) => (decorate ? decorate(row) : { ...row });
  return {
    findUnique: async ({ where }: { where: Record<string, unknown> }) => {
      const row = find(where);
      return row ? sair(row) : null;
    },
    findFirst: async ({ where }: { where?: Record<string, unknown> } = {}) => {
      const row = find(where);
      return row ? sair(row) : null;
    },
    findMany: async ({
      where,
      orderBy,
      take,
    }: {
      where?: Record<string, unknown>;
      orderBy?: { criadoEm?: "asc" | "desc" };
      take?: number;
    } = {}) => {
      const lista = rows().filter((row) => matches(row, where));
      if (orderBy?.criadoEm) {
        lista.sort((a, b) =>
          orderBy.criadoEm === "desc"
            ? +(b.criadoEm as Date) - +(a.criadoEm as Date)
            : +(a.criadoEm as Date) - +(b.criadoEm as Date),
        );
      }
      return (take ? lista.slice(0, take) : lista).map(sair);
    },
    create: async ({ data }: { data: Record<string, unknown> }) =>
      sair(novo(data)),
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
          Object.assign(row, data, { atualizadoEm: new Date() });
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
        Object.assign(row, update);
        return sair(row);
      }
      return sair(novo(create));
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

/** Notificação gravada com connect: achata os ids para a leitura. */
function notificacaoDecorada(row: Row): Row {
  const connect = (valor: unknown) =>
    (valor as { connect?: { id?: string } } | undefined)?.connect?.id ??
    null;
  return {
    ...row,
    nutricionistaId: row.nutricionistaId ?? connect(row.nutricionista),
    pacienteId: row.pacienteId ?? connect(row.paciente),
    agendamentoId: row.agendamentoId ?? connect(row.agendamento),
    acoes: row.acoes ?? null,
    remetenteId: row.remetenteId ?? null,
    loteId: row.loteId ?? null,
    link: row.link ?? null,
  };
}

function prismaStub() {
  const stub: Record<string, unknown> = {
    nutricionista: model(() => nutricionistas),
    sessao: model(() => [
      {
        id: SESSAO_A,
        nutricionistaId: NUTRI_A,
        revogadaEm: null,
        expiraEm: new Date(Date.now() + 86_400_000),
        criadoEm: new Date(),
      },
      {
        id: SESSAO_B,
        nutricionistaId: NUTRI_B,
        revogadaEm: null,
        expiraEm: new Date(Date.now() + 86_400_000),
        criadoEm: new Date(),
      },
    ]),
    consentimento: model(() => [
      {
        id: "consentimento-web-a",
        nutricionistaId: NUTRI_A,
        versaoTermo: TERMO_VERSAO_ATUAL,
        aceitoEm: new Date(),
        ip: "127.0.0.1",
      },
      {
        id: "consentimento-web-b",
        nutricionistaId: NUTRI_B,
        versaoTermo: TERMO_VERSAO_ATUAL,
        aceitoEm: new Date(),
        ip: "127.0.0.1",
      },
    ]),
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
    mensagemPaciente: model(() => mensagens),
    notificacao: model(() => notificacoes, notificacaoDecorada),
    auditoriaAcesso: model(() => auditoria),
  };
  stub.$transaction = async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(stub);
  return stub as unknown as PrismaClient;
}

function authHeaders(sessionId: string) {
  const csrf = createCsrfToken();
  return {
    cookie: `nutri_access=${createAccessToken(sessionId)}; nutri_csrf=${csrf}`,
    "x-csrf-token": csrf,
  };
}

function pacienteHeaders() {
  return {
    authorization: `Bearer ${createPacienteAccessToken(SESSAO_PACIENTE)}`,
  };
}

describe("rotas de mensagens paciente–nutricionista", () => {
  const previousSecret = process.env.SESSION_SECRET;
  const previousAsaas = process.env.ASAAS_API_KEY;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "segredo-de-teste-com-mais-de-32-caracteres!!";
    process.env.ASAAS_API_KEY = "chave-de-teste";
    seq = 100;
    nutricionistas = [
      {
        id: NUTRI_A,
        nome: "Ana Souza",
        prefixoNome: "dra",
        email: "ana@example.com",
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        deletadoEm: null,
        restauradaEm: null,
        assinatura: {
          status: "ativa",
          currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
          trialFimEm: null,
          cancelAtPeriodEnd: false,
          atualizadoEm: new Date(),
          cobrancas: [],
        },
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
      {
        id: NUTRI_B,
        nome: "Beatriz Lima",
        prefixoNome: null,
        email: "bia@example.com",
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        deletadoEm: null,
        restauradaEm: null,
        assinatura: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    pacientes = [
      {
        id: PACIENTE_A,
        nutricionistaId: NUTRI_A,
        nome: "Maria Silva",
        email: "maria@example.com",
        arquivadoEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    contas = [
      {
        id: CONTA_PACIENTE,
        pacienteId: PACIENTE_A,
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
    mensagens = [];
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

  it("paciente envia, sino avisa sem o texto e a ficha lê marcando lida", async () => {
    const envio = await app.inject({
      method: "POST",
      url: "/paciente/mensagens",
      headers: pacienteHeaders(),
      payload: { texto: "Posso trocar o jantar de sexta?" },
    });
    expect(envio.statusCode).toBe(200);
    expect(envio.json().mensagens).toHaveLength(1);
    expect(envio.json().mensagens[0].autor).toBe("paciente");

    expect(notificacoes).toHaveLength(1);
    expect(notificacoes[0]?.tipo).toBe("mensagem_paciente");
    expect(String(notificacoes[0]?.mensagem)).toContain("Maria Silva");
    expect(String(notificacoes[0]?.mensagem)).not.toContain("jantar");

    const cruzado = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/mensagens`,
      headers: authHeaders(SESSAO_B),
    });
    expect(cruzado.statusCode).toBe(404);

    const ficha = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/mensagens`,
      headers: authHeaders(SESSAO_A),
    });
    expect(ficha.statusCode).toBe(200);
    expect(ficha.json().naoLidas).toBe(1);
    expect(ficha.json().mensagens[0].lidaEm).not.toBeNull();
  });

  it("nutricionista responde na ficha e o paciente lê no aplicativo", async () => {
    const resposta = await app.inject({
      method: "POST",
      url: `/patients/${PACIENTE_A}/mensagens`,
      headers: authHeaders(SESSAO_A),
      payload: { texto: "Pode sim, Maria. Te passo as opções." },
    });
    expect(resposta.statusCode).toBe(200);
    expect(resposta.json().mensagens).toHaveLength(2);

    const caixa = await app.inject({
      method: "GET",
      url: "/paciente/mensagens",
      headers: pacienteHeaders(),
    });
    expect(caixa.statusCode).toBe(200);
    expect(caixa.json().naoLidas).toBe(1);
    expect(caixa.json().mensagens[1].autor).toBe("nutricionista");
    expect(caixa.json().mensagens[1].lidaEm).not.toBeNull();
  });

  it("texto vazio é recusado dos dois lados e sem token é 401", async () => {
    const vazioPaciente = await app.inject({
      method: "POST",
      url: "/paciente/mensagens",
      headers: pacienteHeaders(),
      payload: { texto: "   " },
    });
    expect(vazioPaciente.statusCode).toBe(400);

    const vazioFicha = await app.inject({
      method: "POST",
      url: `/patients/${PACIENTE_A}/mensagens`,
      headers: authHeaders(SESSAO_A),
      payload: { texto: "" },
    });
    expect(vazioFicha.statusCode).toBe(400);

    const semToken = await app.inject({
      method: "GET",
      url: "/paciente/mensagens",
    });
    expect(semToken.statusCode).toBe(401);
  });

  it("atendimento pausado: envio pausa com aviso, histórico continua", async () => {
    // Ela fica somente-leitura: cancelada com período já vencido.
    nutricionistas[0]!.assinatura = {
      status: "cancelada",
      currentPeriodEnd: new Date(Date.now() - 86_400_000),
      trialFimEm: null,
      cancelAtPeriodEnd: true,
      atualizadoEm: new Date(),
      cobrancas: [],
    };

    const perfil = await app.inject({
      method: "GET",
      url: "/paciente/me",
      headers: pacienteHeaders(),
    });
    expect(perfil.json().atendimento.estado).toBe("pausado");
    expect(perfil.json().atendimento.podeEnviarMensagem).toBe(false);

    const envio = await app.inject({
      method: "POST",
      url: "/paciente/mensagens",
      headers: pacienteHeaders(),
      payload: { texto: "Oi, tudo bem?" },
    });
    expect(envio.statusCode).toBe(403);
    expect(envio.json().codigo).toBe("ATENDIMENTO_PAUSADO");
    expect(envio.json().mensagem).toContain("pausado no aplicativo");
    expect(envio.json().mensagem).not.toMatch(/assinatura|pagamento|cobrança/i);

    const historico = await app.inject({
      method: "GET",
      url: "/paciente/mensagens",
      headers: pacienteHeaders(),
    });
    expect(historico.statusCode).toBe(200);
    expect(historico.json().mensagens).toHaveLength(2);

    // Na ficha, ler continua; responder é mutação somente-leitura.
    const ficha = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/mensagens`,
      headers: authHeaders(SESSAO_A),
    });
    expect(ficha.statusCode).toBe(200);
    const resposta = await app.inject({
      method: "POST",
      url: `/patients/${PACIENTE_A}/mensagens`,
      headers: authHeaders(SESSAO_A),
      payload: { texto: "Oi, Maria!" },
    });
    expect(resposta.statusCode).toBe(403);
    expect(resposta.json().codigo).toBe("CONTA_SOMENTE_LEITURA");
  });
});
