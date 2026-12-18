import { describe, expect, it } from "vitest";
import {
  adminFinanceiroQuerySchema,
  adminFinanceiroResponseSchema,
  adminRelatorioPlataformaQuerySchema,
  adminRelatorioPlataformaResponseSchema,
} from "./schemas.js";

const financeiroBase = {
  mes: "2026-12",
  receitaRecebida: 35,
  receitaRecebidaQuantidade: 1,
  aReceber: 0,
  aReceberQuantidade: 0,
  vencido: 35,
  vencidoQuantidade: 1,
  receitaMensalRecorrente: 35,
  assinaturasPagasAtivas: 1,
  evolucao: [{ mes: "2026-12", recebido: 35, quantidade: 1 }],
  porStatus: [{ status: "ativa", total: 1 }],
  testesAtivos: 1,
  testesExpirando: [
    {
      id: "00000000-0000-4000-8000-000000000202",
      nome: "Bruno",
      email: "bruno@example.com",
      trialFimEm: "2026-12-15T00:00:00.000Z",
      diasRestantes: 3,
    },
  ],
  vips: [
    {
      id: "00000000-0000-4000-8000-000000000203",
      nome: "Carla",
      email: "carla@example.com",
      concedidoEm: "2026-12-10T10:00:00.000Z",
    },
  ],
  inadimplentes: [
    {
      id: "00000000-0000-4000-8000-000000000204",
      nome: "Diego",
      email: "diego@example.com",
      valorVencido: 35,
      vencimentoMaisAntigo: "2026-11-05",
    },
  ],
  porNutricionista: [
    {
      id: "00000000-0000-4000-8000-000000000201",
      nome: "Ana Souza",
      email: "ana@example.com",
      statusPagamento: "ativa",
      recebidoNoMes: 35,
      aReceber: 0,
      vencido: 0,
      proximaCobranca: {
        vencimento: "2027-01-05",
        valor: 35,
        formaPagamento: "cartao",
      },
    },
  ],
  cobrancasRecentes: [
    {
      id: "00000000-0000-4000-8000-000000000401",
      nutricionistaId: "00000000-0000-4000-8000-000000000201",
      nutricionistaNome: "Ana Souza",
      nutricionistaEmail: "ana@example.com",
      valor: 35,
      vencimento: "2026-12-05",
      formaPagamento: "pix",
      status: "paga",
      pagoEm: "2026-12-05T10:00:00.000Z",
    },
  ],
  cobrancasFiltradasTotal: 1,
  totalCobrancasRegistradas: 1,
};

describe("admin financeiro — schemas", () => {
  it("aceita a query com mês e sem mês", () => {
    expect(
      adminFinanceiroQuerySchema.safeParse({ mes: "2026-12" }).success
    ).toBe(true);
    expect(adminFinanceiroQuerySchema.safeParse({}).success).toBe(true);
    expect(adminFinanceiroQuerySchema.safeParse({ mes: "12/2026" }).success).toBe(
      false
    );
  });

  it("aceita os filtros da lista de cobranças e recusa situação inválida", () => {
    expect(
      adminFinanceiroQuerySchema.safeParse({
        mes: "2026-12",
        cobrancaStatus: "vencida",
        busca: "ana",
      }).success
    ).toBe(true);
    expect(
      adminFinanceiroQuerySchema.safeParse({ cobrancaStatus: "atrasada" })
        .success
    ).toBe(false);
    expect(adminFinanceiroQuerySchema.safeParse({ busca: "   " }).success).toBe(
      false
    );
  });

  it("aceita inadimplente sem cobrança vencida registrada", () => {
    const financeiro = {
      ...financeiroBase,
      inadimplentes: [
        { ...financeiroBase.inadimplentes[0], vencimentoMaisAntigo: null },
      ],
    };
    expect(
      adminFinanceiroResponseSchema.safeParse({ financeiro }).success
    ).toBe(true);
  });

  it("aceita uma resposta completa", () => {
    expect(
      adminFinanceiroResponseSchema.safeParse({ financeiro: financeiroBase })
        .success
    ).toBe(true);
  });

  it("recusa resposta sem os totais", () => {
    const { receitaRecebida, ...semReceita } = financeiroBase;
    void receitaRecebida;
    expect(
      adminFinanceiroResponseSchema.safeParse({ financeiro: semReceita })
        .success
    ).toBe(false);
  });
});

describe("admin relatórios — schemas", () => {
  it("aceita o período e recusa fim antes do início", () => {
    expect(
      adminRelatorioPlataformaQuerySchema.safeParse({
        inicio: "2026-12-01",
        fim: "2026-12-31",
      }).success
    ).toBe(true);
    expect(adminRelatorioPlataformaQuerySchema.safeParse({}).success).toBe(
      true
    );
    expect(
      adminRelatorioPlataformaQuerySchema.safeParse({
        inicio: "2026-12-31",
        fim: "2026-12-01",
      }).success
    ).toBe(false);
  });

  it("aceita uma resposta completa", () => {
    expect(
      adminRelatorioPlataformaResponseSchema.safeParse({
        relatorio: {
          inicio: "2026-12-01",
          fim: "2026-12-31",
          nutricionistas: { total: 6, ativos: 3, novosNoPeriodo: 2 },
          pacientes: { total: 10, ativos: 8, novosNoPeriodo: 3 },
          atendimentos: {
            concluidos: 5,
            faltas: 1,
            cancelamentos: 0,
            agendados: 7,
          },
          medicoes: { total: 4, pacientesComMedicao: 3 },
          planos: { total: 6, criadosNoPeriodo: 2, modelos: 1 },
          assinaturas: { receitaRecebida: 35, aReceber: 0, vencido: 35 },
          porNutricionista: [
            {
              id: "00000000-0000-4000-8000-000000000201",
              nome: "Ana Souza",
              email: "ana@example.com",
              statusPagamento: "ativa",
              pacientesAtivos: 5,
              consultasConcluidas: 3,
              faltas: 1,
              planos: 2,
              medicoes: 2,
              receitaRecebida: 35,
            },
          ],
        },
      }).success
    ).toBe(true);
  });
});
