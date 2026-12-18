import { describe, expect, it } from "vitest";
import {
  DURACAO_TESTE_DIAS,
  PLANOS_ASSINATURA,
  assinaturaSchema,
  checkoutInputSchema,
  mapAsaasBillingType,
  mapAsaasPaymentStatus,
  mapAsaasStatus,
  metodoPagamentoInputSchema,
  statusAssinaturaEfetivo,
  subscriptionResponseSchema,
  tipoPlanoDeStatus,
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

  it("o plano único cobra R$ 35/mês", () => {
    expect(PLANOS_ASSINATURA[0]?.valorMensal).toBe(35);
  });

  it("o teste gratuito dura 15 dias", () => {
    expect(DURACAO_TESTE_DIAS).toBe(15);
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

describe("subscription — status efetivo e tipo de plano", () => {
  it("teste com fim no passado vira sem_plano", () => {
    expect(
      statusAssinaturaEfetivo(
        "teste",
        new Date("2026-01-01T00:00:00.000Z"),
        new Date("2026-01-20T00:00:00.000Z"),
      ),
    ).toBe("sem_plano");
  });

  it("teste dentro do prazo continua teste e VIP nunca expira", () => {
    expect(
      statusAssinaturaEfetivo(
        "teste",
        new Date("2026-01-20T00:00:00.000Z"),
        new Date("2026-01-10T00:00:00.000Z"),
      ),
    ).toBe("teste");
    expect(
      statusAssinaturaEfetivo(
        "vip",
        new Date("2020-01-01T00:00:00.000Z"),
        new Date("2026-01-10T00:00:00.000Z"),
      ),
    ).toBe("vip");
  });

  it("deriva o tipo do plano do status", () => {
    expect(tipoPlanoDeStatus("vip")).toBe("vip");
    expect(tipoPlanoDeStatus("teste")).toBe("teste");
    expect(tipoPlanoDeStatus("ativa")).toBe("assinatura");
    expect(tipoPlanoDeStatus("inadimplente")).toBe("assinatura");
    expect(tipoPlanoDeStatus("cancelada")).toBe("assinatura");
    expect(tipoPlanoDeStatus("sem_plano")).toBeNull();
  });
});

describe("subscription — mapeamento de cobranças", () => {
  it.each([
    ["RECEIVED", "paga"],
    ["CONFIRMED", "paga"],
    ["OVERDUE", "vencida"],
    ["PENDING", "pendente"],
    ["REFUNDED", "cancelada"],
    ["desconhecido", "pendente"],
  ] as const)("mapeia pagamento %s para %s", (asaas, esperado) => {
    expect(mapAsaasPaymentStatus(asaas)).toBe(esperado);
  });

  it("mapeia a forma de pagamento da cobrança", () => {
    expect(mapAsaasBillingType("PIX")).toBe("pix");
    expect(mapAsaasBillingType("CREDIT_CARD")).toBe("cartao");
    expect(mapAsaasBillingType("BOLETO")).toBe("boleto");
    expect(mapAsaasBillingType(null)).toBeNull();
  });

  it("aceita pix, cartao ou boleto na forma de pagamento", () => {
    expect(metodoPagamentoInputSchema.safeParse({ metodo: "pix" }).success).toBe(true);
    expect(metodoPagamentoInputSchema.safeParse({ metodo: "cartao" }).success).toBe(true);
    expect(metodoPagamentoInputSchema.safeParse({ metodo: "boleto" }).success).toBe(true);
    expect(metodoPagamentoInputSchema.safeParse({ metodo: "dinheiro" }).success).toBe(false);
    // Checkout aceita a forma escolhida e recusa forma inválida;
    // sem forma, vale o comportamento anterior (Pix na API).
    expect(
      checkoutInputSchema.safeParse({ planoId: "unico", metodo: "cartao" })
        .success,
    ).toBe(true);
    expect(
      checkoutInputSchema.safeParse({ planoId: "unico", metodo: "boleto" })
        .success,
    ).toBe(true);
    expect(checkoutInputSchema.safeParse({ planoId: "unico" }).success).toBe(
      true,
    );
    expect(
      checkoutInputSchema.safeParse({ planoId: "unico", metodo: "dinheiro" })
        .success,
    ).toBe(false);
  });
});

describe("subscription — schemas", () => {
  it("valida a resposta de GET /me/subscription", () => {
    const parsed = subscriptionResponseSchema.safeParse({
      assinatura: {
        planoId: "unico",
        planoNome: "Único",
        status: "ativa",
        tipoPlano: "assinatura",
        inicioEm: "2026-01-09T10:00:00.000Z",
        renovacaoEm: "2026-02-09T10:00:00.000Z",
        cancelamentoAgendado: false,
        cobrancaConfigurada: true,
        trialInicioEm: null,
        trialFimEm: null,
        testeExpirado: false,
        proximaFormaPagamento: "pix",
        proximaCobranca: { data: "2026-02-09T10:00:00.000Z", valor: 35 },
        cobrancas: [
          {
            id: "00000000-0000-4000-8000-000000000001",
            valor: 35,
            vencimento: "2026-01-09T00:00:00.000Z",
            formaPagamento: "pix",
            status: "paga",
            pagoEm: "2026-01-09T10:00:00.000Z",
          },
        ],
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
    });
    expect(parsed.success).toBe(true);
  });

  it("aceita assinatura VIP e teste expirado com a data do fim", () => {
    expect(
      assinaturaSchema.safeParse({
        planoId: "unico",
        planoNome: "Único",
        status: "vip",
        tipoPlano: "vip",
        inicioEm: "2026-01-09T10:00:00.000Z",
        renovacaoEm: null,
        cancelamentoAgendado: false,
        cobrancaConfigurada: true,
        trialInicioEm: null,
        trialFimEm: null,
        testeExpirado: false,
        proximaFormaPagamento: null,
        proximaCobranca: null,
        cobrancas: [],
      }).success,
    ).toBe(true);
    expect(
      assinaturaSchema.safeParse({
        planoId: "unico",
        planoNome: "Único",
        status: "sem_plano",
        tipoPlano: null,
        inicioEm: "2026-01-09T10:00:00.000Z",
        renovacaoEm: null,
        cancelamentoAgendado: false,
        cobrancaConfigurada: false,
        trialInicioEm: "2026-01-01T00:00:00.000Z",
        trialFimEm: "2026-01-16T00:00:00.000Z",
        testeExpirado: true,
        proximaFormaPagamento: null,
        proximaCobranca: null,
        cobrancas: [],
      }).success,
    ).toBe(true);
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
    // Confirmação de assinar durante o teste vigente (opcional no
    // schema; a API exige quando o teste ainda está válido).
    expect(
      checkoutInputSchema.safeParse({
        planoId: "unico",
        confirmarInicioImediato: true,
      }).success,
    ).toBe(true);
    expect(
      checkoutInputSchema.safeParse({
        planoId: "unico",
        confirmarInicioImediato: "sim",
      }).success,
    ).toBe(false);
  });
});
