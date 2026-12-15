import { describe, expect, it } from "vitest";
import {
  assinaturaVigente,
  estadoAssinaturaAoDeletar,
  estadoAssinaturaAoReiniciar,
  estadoAssinaturaAoRestaurar,
  somenteLeituraRestaurada,
  type AssinaturaEstadoRow,
} from "./contaEstadoAssinatura.js";

const AGORA = new Date("2026-12-15T12:00:00.000Z");
const FUTURO = new Date("2027-01-15T12:00:00.000Z");
const PASSADO = new Date("2026-11-15T12:00:00.000Z");

function row(
  overrides: Partial<AssinaturaEstadoRow> = {},
): AssinaturaEstadoRow {
  return {
    status: "ativa",
    currentPeriodEnd: FUTURO,
    trialFimEm: null,
    cancelAtPeriodEnd: false,
    ...overrides,
  };
}

describe("assinaturaVigente / somenteLeituraRestaurada", () => {
  it("período pago vigente e VIP e teste vigente são vigentes", () => {
    expect(assinaturaVigente(row(), AGORA)).toBe(true);
    expect(
      assinaturaVigente(row({ status: "vip", currentPeriodEnd: null }), AGORA),
    ).toBe(true);
    expect(
      assinaturaVigente(
        row({ status: "teste", currentPeriodEnd: null, trialFimEm: FUTURO }),
        AGORA,
      ),
    ).toBe(true);
  });

  it("expirada, cancelada, inadimplente e sem assinatura não são vigentes", () => {
    expect(assinaturaVigente(row({ currentPeriodEnd: PASSADO }), AGORA)).toBe(
      false,
    );
    expect(assinaturaVigente(row({ status: "cancelada" }), AGORA)).toBe(false);
    expect(assinaturaVigente(row({ status: "inadimplente" }), AGORA)).toBe(
      false,
    );
    expect(assinaturaVigente(null, AGORA)).toBe(false);
  });

  it("somente-leitura só para conta restaurada sem assinatura vigente", () => {
    // Restaurada expirada: somente-leitura.
    expect(
      somenteLeituraRestaurada(AGORA, row({ currentPeriodEnd: PASSADO }), AGORA),
    ).toBe(true);
    // Restaurada vigente: acesso normal.
    expect(somenteLeituraRestaurada(AGORA, row(), AGORA)).toBe(false);
    // Conta comum expirada (nunca restaurada): sem imposição geral.
    expect(
      somenteLeituraRestaurada(null, row({ currentPeriodEnd: PASSADO }), AGORA),
    ).toBe(false);
  });
});

describe("estadoAssinaturaAoDeletar", () => {
  it("ativa/inadimplente cancela renovação sem reembolso", () => {
    const estado = estadoAssinaturaAoDeletar(row());
    expect(estado?.cancelAtPeriodEnd).toBe(true);
    expect(estado?.status).toBeUndefined();
  });

  it("VIP encerra; teste e cancelada não mudam", () => {
    expect(estadoAssinaturaAoDeletar(row({ status: "vip" }))?.status).toBe(
      "cancelada",
    );
    expect(estadoAssinaturaAoDeletar(row({ status: "teste" }))).toBeNull();
    expect(estadoAssinaturaAoDeletar(row({ status: "cancelada" }))).toBeNull();
    expect(estadoAssinaturaAoDeletar(null)).toBeNull();
  });
});

describe("estadoAssinaturaAoRestaurar", () => {
  it("período pago vigente volta ativa só até o fim, sem renovação", () => {
    const estado = estadoAssinaturaAoRestaurar(
      row({ status: "cancelada", cancelAtPeriodEnd: true }),
      AGORA,
    );
    expect(estado?.status).toBe("ativa");
    expect(estado?.cancelAtPeriodEnd).toBe(true);
  });

  it("cancelada pelo admin não volta a ativa", () => {
    const estado = estadoAssinaturaAoRestaurar(
      row({ status: "cancelada", cancelAtPeriodEnd: false }),
      AGORA,
    );
    expect(estado).toBeNull();
  });

  it("expirada/sem plano não ganha novo teste", () => {
    const estado = estadoAssinaturaAoRestaurar(
      row({ currentPeriodEnd: PASSADO }),
      AGORA,
    );
    expect(estado?.status).toBe("cancelada");
    expect(estadoAssinaturaAoRestaurar(null, AGORA)).toBeNull();
  });

  it("teste vigente continua o mesmo teste; VIP não volta", () => {
    expect(
      estadoAssinaturaAoRestaurar(
        row({ status: "teste", currentPeriodEnd: null, trialFimEm: FUTURO }),
        AGORA,
      ),
    ).toBeNull();
    expect(
      estadoAssinaturaAoRestaurar(row({ status: "vip" }), AGORA)?.status,
    ).toBe("cancelada");
  });
});

describe("estadoAssinaturaAoReiniciar", () => {
  it("cancela e limpa período/teste, sem novo teste", () => {
    const estado = estadoAssinaturaAoReiniciar(row());
    expect(estado?.status).toBe("cancelada");
    expect(estado?.currentPeriodEnd).toBeNull();
    expect(estado?.trialFimEm).toBeNull();
    expect(estadoAssinaturaAoReiniciar(null)).toBeNull();
  });
});
