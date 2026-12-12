import { describe, expect, it } from "vitest";
import {
  PLANOS_ASSINATURA,
  assinaturaSchema,
  checkoutInputSchema,
  mapAsaasStatus,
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

  it("o plano único cobra R$ 35/mês no Asaas", () => {
    expect(PLANOS_ASSINATURA[0]?.valorMensal).toBe(35);
  });
});

describe("subscription — mapAsaasStatus", () => {
  it.each([
    ["ACTIVE", "ativa"],
    ["OVERDUE", "inadimplente"],
    ["INACTIVE", "cancelada"],
    ["EXPIRED", "cancelada"],
    ["desconhecido", "sem_plano"],
  ] as const)("mapeia %s para %s", (asaas, esperado) => {
    expect(mapAsaasStatus(asaas)).toBe(esperado);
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
        asaasConfigurado: true,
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
      asaasConfigurado: false,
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
