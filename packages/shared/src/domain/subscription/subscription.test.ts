import { describe, expect, it } from "vitest";
import {
  PLANOS_ASSINATURA,
  assinaturaSchema,
  checkoutInputSchema,
  mapStripeStatus,
  subscriptionResponseSchema,
} from "./index.js";

describe("subscription — catálogo de planos", () => {
  it("tem um único plano, com acesso a tudo no sistema, por R$ 35/mês", () => {
    expect(PLANOS_ASSINATURA.map((plano) => plano.id)).toEqual(["unico"]);
    const unico = PLANOS_ASSINATURA[0]!;
    expect(unico.nome).toBe("Único");
    expect(unico.preco).toBe("R$ 35/mês");
    expect(unico.recursos).toContain("Pacientes e histórico");
    expect(unico.recursos).toContain("Medições e evolução");
    expect(unico.recursos).toContain("Planos alimentares");
    expect(unico.recursos).toContain("Agenda");
    expect(unico.recursos).toContain("Financeiro do consultório");
    expect(unico.recursos).toContain("Relatórios");
  });

  it("o plano único aponta para a variável de ambiente do seu preço no Stripe", () => {
    expect(PLANOS_ASSINATURA[0]?.precoEnv).toBe("STRIPE_PRICE_UNICO");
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
        planoId: "unico",
        planoNome: "Único",
        status: "ativa",
        renovacaoEm: "2026-02-09T10:00:00.000Z",
        cancelamentoAgendado: false,
        stripeConfigurado: true,
      },
      planos: PLANOS_ASSINATURA.map(
        ({ id, nome, descricao, recursos, preco }) => ({
          id,
          nome,
          descricao,
          recursos,
          preco,
        }),
      ),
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
    ).toBe(false);
    expect(
      checkoutInputSchema.safeParse({ planoId: "unico" }).success,
    ).toBe(true);
  });
});
