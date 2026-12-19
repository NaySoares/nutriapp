import { describe, expect, it } from "vitest";
import type { AssinaturaAcessoRow } from "./acessoAssinatura.js";
import {
  avaliarAtendimentoPaciente,
  MENSAGEM_ATENDIMENTO_PAUSADO,
  pacientePode,
} from "./atendimentoPaciente.js";

const SUPORTE = "suporte@axioslab.com.br";
const AGORA = new Date("2026-12-19T12:00:00.000Z");
const DIA = 24 * 60 * 60 * 1000;

function assinatura(
  overrides: Partial<NonNullable<AssinaturaAcessoRow>> = {},
): AssinaturaAcessoRow {
  return {
    status: "ativa",
    currentPeriodEnd: new Date(AGORA.getTime() + 20 * DIA),
    trialFimEm: null,
    cancelAtPeriodEnd: false,
    cobrancaVencidaEm: null,
    atualizadoEm: AGORA,
    ...overrides,
  };
}

function avaliar(
  overrides: {
    deletadoEm?: Date | null;
    restauradaEm?: Date | null;
    assinatura?: AssinaturaAcessoRow;
    cobrancaConfigurada?: boolean;
  } = {},
) {
  return avaliarAtendimentoPaciente({
    nutricionista: {
      deletadoEm: overrides.deletadoEm ?? null,
      papel: "NUTRICIONISTA",
      restauradaEm: overrides.restauradaEm ?? null,
      assinatura:
        overrides.assinatura === undefined
          ? assinatura()
          : overrides.assinatura,
    },
    cobrancaConfigurada: overrides.cobrancaConfigurada ?? true,
    suporteEmail: SUPORTE,
    agora: AGORA,
  });
}

describe("atendimento do paciente conforme a assinatura da nutricionista", () => {
  it("assinatura vigente, teste vigente e VIP: ativo, tudo liberado", () => {
    for (const row of [
      assinatura(),
      assinatura({
        status: "teste",
        trialFimEm: new Date(AGORA.getTime() + 5 * DIA),
      }),
      assinatura({ status: "vip", currentPeriodEnd: null }),
      // Cancelou a renovação com período pago vigente: usa até o fim.
      assinatura({ cancelAtPeriodEnd: true }),
    ]) {
      expect(avaliar({ assinatura: row })).toEqual({
        estado: "ativo",
        podeUsarDiarioPlanoHistorico: true,
        podeMarcarConsulta: true,
        podeEnviarMensagem: true,
        suporteEmail: SUPORTE,
      });
    }
  });

  it("carência de 7 dias do atraso: para o paciente nada muda", () => {
    const vencimento = new Date(AGORA.getTime() - 3 * DIA);
    const atendimento = avaliar({
      assinatura: assinatura({
        status: "inadimplente",
        currentPeriodEnd: vencimento,
        cobrancaVencidaEm: vencimento,
      }),
    });
    expect(atendimento.estado).toBe("ativo");
    expect(pacientePode(atendimento, "marcarConsulta")).toBe(true);
    expect(pacientePode(atendimento, "enviarMensagem")).toBe(true);
  });

  it("atraso além da carência: pausado, diário/plano/histórico continuam", () => {
    const vencimento = new Date(AGORA.getTime() - 8 * DIA);
    const atendimento = avaliar({
      assinatura: assinatura({
        status: "inadimplente",
        currentPeriodEnd: vencimento,
        cobrancaVencidaEm: vencimento,
      }),
    });
    expect(atendimento).toEqual({
      estado: "pausado",
      podeUsarDiarioPlanoHistorico: true,
      podeMarcarConsulta: false,
      podeEnviarMensagem: false,
      suporteEmail: SUPORTE,
    });
  });

  it("somente-leitura dela por qualquer motivo pausa só consulta nova e mensagem nova", () => {
    for (const row of [
      null, // sem plano
      assinatura({
        status: "teste",
        trialFimEm: new Date(AGORA.getTime() - DIA),
      }),
      assinatura({ status: "cancelada", currentPeriodEnd: null }),
      assinatura({
        status: "cancelada",
        cancelAtPeriodEnd: true,
        currentPeriodEnd: new Date(AGORA.getTime() - DIA),
      }),
    ]) {
      const atendimento = avaliar({ assinatura: row });
      expect(atendimento.estado).toBe("pausado");
      expect(atendimento.podeUsarDiarioPlanoHistorico).toBe(true);
      expect(pacientePode(atendimento, "marcarConsulta")).toBe(false);
      expect(pacientePode(atendimento, "enviarMensagem")).toBe(false);
    }
  });

  it("voltou a pagar: reabre sem perda (derivado na leitura)", () => {
    const vencimento = new Date(AGORA.getTime() - 30 * DIA);
    expect(
      avaliar({
        assinatura: assinatura({
          status: "inadimplente",
          currentPeriodEnd: vencimento,
          cobrancaVencidaEm: vencimento,
        }),
      }).estado,
    ).toBe("pausado");
    expect(avaliar({ assinatura: assinatura() }).estado).toBe("ativo");
  });

  it("sem cobrança configurada ninguém pausa por assinatura, exceto restaurada sem assinatura vigente", () => {
    expect(
      avaliar({ assinatura: null, cobrancaConfigurada: false }).estado,
    ).toBe("ativo");
    expect(
      avaliar({
        assinatura: null,
        cobrancaConfigurada: false,
        restauradaEm: AGORA,
      }).estado,
    ).toBe("pausado");
  });

  it("conta da nutricionista deletada: encerrado, com resgate pelo suporte", () => {
    expect(avaliar({ deletadoEm: AGORA })).toEqual({
      estado: "encerrado",
      podeUsarDiarioPlanoHistorico: false,
      podeMarcarConsulta: false,
      podeEnviarMensagem: false,
      suporteEmail: SUPORTE,
    });
  });

  it("aviso da pausa é acolhedor e não expõe motivo financeiro", () => {
    expect(MENSAGEM_ATENDIMENTO_PAUSADO).toContain(
      "atendimento está pausado no aplicativo",
    );
    expect(MENSAGEM_ATENDIMENTO_PAUSADO).toContain(
      "consultas já marcadas estão mantidas",
    );
    expect(MENSAGEM_ATENDIMENTO_PAUSADO).not.toMatch(
      /assinatura|pagamento|atraso|inadimpl|somente.leitura/i,
    );
  });
});
