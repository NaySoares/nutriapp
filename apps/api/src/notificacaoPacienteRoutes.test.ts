import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import {
  PREFERENCIAS_NOTIFICACAO_PADRAO,
  TERMO_VERSAO_ATUAL,
} from "@salgaapp/shared";
import { buildApp } from "./app.js";
import { createPacienteAccessToken } from "./sessionSecret.js";

// Rotas de notificações do paciente (pacote 10) com stub do Prisma em
// memória, no padrão dos testes de rotas existentes. A nutricionista
// está somente-leitura (atendimento pausado): preferências e aparelho
// continuam, porque os avisos são do paciente.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const NUTRI_A = "00000000-0000-4000-8000-0000000000a1";
const PACIENTE_A = "00000000-0000-4000-8000-0000000000a2";
const CONTA_PACIENTE = "00000000-0000-4000-8000-0000000000a4";
const SESSAO_PACIENTE = "00000000-0000-4000-8000-0000000000a5";

type Row = Record<string, unknown> & { id: string };

let nutricionistas: Row[];
let pacientes: Row[];
let contas: Row[];
let sessoesPaciente: Row[];
let preferencias: Row[];
let dispositivos: Row[];
let seq: number;

function matches(row: Row, where: Record<string, unknown> = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === "metaId_data") {
      const c = cond as { metaId: string; data: Date };
      return (
        row.metaId === c.metaId &&
        row.data instanceof Date &&
        +row.data === +c.data
      );
    }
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
      if ("in" in c) {
        const lista = c.in as unknown[];
        return lista.some((item) =>
          item instanceof Date && value instanceof Date
            ? +item === +value
            : item === value,
        );
      }
      if ("gt" in c) return value instanceof Date && value > (c.gt as Date);
      if ("gte" in c) return value instanceof Date && value >= (c.gte as Date);
      if ("lt" in c) return value instanceof Date && value < (c.lt as Date);
      if ("lte" in c) return value instanceof Date && value <= (c.lte as Date);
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
      arquivadaEm: null,
      ...data,
    } as Row;
    rows().push(row);
    return row;
  };
  return {
    findUnique: async ({ where }: { where: Record<string, unknown> }) => {
      const row = find(where);
      return row ? (decorate ? decorate(row) : { ...row }) : null;
    },
    findFirst: async ({ where }: { where?: Record<string, unknown> } = {}) => {
      const row = find(where);
      return row ? (decorate ? decorate(row) : { ...row }) : null;
    },
    findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
      rows()
        .filter((row) => matches(row, where))
        .map((row) => (decorate ? decorate(row) : { ...row })),
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = novo(data);
      return decorate ? decorate(row) : { ...row };
    },
    update: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      const row = find(where)!;
      Object.assign(row, data, { atualizadoEm: new Date() });
      return decorate ? decorate(row) : { ...row };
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
        Object.assign(row, update, { atualizadoEm: new Date() });
        return { ...row };
      }
      return { ...novo(create) };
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
        nutricionistaId: NUTRI_A,
        timezone: "America/Sao_Paulo",
        primeiroDiaSemana: "segunda",
      },
    ]),
    preferenciaNotificacaoPaciente: model(() => preferencias),
    dispositivoPaciente: model(() => dispositivos),
    envioNotificacaoPaciente: model(() => []),
    agendamento: model(() => []),
    metaPaciente: model(() => []),
    registroDiario: model(() => []),
  };
  stub.$transaction = async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(stub);
  return stub as unknown as PrismaClient;
}

describe("rotas de notificações do paciente", () => {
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
        id: NUTRI_A,
        nome: "Ana Souza",
        prefixoNome: "dra",
        email: "ana@example.com",
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        deletadoEm: null,
        restauradaEm: null,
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
    preferencias = [];
    dispositivos = [];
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

  it("sem token é 401", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: "/paciente/notificacoes",
    });
    expect(resposta.statusCode).toBe(401);
  });

  it("atendimento pausado não bloqueia: padrão, salvar, registrar e remover aparelho", async () => {
    const inicial = await app.inject({
      method: "GET",
      url: "/paciente/notificacoes",
      headers: headers(),
    });
    expect(inicial.statusCode).toBe(200);
    expect(inicial.json().preferencias).toEqual(
      PREFERENCIAS_NOTIFICACAO_PADRAO,
    );
    expect(inicial.json().dispositivos).toEqual({
      total: 0,
      plataformas: [],
    });

    const salvar = await app.inject({
      method: "PUT",
      url: "/paciente/notificacoes/preferencias",
      headers: headers(),
      payload: { ...PREFERENCIAS_NOTIFICACAO_PADRAO, mensagens: false },
    });
    expect(salvar.statusCode).toBe(200);
    expect(salvar.json().preferencias.mensagens).toBe(false);
    expect(preferencias).toHaveLength(1);

    const registrar = await app.inject({
      method: "POST",
      url: "/paciente/notificacoes/dispositivo",
      headers: headers(),
      payload: {
        token: "ExponentPushToken[abc123]",
        plataforma: "android",
      },
    });
    expect(registrar.statusCode).toBe(200);
    expect(registrar.json().dispositivos).toEqual({
      total: 1,
      plataformas: ["android"],
    });
    expect(registrar.body).not.toContain("ExponentPushToken");

    const remover = await app.inject({
      method: "DELETE",
      url: "/paciente/notificacoes/dispositivo",
      headers: headers(),
      payload: { token: "ExponentPushToken[abc123]" },
    });
    expect(remover.statusCode).toBe(200);
    expect(remover.json().dispositivos.total).toBe(0);
  });

  it("entrada inválida é 400 com motivo: token que não é do Expo e lembrete no silêncio", async () => {
    const tokenRuim = await app.inject({
      method: "POST",
      url: "/paciente/notificacoes/dispositivo",
      headers: headers(),
      payload: { token: "qualquer", plataforma: "android" },
    });
    expect(tokenRuim.statusCode).toBe(400);

    const noSilencio = await app.inject({
      method: "PUT",
      url: "/paciente/notificacoes/preferencias",
      headers: headers(),
      payload: { ...PREFERENCIAS_NOTIFICACAO_PADRAO, horarioMetas: "23:30" },
    });
    expect(noSilencio.statusCode).toBe(400);
    expect(noSilencio.json().mensagem).toContain("silêncio");
  });
});
