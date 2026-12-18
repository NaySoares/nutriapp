import { describe, expect, it } from "vitest";
import {
  avaliarAcessoAssinatura,
  cobrancaAsaasConfigurada,
  mensagemSomenteLeitura,
  type AssinaturaAcessoRow,
} from "./acessoAssinatura.js";

const AGORA = new Date("2026-12-18T12:00:00.000Z");
const DIA = 24 * 60 * 60 * 1000;
const emDias = (dias: number) => new Date(AGORA.getTime() + dias * DIA);

function row(
  parcial: Partial<NonNullable<AssinaturaAcessoRow>> = {},
): AssinaturaAcessoRow {
  return {
    status: "ativa",
    currentPeriodEnd: emDias(10),
    trialFimEm: null,
    cancelAtPeriodEnd: false,
    ...parcial,
  };
}

function avaliar(
  assinatura: AssinaturaAcessoRow,
  extra: Partial<Parameters<typeof avaliarAcessoAssinatura>[0]> = {},
) {
  return avaliarAcessoAssinatura({
    assinatura,
    cobrancaConfigurada: true,
    agora: AGORA,
    ...extra,
  });
}

describe("avaliarAcessoAssinatura — estados liberados", () => {
  it("ativa, teste vigente e VIP usam normalmente", () => {
    expect(avaliar(row()).estado).toBe("liberado");
    expect(
      avaliar(row({ status: "teste", currentPeriodEnd: null, trialFimEm: emDias(3) }))
        .somenteLeitura,
    ).toBe(false);
    expect(
      avaliar(row({ status: "vip", currentPeriodEnd: null })).somenteLeitura,
    ).toBe(false);
  });

  it("cancelou com período pago vigente usa até o fim (ativa ou já cancelada)", () => {
    for (const status of ["ativa", "cancelada"] as const) {
      const acesso = avaliar(row({ status, cancelAtPeriodEnd: true }));
      expect(acesso.somenteLeitura).toBe(false);
      expect(acesso.estado).toBe("cancelamento_agendado");
      expect(acesso.acessoAteEm).toEqual(emDias(10));
    }
  });

  it("inadimplente que cancelou a renovação não é mais atraso", () => {
    // Período pago já vencido: somente leitura como cancelada, sem
    // tolerância de atraso (a cobrança aberta foi encerrada junto).
    expect(
      avaliar(
        row({
          status: "inadimplente",
          cancelAtPeriodEnd: true,
          currentPeriodEnd: emDias(-3),
          cobrancaVencidaEm: emDias(-3),
        }),
      ),
    ).toMatchObject({ somenteLeitura: true, motivo: "cancelada" });
    // Período ainda vigente: usa até o fim, como a ativa.
    const acesso = avaliar(
      row({
        status: "inadimplente",
        cancelAtPeriodEnd: true,
        currentPeriodEnd: emDias(10),
      }),
    );
    expect(acesso.estado).toBe("cancelamento_agendado");
    expect(acesso.acessoAteEm).toEqual(emDias(10));
  });

  it("renovação cancelada sem data de fim de período é somente leitura", () => {
    expect(
      avaliar(
        row({ status: "ativa", cancelAtPeriodEnd: true, currentPeriodEnd: null }),
      ),
    ).toMatchObject({ somenteLeitura: true, motivo: "cancelada" });
  });

  it("administrador nunca bloqueia por assinatura", () => {
    expect(avaliar(null, { papel: "ADMINISTRADOR" }).somenteLeitura).toBe(false);
    expect(
      avaliar(row({ status: "cancelada" }), { papel: "ADMINISTRADOR" })
        .somenteLeitura,
    ).toBe(false);
  });
});

describe("avaliarAcessoAssinatura — somente leitura", () => {
  it("sem plano, teste vencido e cancelada são somente leitura", () => {
    expect(avaliar(null)).toMatchObject({
      somenteLeitura: true,
      motivo: "sem_plano",
    });
    expect(
      avaliar(row({ status: "teste", currentPeriodEnd: null, trialFimEm: emDias(-1) })),
    ).toMatchObject({ somenteLeitura: true, motivo: "teste_expirado" });
    expect(avaliar(row({ status: "cancelada" }))).toMatchObject({
      somenteLeitura: true,
      motivo: "cancelada",
    });
  });

  it("cancelamento do admin/VIP é imediato mesmo com período futuro", () => {
    // Sem cancelamento agendado: não espera o fim do período.
    const acesso = avaliar(
      row({ status: "cancelada", cancelAtPeriodEnd: false, currentPeriodEnd: emDias(20) }),
    );
    expect(acesso.somenteLeitura).toBe(true);
    expect(acesso.motivo).toBe("cancelada");
  });

  it("renovação cancelada com período já vencido é somente leitura", () => {
    expect(
      avaliar(row({ status: "ativa", cancelAtPeriodEnd: true, currentPeriodEnd: emDias(-1) })),
    ).toMatchObject({ somenteLeitura: true, motivo: "cancelada" });
  });
});

describe("avaliarAcessoAssinatura — atraso com tolerância de 7 dias", () => {
  it("inadimplente dentro da tolerância usa normalmente e sabe o prazo", () => {
    const acesso = avaliar(
      row({
        status: "inadimplente",
        currentPeriodEnd: emDias(-3),
        cobrancaVencidaEm: emDias(-3),
      }),
    );
    expect(acesso.somenteLeitura).toBe(false);
    expect(acesso.estado).toBe("tolerancia");
    expect(acesso.toleranciaAteEm).toEqual(emDias(4));
    expect(acesso.diasRestantesTolerancia).toBe(4);
  });

  it("inadimplente além da tolerância é somente leitura", () => {
    const acesso = avaliar(
      row({
        status: "inadimplente",
        currentPeriodEnd: emDias(-8),
        cobrancaVencidaEm: emDias(-8),
      }),
    );
    expect(acesso).toMatchObject({ somenteLeitura: true, motivo: "atraso" });
    expect(acesso.toleranciaAteEm).toEqual(emDias(-1));
  });

  it("a cobrança vencida mais antiga manda, não o fim do período", () => {
    const acesso = avaliar(
      row({
        status: "inadimplente",
        currentPeriodEnd: emDias(20),
        cobrancaVencidaEm: emDias(-10),
      }),
    );
    expect(acesso.somenteLeitura).toBe(true);
    expect(acesso.motivo).toBe("atraso");
  });

  it("sem cobrança registrada, usa o fim do período vencido", () => {
    const acesso = avaliar(
      row({ status: "inadimplente", currentPeriodEnd: emDias(-2) }),
    );
    expect(acesso.estado).toBe("tolerancia");
    expect(acesso.diasRestantesTolerancia).toBe(5);
  });

  it("ativa com período vencido (webhook atrasado) também tem tolerância", () => {
    expect(avaliar(row({ currentPeriodEnd: emDias(-1) })).estado).toBe(
      "tolerancia",
    );
    expect(avaliar(row({ currentPeriodEnd: emDias(-30) }))).toMatchObject({
      somenteLeitura: true,
      motivo: "atraso",
    });
  });

  it("inadimplente sem nenhuma data não prova tolerância", () => {
    expect(
      avaliar(row({ status: "inadimplente", currentPeriodEnd: null })),
    ).toMatchObject({ somenteLeitura: true, motivo: "atraso" });
  });
});

describe("avaliarAcessoAssinatura — cobrança não configurada e restaurada", () => {
  it("sem Asaas configurado, conta comum não bloqueia em nenhum estado", () => {
    for (const assinatura of [
      null,
      row({ status: "cancelada" }),
      row({ status: "teste", currentPeriodEnd: null, trialFimEm: emDias(-1) }),
      row({ status: "inadimplente", currentPeriodEnd: emDias(-30) }),
    ]) {
      expect(
        avaliar(assinatura, { cobrancaConfigurada: false }).somenteLeitura,
      ).toBe(false);
    }
  });

  it("restaurada sem assinatura vigente continua somente leitura sem Asaas", () => {
    expect(
      avaliar(null, { cobrancaConfigurada: false, restauradaEm: emDias(-1) }),
    ).toMatchObject({
      somenteLeitura: true,
      motivo: "restaurada_sem_assinatura",
    });
    // Restaurada com período pago vigente usa normalmente.
    expect(
      avaliar(row({ cancelAtPeriodEnd: true }), {
        cobrancaConfigurada: false,
        restauradaEm: emDias(-1),
      }).somenteLeitura,
    ).toBe(false);
  });

  it("restaurada com Asaas segue a mesma regra geral", () => {
    expect(avaliar(null, { restauradaEm: emDias(-1) })).toMatchObject({
      somenteLeitura: true,
      motivo: "restaurada_sem_assinatura",
    });
    expect(
      avaliar(row({ status: "inadimplente", currentPeriodEnd: emDias(-2) }), {
        restauradaEm: emDias(-1),
      }).estado,
    ).toBe("tolerancia");
  });
});

describe("cobrancaAsaasConfigurada / mensagemSomenteLeitura", () => {
  it("configurada só com a chave presente", () => {
    expect(cobrancaAsaasConfigurada({ ASAAS_API_KEY: "chave" })).toBe(true);
    expect(cobrancaAsaasConfigurada({ ASAAS_API_KEY: "  " })).toBe(false);
    expect(cobrancaAsaasConfigurada({})).toBe(false);
  });

  it("mensagem em pt-BR aponta para Configurações > Plano", () => {
    for (const motivo of [
      "sem_plano",
      "teste_expirado",
      "cancelada",
      "atraso",
      "restaurada_sem_assinatura",
      null,
    ] as const) {
      expect(mensagemSomenteLeitura(motivo)).toContain("Configurações > Plano");
      expect(mensagemSomenteLeitura(motivo)).toContain("somente para conferência");
    }
  });
});
