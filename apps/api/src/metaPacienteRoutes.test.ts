import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { TERMO_VERSAO_ATUAL, hojeNoFuso } from "@salgaapp/shared";
import { buildApp } from "./app.js";
import { createCsrfToken } from "./middleware/csrf.js";
import {
  createAccessToken,
  createPacienteAccessToken,
} from "./sessionSecret.js";

// Rotas das metas (pacote 6) com stub do Prisma em memória, no padrão
// dos testes de rotas existentes. A nutricionista está somente-leitura
// (assinatura cancelada com período vencido e cobrança configurada):
// o atendimento do paciente fica pausado, mas as metas continuam —
// são do paciente, como o diário (decisão de 2026-12-19).
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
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
let metas: Row[];
let registros: Row[];
let registrosDiario: Row[];
let auditoria: Row[];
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
    configuracaoNutricionista: model(() => [
      {
        id: "config-a",
        nutricionistaId: NUTRI_A,
        timezone: "America/Belem",
        primeiroDiaSemana: "segunda",
      },
    ]),
    metaPaciente: model(() => metas),
    registroMetaPaciente: model(() => registros),
    registroDiario: model(() => registrosDiario),
    plano: model(() => [
      {
        id: "plano-1",
        pacienteId: PACIENTE_A,
        modelo: false,
        nome: "Plano de dezembro",
        metaKcal: 2000,
        distribuicaoMacros: { carboidratoPct: 50, proteinaPct: 30, gorduraPct: 20 },
        criadoEm: new Date(),
      },
    ]),
    agendamento: model(() => []),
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

describe("rotas de metas do paciente", () => {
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
    metas = [];
    registros = [];
    registrosDiario = [];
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

  it("ficha: outra nutricionista recebe 404; a dona monta o conjunto com sugestão do plano", async () => {
    const cruzado = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/metas`,
      headers: authHeaders(SESSAO_B),
    });
    expect(cruzado.statusCode).toBe(404);

    const ficha = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/metas`,
      headers: authHeaders(SESSAO_A),
    });
    expect(ficha.statusCode).toBe(200);
    expect(ficha.json().catalogo).toHaveLength(12);
    expect(
      ficha.json().catalogo.find((m: { codigo: string }) => m.codigo === "proteina_minima")
        .sugestao.alvoValor,
    ).toBe(150);
  });

  it("aplicativo: atendimento pausado não bloqueia ver e anotar metas", async () => {
    // Conjunto montado direto no banco (a ficha da nutricionista
    // somente-leitura não salva conjunto novo — mutação da ficha).
    metas.push(
      {
        id: "00000000-0000-4000-8000-0000000000a6",
        pacienteId: PACIENTE_A,
        codigo: "agua",
        alvoValor: 2000,
        alvoMin: null,
        alvoMax: null,
        observacao: null,
        ordem: 0,
        arquivadaEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
      {
        id: "00000000-0000-4000-8000-0000000000a7",
        pacienteId: PACIENTE_A,
        codigo: "sem_refrigerante",
        alvoValor: null,
        alvoMin: null,
        alvoMax: null,
        observacao: null,
        ordem: 1,
        arquivadaEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    );
    const headers = {
      authorization: `Bearer ${createPacienteAccessToken(SESSAO_PACIENTE)}`,
    };

    const perfil = await app.inject({
      method: "GET",
      url: "/paciente/me",
      headers,
    });
    expect(perfil.statusCode).toBe(200);
    expect(perfil.json().atendimento.estado).toBe("pausado");

    const lista = await app.inject({
      method: "GET",
      url: "/paciente/metas",
      headers,
    });
    expect(lista.statusCode).toBe(200);
    expect(lista.json().metas).toHaveLength(2);
    expect(lista.json().resumo).toEqual({ total: 2, alcancadas: 0 });

    const anotar = await app.inject({
      method: "PUT",
      url: "/paciente/metas/00000000-0000-4000-8000-0000000000a6/registro",
      headers,
      payload: { valor: 2000 },
    });
    expect(anotar.statusCode).toBe(200);
    expect(anotar.json().metas[0].progresso.estado).toBe("alcancada");
    expect(anotar.json().resumo.alcancadas).toBe(1);

    const desfazer = await app.inject({
      method: "DELETE",
      url: "/paciente/metas/00000000-0000-4000-8000-0000000000a6/registro",
      headers,
    });
    expect(desfazer.statusCode).toBe(200);
    expect(desfazer.json().metas[0].progresso.estado).toBe(
      "ainda_nao_anotado",
    );
  });

  it("aplicativo: calorias e proteína somam o diário e recusam anotação manual", async () => {
    metas.push(
      {
        id: "00000000-0000-4000-8000-0000000000a8",
        pacienteId: PACIENTE_A,
        codigo: "calorias_faixa",
        alvoValor: null,
        alvoMin: 1800,
        alvoMax: 2200,
        observacao: null,
        ordem: 2,
        arquivadaEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
      {
        id: "00000000-0000-4000-8000-0000000000a9",
        pacienteId: PACIENTE_A,
        codigo: "proteina_minima",
        alvoValor: 80,
        alvoMin: null,
        alvoMax: null,
        observacao: null,
        ordem: 3,
        arquivadaEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    );
    const hoje = hojeNoFuso("America/Belem", new Date());
    registrosDiario.push({
      id: "registro-diario-1",
      pacienteId: PACIENTE_A,
      data: new Date(`${hoje}T00:00:00.000Z`),
      itens: [
        { energiaKcal: 1200, proteinaG: 60 },
        { energiaKcal: 750, proteinaG: 25 },
        // Anotação livre sem dados: não entra na soma.
        { energiaKcal: null, proteinaG: null },
      ],
    });
    const headers = {
      authorization: `Bearer ${createPacienteAccessToken(SESSAO_PACIENTE)}`,
    };
    const lista = await app.inject({
      method: "GET",
      url: "/paciente/metas",
      headers,
    });
    expect(lista.statusCode).toBe(200);
    const calorias = lista
      .json()
      .metas.find((m: { codigo: string }) => m.codigo === "calorias_faixa");
    expect(calorias).toMatchObject({
      fonte: "diario",
      pedeValor: false,
      progresso: {
        estado: "alcancada",
        valorAtual: 1950,
        diario: { registros: 1, itensSemDados: 1 },
      },
    });
    const proteina = lista
      .json()
      .metas.find((m: { codigo: string }) => m.codigo === "proteina_minima");
    expect(proteina.progresso).toMatchObject({
      estado: "alcancada",
      valorAtual: 85,
    });

    const manual = await app.inject({
      method: "PUT",
      url: "/paciente/metas/00000000-0000-4000-8000-0000000000a8/registro",
      headers,
      payload: { valor: 2000 },
    });
    expect(manual.statusCode).toBe(400);
    expect(manual.json().mensagem).toMatch(/diário/);
  });

  it("aplicativo: sem token é 401 e meta inexistente é 404", async () => {
    const semToken = await app.inject({ method: "GET", url: "/paciente/metas" });
    expect(semToken.statusCode).toBe(401);

    const inexistente = await app.inject({
      method: "PUT",
      url: "/paciente/metas/00000000-0000-4000-8000-0000000000ff/registro",
      headers: {
        authorization: `Bearer ${createPacienteAccessToken(SESSAO_PACIENTE)}`,
      },
      payload: { valor: 1 },
    });
    expect(inexistente.statusCode).toBe(404);
    expect(inexistente.json().codigo).toBe("META_NAO_ENCONTRADA");
  });
});
