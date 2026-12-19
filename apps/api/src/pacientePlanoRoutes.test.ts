import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { TERMO_VERSAO_ATUAL } from "@salgaapp/shared";
import { buildApp } from "./app.js";
import { createPacienteAccessToken } from "./sessionSecret.js";

// Mesmo padrão dos testes de rotas existentes: buildApp com stub do
// Prisma em memória (sem banco real), só os modelos que início/plano
// do paciente tocam. Cobre autorização: só os próprios dados, sessão
// limitada/encerrada barrada pelo guard e atendimento pausado SEM
// bloquear plano/resumo/lista (decisão de 2026-12-19).
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const NUTRI = "00000000-0000-4000-8000-0000000000a1";
const PACIENTE = "00000000-0000-4000-8000-0000000000a2";
const OUTRO_PACIENTE = "00000000-0000-4000-8000-0000000000b2";
const CONTA = "00000000-0000-4000-8000-0000000000a3";
const SESSAO = "00000000-0000-4000-8000-0000000000a4";
const PLANO_ATUAL = "00000000-0000-4000-8000-0000000000c1";
const PLANO_ANTIGO = "00000000-0000-4000-8000-0000000000c2";
const PLANO_OUTRO = "00000000-0000-4000-8000-0000000000c3";
const PLANO_MODELO = "00000000-0000-4000-8000-0000000000c4";
const AVEIA = "00000000-0000-4000-8000-0000000000e1";

type Row = Record<string, unknown> & { id: string };

const decimal = (valor: number) => ({ toNumber: () => valor });

// Estado mutável dos cenários (pausado/pendência/encerrado).
let nutricionista: Row;
let conta: Row;
let marcacoes: Row[];

function matches(row: Row, where: Record<string, unknown> = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === "OR") {
      return (cond as Array<Record<string, unknown>>).some((parte) =>
        matches(row, parte),
      );
    }
    const value = row[key];
    if (cond === null) return value === null || value === undefined;
    if (cond instanceof Date) return value instanceof Date && +value === +cond;
    if (typeof cond === "object") {
      const c = cond as Record<string, unknown>;
      if ("in" in c) return (c.in as unknown[]).includes(value);
      if ("gt" in c) {
        return value instanceof Date && value > (c.gt as Date);
      }
      if ("gte" in c) {
        return typeof value === "string" && value >= (c.gte as string);
      }
      return true;
    }
    return value === cond;
  });
}

function ordenar(rows: Row[], orderBy: unknown): Row[] {
  if (!Array.isArray(orderBy)) return rows;
  const criterios = orderBy as Array<Record<string, string>>;
  return [...rows].sort((a, b) => {
    for (const criterio of criterios) {
      const [campo, direcao] = Object.entries(criterio)[0]!;
      const va = a[campo];
      const vb = b[campo];
      const cmp =
        va instanceof Date && vb instanceof Date
          ? +va - +vb
          : String(va).localeCompare(String(vb));
      if (cmp !== 0) return direcao === "desc" ? -cmp : cmp;
    }
    return 0;
  });
}

function model(rows: () => Row[], decorate?: (row: Row) => Row) {
  const find = (where?: Record<string, unknown>) =>
    rows().find((row) => matches(row, where));
  return {
    findUnique: async ({ where }: { where: Record<string, unknown> }) => {
      const row = find(where);
      return row ? (decorate ? decorate(row) : { ...row }) : null;
    },
    findFirst: async ({
      where,
      orderBy,
    }: {
      where?: Record<string, unknown>;
      orderBy?: unknown;
    } = {}) => {
      const row = ordenar(
        rows().filter((r) => matches(r, where)),
        orderBy,
      )[0];
      return row ? (decorate ? decorate(row) : { ...row }) : null;
    },
    findMany: async ({
      where,
      orderBy,
    }: {
      where?: Record<string, unknown>;
      orderBy?: unknown;
    } = {}) =>
      ordenar(
        rows().filter((row) => matches(row, where)),
        orderBy,
      ).map((row) => (decorate ? decorate(row) : { ...row })),
    upsert: async ({
      where,
      create,
    }: {
      where: Record<string, Record<string, unknown>>;
      create: Record<string, unknown>;
    }) => {
      const chaveUnica = Object.values(where)[0]!;
      const existente = find(chaveUnica);
      if (existente) return { ...existente };
      const row = {
        id: `marcacao-${marcacoes.length + 1}`,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
        ...create,
      } as Row;
      rows().push(row);
      return { ...row };
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      const antes = rows().length;
      const restantes = rows().filter((row) => !matches(row, where));
      rows().splice(0, rows().length, ...restantes);
      return { count: antes - restantes.length };
    },
  };
}

function contaComVinculo(): Row {
  return {
    ...conta,
    paciente: {
      id: PACIENTE,
      nome: "Maria Silva",
      email: "maria@example.com",
      arquivadoEm: null,
      nutricionistaId: NUTRI,
      nutricionista: {
        id: NUTRI,
        nome: "Ana Souza",
        prefixoNome: "dra",
        bloqueadoEm: null,
        deletadoEm: nutricionista.deletadoEm,
        papel: "NUTRICIONISTA",
        restauradaEm: null,
        assinatura: nutricionista.assinatura,
      },
    },
  };
}

function refeicaoPlano(horario: string | null) {
  return [
    {
      id: "00000000-0000-4000-8000-0000000000d1",
      nome: "Café da manhã",
      descricao: null,
      tipo: "composta",
      categoria: "cafe_da_manha",
      horario,
      ordem: 0,
      itens: [
        {
          alimentoId: AVEIA,
          alimentoNome: "Aveia em flocos",
          gramas: decimal(30),
          medidaDescricao: "colher de sopa cheia",
          quantidadeMedida: decimal(2),
          substitutos: [
            {
              alimentoId: null,
              alimentoNome: "Granola",
              gramas: 25,
              medidaDescricao: null,
              quantidadeMedida: null,
            },
          ],
          refeicaoEspecial: null,
        },
      ],
    },
  ];
}

function prismaStub() {
  const planos: Row[] = [
    {
      id: PLANO_ANTIGO,
      pacienteId: PACIENTE,
      modelo: false,
      nome: "Plano antigo",
      descricao: null,
      objetivo: null,
      atualizadoEm: new Date("2026-11-01T12:00:00.000Z"),
      refeicaoPlanos: refeicaoPlano("07:00"),
    },
    {
      id: PLANO_ATUAL,
      pacienteId: PACIENTE,
      modelo: false,
      nome: "Plano atual",
      descricao: "Beber água ao longo do dia.",
      objetivo: "Reeducação alimentar",
      atualizadoEm: new Date("2026-12-18T12:00:00.000Z"),
      refeicaoPlanos: refeicaoPlano("23:59"),
    },
    {
      id: PLANO_OUTRO,
      pacienteId: OUTRO_PACIENTE,
      modelo: false,
      nome: "Plano de outra pessoa",
      descricao: null,
      objetivo: null,
      atualizadoEm: new Date("2026-12-19T12:00:00.000Z"),
      refeicaoPlanos: refeicaoPlano("07:00"),
    },
    {
      id: PLANO_MODELO,
      pacienteId: null,
      modelo: true,
      nome: "Modelo compartilhado",
      descricao: null,
      objetivo: null,
      atualizadoEm: new Date("2026-12-19T13:00:00.000Z"),
      refeicaoPlanos: refeicaoPlano("07:00"),
    },
  ];
  const stub: Record<string, unknown> = {
    plano: model(() => planos),
    agendamento: model(() => [
      {
        id: "consulta-1",
        pacienteId: PACIENTE,
        // Amanhã em qualquer fuso razoável a partir da data do teste.
        data: new Date(Date.now() + 86_400_000),
        horario: "10:00",
        status: "confirmada",
        tipoConsulta: "consulta_de_retorno",
        atendimento: "presencial",
        local: "consultorio",
      },
      {
        id: "consulta-outro",
        pacienteId: OUTRO_PACIENTE,
        data: new Date(Date.now() + 3_600_000),
        horario: "09:00",
        status: "confirmada",
        tipoConsulta: "consulta_de_retorno",
        atendimento: "presencial",
        local: "consultorio",
      },
    ]),
    marcacaoListaComprasPaciente: model(() => marcacoes),
    sessaoPaciente: model(
      () => [
        {
          id: SESSAO,
          contaPacienteId: CONTA,
          revogadaEm: null,
          expiraEm: new Date(Date.now() + 86_400_000),
          criadoEm: new Date(),
        },
      ],
      (row) => ({ ...row, contaPaciente: contaComVinculo() }),
    ),
    consentimentoPaciente: model(() => [
      {
        id: "consentimento-1",
        contaPacienteId: CONTA,
        versaoTermo: TERMO_VERSAO_ATUAL,
        aceitoEm: new Date(),
        ip: "127.0.0.1",
      },
    ]),
    configuracaoNutricionista: model(() => [
      {
        id: "config-1",
        nutricionistaId: NUTRI,
        formulaPadrao: "mifflin",
        fatoresAtividade: {},
        timezone: "America/Sao_Paulo",
        valorConsultaBase: null,
        valorRetornoBase: null,
        valorRetornoUsaBase: false,
        horaInicioExpediente: "08:00",
        horaFimExpediente: "18:00",
        diasAtendimento: [1, 2, 3, 4, 5],
        duracaoConsultaPadraoMin: 60,
        intervaloEntreConsultasMin: 0,
        formasPagamento: [],
        primeiroDiaSemana: 1,
        lembretes: null,
        intervaloRetornoPadraoDias: 30,
        avisoCancelamentoHoras: 24,
        antecedenciaMarcacaoPacienteHoras: 2,
        horizonteMarcacaoPacienteDias: 60,
      },
    ]),
  };
  stub.$transaction = async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(stub);
  return stub as unknown as PrismaClient;
}

describe("rotas de início e plano do paciente", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;
  let headers: Record<string, string>;

  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "segredo-de-teste-com-mais-de-32-caracteres!!";
    nutricionista = { id: NUTRI, deletadoEm: null, assinatura: null };
    conta = {
      id: CONTA,
      pacienteId: PACIENTE,
      email: "maria@example.com",
      deveTrocarSenhaEm: null,
      revogadoEm: null,
    };
    marcacoes = [];
    app = await buildApp(prismaStub());
    headers = {
      authorization: `Bearer ${createPacienteAccessToken(SESSAO)}`,
    };
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("plano atual é o mais recente do próprio paciente, sem nutriente", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: "/paciente/plano",
      headers,
    });
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.json();
    expect(corpo.plano.id).toBe(PLANO_ATUAL);
    expect(corpo.anteriores.map((p: { id: string }) => p.id)).toEqual([
      PLANO_ANTIGO,
    ]);
    const item = corpo.plano.refeicoes[0].itens[0];
    expect(item.porcao).toEqual({
      gramas: 30,
      medidaDescricao: "colher de sopa cheia",
      quantidadeMedida: 2,
    });
    expect(item.substitutos[0].nome).toBe("Granola");
    expect(JSON.stringify(corpo)).not.toMatch(/kcal|proteina|metaKcal/i);
  });

  it("plano de outro paciente e plano modelo são 404 genérico", async () => {
    for (const id of [PLANO_OUTRO, PLANO_MODELO, "nao-uuid"]) {
      const resposta = await app.inject({
        method: "GET",
        url: `/paciente/planos/${id}`,
        headers,
      });
      expect(resposta.statusCode).toBe(404);
      expect(resposta.json().codigo).toBe("NAO_ENCONTRADO");
    }
    const anterior = await app.inject({
      method: "GET",
      url: `/paciente/planos/${PLANO_ANTIGO}`,
      headers,
    });
    expect(anterior.statusCode).toBe(200);
    expect(anterior.json().plano.nome).toBe("Plano antigo");
  });

  it("início traz refeições de hoje e a próxima consulta própria", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: "/paciente/inicio",
      headers,
    });
    expect(resposta.statusCode).toBe(200);
    const corpo = resposta.json();
    expect(corpo.planoAtual.id).toBe(PLANO_ATUAL);
    expect(corpo.refeicoesHoje).toHaveLength(1);
    expect(corpo.proximaConsulta.horario).toBe("10:00");
    expect(corpo.proximaConsulta.status).toBe("confirmada");
  });

  it("lista de compras marca, persiste e desmarca tudo", async () => {
    const lista = await app.inject({
      method: "GET",
      url: "/paciente/plano/lista-compras",
      headers,
    });
    expect(lista.statusCode).toBe(200);
    expect(lista.json().itens).toHaveLength(1);
    const chave = lista.json().itens[0].chave;
    expect(chave).toBe(`alimento:${AVEIA}`);

    const marcar = await app.inject({
      method: "POST",
      url: "/paciente/plano/lista-compras/marcacao",
      headers,
      payload: { chave, marcado: true },
    });
    expect(marcar.statusCode).toBe(200);
    expect(marcar.json().totalMarcados).toBe(1);

    const reler = await app.inject({
      method: "GET",
      url: "/paciente/plano/lista-compras",
      headers,
    });
    expect(reler.json().itens[0].marcado).toBe(true);

    const foraDaLista = await app.inject({
      method: "POST",
      url: "/paciente/plano/lista-compras/marcacao",
      headers,
      payload: { chave: "nome:chocolate", marcado: true },
    });
    expect(foraDaLista.statusCode).toBe(404);

    const limpar = await app.inject({
      method: "POST",
      url: "/paciente/plano/lista-compras/limpar",
      headers,
      payload: {},
    });
    expect(limpar.statusCode).toBe(200);
    const depois = await app.inject({
      method: "GET",
      url: "/paciente/plano/lista-compras",
      headers,
    });
    expect(depois.json().totalMarcados).toBe(0);
  });

  it("atendimento pausado NÃO bloqueia plano, início nem lista", async () => {
    // Somente-leitura dela (sem assinatura, com cobrança configurada a
    // regra pausaria consulta/mensagem) — aqui nada muda para o plano.
    nutricionista.assinatura = {
      status: "cancelada",
      currentPeriodEnd: new Date("2026-01-01T00:00:00.000Z"),
      trialFimEm: null,
      cancelAtPeriodEnd: false,
      atualizadoEm: new Date(),
      cobrancas: [],
    };
    for (const url of [
      "/paciente/inicio",
      "/paciente/plano",
      "/paciente/plano/lista-compras",
    ]) {
      const resposta = await app.inject({ method: "GET", url, headers });
      expect(resposta.statusCode).toBe(200);
    }
    nutricionista.assinatura = null;
  });

  it("pendência do primeiro acesso barra o plano (sessão limitada)", async () => {
    conta.deveTrocarSenhaEm = new Date();
    const resposta = await app.inject({
      method: "GET",
      url: "/paciente/plano",
      headers,
    });
    expect(resposta.statusCode).toBe(403);
    expect(resposta.json().codigo).toBe("TROCA_SENHA_PENDENTE");
    conta.deveTrocarSenhaEm = null;
  });

  it("atendimento encerrado barra o plano com o código próprio", async () => {
    nutricionista.deletadoEm = new Date();
    const resposta = await app.inject({
      method: "GET",
      url: "/paciente/plano",
      headers,
    });
    expect(resposta.statusCode).toBe(403);
    expect(resposta.json().codigo).toBe("ATENDIMENTO_ENCERRADO");
    nutricionista.deletadoEm = null;
  });

  it("sem token, 401", async () => {
    const resposta = await app.inject({ method: "GET", url: "/paciente/plano" });
    expect(resposta.statusCode).toBe(401);
  });
});
