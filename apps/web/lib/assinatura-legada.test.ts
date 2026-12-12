import { describe, expect, it } from "vitest";
import { parsearRespostaAssinatura } from "./assinatura-legada";

const planos = [
  {
    id: "unico",
    nome: "Único",
    descricao: "Acesso a tudo no sistema.",
    recursos: ["Pacientes e histórico"],
    preco: "R$ 35/mês",
  },
];

const assinaturaNova = {
  planoId: null,
  planoNome: null,
  status: "sem_plano",
  tipoPlano: null,
  inicioEm: null,
  renovacaoEm: null,
  cancelamentoAgendado: false,
  cobrancaConfigurada: false,
  trialInicioEm: null,
  trialFimEm: null,
  testeExpirado: false,
  proximaFormaPagamento: null,
  proximaCobranca: null,
  cobrancas: [],
};

describe("parsearRespostaAssinatura", () => {
  it("aceita o contrato atual (#85) sem alterar nada", () => {
    expect(
      parsearRespostaAssinatura({ assinatura: assinaturaNova, planos }),
    ).toEqual({ assinatura: assinaturaNova, planos });
  });

  it("adapta a resposta antiga (pré-#85): sem plano, cobrança não configurada", () => {
    const legada = {
      assinatura: {
        planoId: null,
        planoNome: null,
        status: "sem_plano",
        renovacaoEm: null,
        cancelamentoAgendado: false,
        asaasConfigurado: false,
      },
      planos,
    };
    expect(parsearRespostaAssinatura(legada)).toEqual({
      assinatura: {
        ...assinaturaNova,
        cobrancaConfigurada: false,
      },
      planos,
    });
  });

  it("adapta a resposta antiga com assinatura ativa: tipo 'assinatura', cobrança configurada", () => {
    const legada = {
      assinatura: {
        planoId: "unico",
        planoNome: "Único",
        status: "ativa",
        renovacaoEm: "2026-02-09T10:00:00.000Z",
        cancelamentoAgendado: false,
        asaasConfigurado: true,
      },
      planos,
    };
    const parsed = parsearRespostaAssinatura(legada);
    expect(parsed?.assinatura.status).toBe("ativa");
    expect(parsed?.assinatura.tipoPlano).toBe("assinatura");
    expect(parsed?.assinatura.cobrancaConfigurada).toBe(true);
    expect(parsed?.assinatura.renovacaoEm).toBe("2026-02-09T10:00:00.000Z");
    expect(parsed?.assinatura.cobrancas).toEqual([]);
  });

  it("devolve null quando a resposta não casa com nenhum contrato", () => {
    expect(parsearRespostaAssinatura({ assinatura: null, planos })).toBeNull();
    expect(parsearRespostaAssinatura({})).toBeNull();
    expect(parsearRespostaAssinatura(null)).toBeNull();
  });
});
