import { describe, expect, it } from "vitest";
import {
  PLANOS_ASSINATURA,
  assinaturaSchema,
  checkoutInputSchema,
  mapStripeStatus,
  subscriptionResponseSchema,
} from "./index.js";

describe("subscription — catálogo de planos", () => {
  it("tem os planos Essencial e Profissional, com o Profissional incluindo o Essencial", () => {
    expect(PLANOS_ASSINATURA.map((plano) => plano.id)).toEqual([
      "essencial",
      "profissional",
    ]);
    const profissional = PLANOS_ASSINATURA.find(
      (plano) => plano.id === "profissional",
    );
    expect(profissional?.recursos).toContain("Tudo do plano Essencial");
    expect(profissional?.recursos).toContain("Financeiro do consultório");
    expect(profissional?.recursos).toContain("Relatórios");
  });

  it("cada plano aponta para a variável de ambiente do seu preço no Stripe", () => {
    expect(
      PLANOS_ASSINATURA.find((plano) => plano.id === "essencial")?.precoEnv,
    ).toBe("STRIPE_PRICE_ESSENCIAL");
    expect(
      PLANOS_ASSINATURA.find((plano) => plano.id === "profissional")
        ?.precoEnv,
    ).toBe("STRIPE_PRICE_PROFISSIONAL");
  });
});

describe("subscription — mapStripeStatus", () => {
  it.each([
    ["active", "ativa"],
    ["trialing", "teste"],
    ["past_due", "inadimplente"],
    ["incomplete", "inadimplente"],
    ["incomplete_expired", "inadimplente"],
    ["canceled", "cancelada"],
    ["unpaid", "cancelada"],
    ["paused", "cancelada"],
    ["desconhecido", "sem_plano"],
  ] as const)("mapeia %s para %s", (stripe, esperado) => {
    expect(mapStripeStatus(stripe)).toBe(esperado);
  });
});

describe("subscription — schemas", () => {
  it("valida a resposta de GET /me/subscription", () => {
    const parsed = subscriptionResponseSchema.safeParse({
      assinatura: {
        planoId: "profissional",
        planoNome: "Profissional",
        status: "ativa",
        renovacaoEm: "2026-02-09T10:00:00.000Z",
        cancelamentoAgendado: false,
        stripeConfigurado: true,
      },
      planos: PLANOS_ASSINATURA.map(({ id, nome, descricao, recursos }) => ({
        id,
        nome,
        descricao,
        recursos,
      })),
    });
    expect(parsed.success).toBe(true);
  });

  it("aceita assinatura sem plano", () => {
    const parsed = assinaturaSchema.safeParse({
      planoId: null,
      planoNome: null,
      status: "sem_plano",
      renovacaoEm: null,
      cancelamentoAgendado: false,
      stripeConfigurado: false,
    });
    expect(parsed.success).toBe(true);
  });

  it("rejeita plano desconhecido no checkout", () => {
    expect(
      checkoutInputSchema.safeParse({ planoId: "gratuito" }).success,
    ).toBe(false);
    expect(
      checkoutInputSchema.safeParse({ planoId: "essencial" }).success,
    ).toBe(true);
  });
});
