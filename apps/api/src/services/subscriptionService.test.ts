import { describe, expect, it, vi } from "vitest";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  ChargeRepository,
  ChargeRow,
  ChargeUpsert,
} from "../repositories/chargeRepository.js";
import type {
  SubscriptionRepository,
  SubscriptionRow,
  SubscriptionUpsert,
} from "../repositories/subscriptionRepository.js";
import type { AsaasGateway } from "./asaasGateway.js";
import { createSubscriptionService } from "./subscriptionService.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";
const WEBHOOK_TOKEN = "asaas_webhook_token_123";

function sessionsMock(ownerId: string | null): SessionRepository {
  return {
    createSession: async () => ({ id: SESSION_ID, nutricionistaId: OWNER_ID }),
    findValidSession: async () => null,
    findSessionOwner: async () => ownerId,
    rotateSession: async () => 1,
    revokeSession: async () => 1,
    revokeSessions: async () => 1,
  };
}

function subscriptionRow(
  overrides: Partial<SubscriptionRow> = {},
): SubscriptionRow {
  return {
    id: "assinatura-1",
    nutricionistaId: OWNER_ID,
    asaasCustomerId: "cus_123",
    asaasSubscriptionId: "sub_123",
    planoId: "unico",
    status: "ativa",
    currentPeriodEnd: new Date("2026-02-09T00:00:00.000Z"),
    cancelAtPeriodEnd: false,
    cancelamentoMotivo: null,
    trialInicioEm: null,
    trialFimEm: null,
    proximaFormaPagamento: null,
    criadoEm: new Date("2026-01-09T10:00:00.000Z"),
    atualizadoEm: new Date("2026-01-09T10:00:00.000Z"),
    ...overrides,
  };
}

function chargeRow(overrides: Partial<ChargeRow> = {}): ChargeRow {
  return {
    id: "cobranca-1",
    assinaturaId: "assinatura-1",
    asaasPaymentId: "pay_123",
    valor: 35,
    vencimento: new Date("2026-01-09T00:00:00.000Z"),
    formaPagamento: "pix",
    status: "paga",
    pagoEm: new Date("2026-01-09T10:00:00.000Z"),
    ...overrides,
  };
}

function cobrancasMock(
  initial: ChargeRow[] = [],
): ChargeRepository & { upserts: { asaasPaymentId: string; data: ChargeUpsert }[] } {
  const upserts: { asaasPaymentId: string; data: ChargeUpsert }[] = [];
  return {
    upserts,
    upsertByGatewayPaymentId: async (
      assinaturaId: string,
      asaasPaymentId: string,
      data: ChargeUpsert,
    ) => {
      upserts.push({ asaasPaymentId, data });
      return chargeRow({ assinaturaId, asaasPaymentId, ...data });
    },
    findByGatewayPaymentId: async (asaasPaymentId: string) =>
      initial.find((row) => row.asaasPaymentId === asaasPaymentId) ?? null,
    listByAssinaturaId: async () => initial,
    findAll: async () => initial,
  };
}

function subscriptionsMock(
  initial: SubscriptionRow | null,
  overrides: Partial<SubscriptionRepository> = {},
): SubscriptionRepository & { upserts: SubscriptionUpsert[] } {
  let current = initial;
  const upserts: SubscriptionUpsert[] = [];
  return {
    upserts,
    findAll: async () => (current ? [current] : []),
    findByNutritionistId: async () => current,
    findByAsaasSubscriptionId: async (subscriptionId: string) =>
      current?.asaasSubscriptionId === subscriptionId ? current : null,
    upsertByNutritionistId: async (_id: string, data: SubscriptionUpsert) => {
      upserts.push(data);
      current = {
        ...(current ??
          subscriptionRow({
            asaasCustomerId: null,
            asaasSubscriptionId: null,
          })),
        ...data,
        asaasCustomerId:
          data.asaasCustomerId ?? current?.asaasCustomerId ?? null,
        asaasSubscriptionId:
          data.asaasSubscriptionId ?? current?.asaasSubscriptionId ?? null,
        currentPeriodEnd:
          data.currentPeriodEnd ?? current?.currentPeriodEnd ?? null,
        cancelAtPeriodEnd:
          data.cancelAtPeriodEnd ?? current?.cancelAtPeriodEnd ?? false,
      };
      return current;
    },
    cancelar: async (nutricionistaId: string, motivo: string) => {
      if (!current || current.nutricionistaId !== nutricionistaId) return null;
      current = {
        ...current,
        status: "cancelada",
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: motivo,
      };
      return current;
    },
    cancelarRenovacao: async (nutricionistaId: string, motivo: string) => {
      if (!current || current.nutricionistaId !== nutricionistaId) return null;
      current = {
        ...current,
        cancelAtPeriodEnd: true,
        cancelamentoMotivo: motivo,
        proximaFormaPagamento: null,
      };
      return current;
    },
    concederVip: async (nutricionistaId: string) => {
      current = {
        ...(current ?? subscriptionRow({ asaasCustomerId: null, asaasSubscriptionId: null })),
        nutricionistaId,
        planoId: "unico",
        status: "vip",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: null,
        trialFimEm: null,
        proximaFormaPagamento: null,
      };
      return current;
    },
    ...overrides,
  };
}

function gatewayMock(overrides: Partial<AsaasGateway> = {}): AsaasGateway {
  return {
    configured: true,
    planIdForValue: (value) => (value === 35 ? "unico" : null),
    createCheckoutSession: async () => ({
      url: "https://asaas.com/fatura/abc",
      subscription: {
        id: "sub_123",
        status: "ACTIVE",
        customerId: "cus_123",
        nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
        value: 35,
      },
    }),
    createPortalSession: async () => ({
      url: "https://asaas.com/fatura/atual",
    }),
    getSubscription: async (id: string) => ({
      id,
      status: "ACTIVE",
      customerId: "cus_123",
      nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
      value: 35,
    }),
    updateBillingType: async () => {},
    cancelSubscription: async () => {},
    verifyWebhookToken: (token) => token === WEBHOOK_TOKEN,
    ...overrides,
  };
}

function cadastroMock(overrides: Record<string, unknown> = {}) {
  return {
    cpf: "52998224725",
    anoNascimento: 1990,
    telefone: "91988881001",
    enderecoCep: "66000000",
    enderecoRua: "Av. Exemplo",
    enderecoNumero: "123",
    enderecoComplemento: null,
    enderecoBairro: "Centro",
    enderecoCidade: "Belém",
    enderecoUf: "PA",
    ...overrides,
  };
}

function nutritionistsMock(
  cadastro: ReturnType<typeof cadastroMock> | null = cadastroMock(),
): NutritionistRepository {
  return {
    findProfile: async () => ({
      id: OWNER_ID,
      email: "nutri@exemplo.com",
      nome: "Nutri Exemplo",
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA",
    }),
    findCadastro: async () => cadastro,
  } as unknown as NutritionistRepository;
}

describe("subscriptionService.getSubscription", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(null),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock(),
    });

    const result = await service.getSubscription(SESSION_ID);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve sem plano quando não há assinatura, com o catálogo", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock({ configured: false }),
    });

    const result = await service.getSubscription(SESSION_ID);

    expect(result).toEqual({
      success: true,
      data: {
        assinatura: {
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
        },
        planos: [
          {
            id: "unico",
            nome: "Único",
            descricao: expect.any(String),
            recursos: expect.any(Array),
            preco: "R$ 35/mês",
          },
        ],
      },
    });
  });

  it("devolve o plano ativo com renovação e cancelamento", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({ cancelAtPeriodEnd: true }),
      ),
      gateway: gatewayMock({
        getSubscription: async (id: string) => ({
          id,
          status: "ACTIVE",
          customerId: "cus_123",
          nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
          value: 35,
        }),
      }),
    });

    const result = await service.getSubscription(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assinatura).toEqual({
      planoId: "unico",
      planoNome: "Único",
      status: "ativa",
      tipoPlano: "assinatura",
      inicioEm: "2026-01-09T10:00:00.000Z",
      renovacaoEm: "2026-02-09T00:00:00.000Z",
      cancelamentoAgendado: true,
      cobrancaConfigurada: true,
      trialInicioEm: null,
      trialFimEm: null,
      testeExpirado: false,
      proximaFormaPagamento: null,
      // Renovação cancelada: não há próxima cobrança para anunciar.
      proximaCobranca: null,
      cobrancas: [],
    });
  });

  it("devolve o VIP sem próxima cobrança e sem deixar o gateway sobrescrevê-lo", async () => {
    const subscriptions = subscriptionsMock(
      subscriptionRow({ status: "vip", currentPeriodEnd: null }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        getSubscription: async (id: string) => ({
          id,
          status: "OVERDUE",
          customerId: "cus_123",
          nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
          value: 35,
        }),
      }),
    });

    const result = await service.getSubscription(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assinatura.status).toBe("vip");
    expect(result.data.assinatura.tipoPlano).toBe("vip");
    expect(result.data.assinatura.proximaCobranca).toBeNull();
    expect(subscriptions.upserts).toHaveLength(0);
  });

  it("devolve sem plano com o fim do teste quando o teste expirou", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({
          status: "teste",
          asaasSubscriptionId: null,
          currentPeriodEnd: null,
          trialInicioEm: new Date("2026-01-01T00:00:00.000Z"),
          trialFimEm: new Date("2026-01-16T00:00:00.000Z"),
        }),
      ),
      gateway: gatewayMock(),
    });

    const result = await service.getSubscription(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assinatura.status).toBe("sem_plano");
    expect(result.data.assinatura.testeExpirado).toBe(true);
    expect(result.data.assinatura.trialFimEm).toBe(
      "2026-01-16T00:00:00.000Z",
    );
  });

  it("devolve o histórico de cobranças com a assinatura", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(subscriptionRow()),
      gateway: gatewayMock(),
      cobrancas: cobrancasMock([chargeRow()]),
    });

    const result = await service.getSubscription(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assinatura.cobrancas).toEqual([
      {
        id: "cobranca-1",
        valor: 35,
        vencimento: "2026-01-09T00:00:00.000Z",
        formaPagamento: "pix",
        status: "paga",
        pagoEm: "2026-01-09T10:00:00.000Z",
      },
    ]);
  });

  it("sincroniza o status com o Asaas quando ele mudou", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        getSubscription: async (id: string) => ({
          id,
          status: "OVERDUE",
          customerId: "cus_123",
          nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
          value: 35,
        }),
      }),
    });

    const result = await service.getSubscription(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assinatura.status).toBe("inadimplente");
    expect(subscriptions.upserts).toHaveLength(1);
    expect(subscriptions.upserts[0]!.status).toBe("inadimplente");
  });

  it("mantém o dado gravado quando o Asaas não responde", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(subscriptionRow()),
      gateway: gatewayMock({
        getSubscription: async () => {
          throw new Error("Asaas fora do ar");
        },
      }),
    });

    const result = await service.getSubscription(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assinatura.status).toBe("ativa");
  });
});

describe("subscriptionService.createCheckout", () => {
  it("responde ASAAS_NAO_CONFIGURADO sem chave", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock({ configured: false }),
      nutritionists: nutritionistsMock(),
    });

    await expect(service.createCheckout(SESSION_ID, "unico")).resolves.toEqual(
      {
        success: false,
        reason: "ASAAS_NAO_CONFIGURADO",
      },
    );
  });

  it("reassina com o cliente existente quando a assinatura anterior está cancelada e grava a nova", async () => {
    const createCheckoutSession = vi.fn(async () => ({
      url: "https://asaas.com/fatura/abc",
      subscription: {
        id: "sub_123",
        status: "ACTIVE",
        customerId: "cus_123",
        nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
        value: 35,
      },
    }));
    const subscriptions = subscriptionsMock(
      subscriptionRow({ status: "cancelada" }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        createCheckoutSession,
        // A anterior já está encerrada no gateway: reassinatura sem
        // duplicidade, reusando o mesmo cliente.
        getSubscription: async (id: string) => ({
          id,
          status: "INACTIVE",
          customerId: "cus_123",
          nextDueDate: null,
          value: 35,
        }),
      }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result).toEqual({
      success: true,
      data: { url: "https://asaas.com/fatura/abc" },
    });
    expect(createCheckoutSession).toHaveBeenCalledWith({
      customerId: "cus_123",
      customer: {
        nome: "Nutri Exemplo",
        email: "nutri@exemplo.com",
        cpf: "52998224725",
        telefone: "91988881001",
        enderecoCep: "66000000",
        enderecoRua: "Av. Exemplo",
        enderecoNumero: "123",
        enderecoComplemento: null,
        enderecoBairro: "Centro",
        enderecoCidade: "Belém",
        enderecoUf: "PA",
      },
      value: 35,
      nutricionistaId: OWNER_ID,
      metodo: "pix",
    });
    expect(subscriptions.upserts).toHaveLength(1);
    expect(subscriptions.upserts[0]!).toMatchObject({
      asaasSubscriptionId: "sub_123",
      planoId: "unico",
      status: "ativa",
    });
  });

  it("cria o cliente no Asaas com nome e e-mail do perfil quando não há assinatura", async () => {
    const createCheckoutSession = vi.fn(async () => ({
      url: "https://asaas.com/fatura/abc",
      subscription: {
        id: "sub_nova",
        status: "ACTIVE",
        customerId: "cus_novo",
        nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
        value: 35,
      },
    }));
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock({ createCheckoutSession }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result).toEqual({
      success: true,
      data: { url: "https://asaas.com/fatura/abc" },
    });
    expect(createCheckoutSession).toHaveBeenCalledWith({
      customerId: null,
      customer: expect.objectContaining({
        nome: "Nutri Exemplo",
        email: "nutri@exemplo.com",
        cpf: "52998224725",
      }),
      value: 35,
      nutricionistaId: OWNER_ID,
      metodo: "pix",
    });
  });

  it("recusa assinar sem CPF cadastrado, sem chamar o gateway", async () => {
    const createCheckoutSession = vi.fn(async () => ({
      url: "https://asaas.com/fatura/abc",
      subscription: {
        id: "sub_123",
        status: "ACTIVE",
        customerId: "cus_123",
        nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
        value: 35,
      },
    }));
    const subscriptions = subscriptionsMock(null);
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({ createCheckoutSession }),
      nutritionists: nutritionistsMock(cadastroMock({ cpf: null })),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("CPF_NAO_CADASTRADO");
    expect(result.mensagem).toContain("Configurações > Conta");
    expect(createCheckoutSession).not.toHaveBeenCalled();
    expect(subscriptions.upserts).toHaveLength(0);
  });

  it("devolve GATEWAY_ERRO com mensagem clara, sem o erro cru do gateway", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock({
        createCheckoutSession: async () => {
          throw new Error("Pagamento: Cliente inválido.");
        },
      }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("GATEWAY_ERRO");
    expect(result.mensagem).toContain("Não foi possível criar a cobrança");
    expect(result.mensagem).not.toContain("Cliente inválido");
  });

  it("recusa o checkout de quem já tem VIP", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({ status: "vip", currentPeriodEnd: null }),
      ),
      gateway: gatewayMock(),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
  });

  it("converte o teste vigente em assinatura paga com confirmação e limpa as datas do teste", async () => {
    const subscriptions = subscriptionsMock(
      subscriptionRow({
        status: "teste",
        asaasSubscriptionId: null,
        trialInicioEm: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        trialFimEm: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico", true);

    expect(result.success).toBe(true);
    // Assinar substitui o teste: as datas são limpas e os dias
    // restantes não são somados ao período pago.
    expect(subscriptions.upserts[0]).toMatchObject({
      status: "ativa",
      trialInicioEm: null,
      trialFimEm: null,
      proximaFormaPagamento: "pix",
    });
  });

  it("recusa assinar durante o teste vigente sem confirmação, sem chamar o gateway", async () => {
    const createCheckoutSession = vi.fn(async () => ({
      url: "https://asaas.com/fatura/abc",
      subscription: {
        id: "sub_123",
        status: "ACTIVE",
        customerId: "cus_123",
        nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
        value: 35,
      },
    }));
    const subscriptions = subscriptionsMock(
      subscriptionRow({
        status: "teste",
        asaasSubscriptionId: null,
        trialInicioEm: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        trialFimEm: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({ createCheckoutSession }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
    expect(result.mensagem).toContain("10 dias de teste gratuito");
    expect(createCheckoutSession).not.toHaveBeenCalled();
    expect(subscriptions.upserts).toHaveLength(0);
  });

  it("assina sem confirmação quando o teste já expirou ou a assinatura está cancelada", async () => {
    for (const row of [
      subscriptionRow({
        status: "teste",
        asaasSubscriptionId: null,
        trialInicioEm: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000),
        trialFimEm: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
      }),
      subscriptionRow({ status: "cancelada" }),
    ]) {
      const service = createSubscriptionService({
        sessions: sessionsMock(OWNER_ID),
        subscriptions: subscriptionsMock(row),
        gateway: gatewayMock(),
        nutritionists: nutritionistsMock(),
      });

      const result = await service.createCheckout(SESSION_ID, "unico");

      expect(result.success).toBe(true);
    }
  });

  it.each(["cartao", "pix", "boleto"] as const)(
    "assina com a forma escolhida (%s) e grava como próxima forma",
    async (metodo) => {
      const createCheckoutSession = vi.fn(async () => ({
        url: "https://asaas.com/fatura/abc",
        subscription: {
          id: "sub_123",
          status: "ACTIVE",
          customerId: "cus_123",
          nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
          value: 35,
        },
      }));
      const subscriptions = subscriptionsMock(null);
      const service = createSubscriptionService({
        sessions: sessionsMock(OWNER_ID),
        subscriptions,
        gateway: gatewayMock({ createCheckoutSession }),
        nutritionists: nutritionistsMock(),
      });

      const result = await service.createCheckout(
        SESSION_ID,
        "unico",
        false,
        metodo,
      );

      expect(result.success).toBe(true);
      expect(createCheckoutSession).toHaveBeenCalledWith(
        expect.objectContaining({ metodo }),
      );
      expect(subscriptions.upserts[0]).toMatchObject({
        proximaFormaPagamento: metodo,
      });
    },
  );
});

describe("subscriptionService.createCheckout — casos de borda de dinheiro", () => {
  it("recusa assinar de novo quem já tem assinatura ativa, sem criar cobrança", async () => {
    const createCheckoutSession = vi.fn(async () => ({
      url: "https://asaas.com/fatura/abc",
      subscription: {
        id: "sub_nova",
        status: "ACTIVE",
        customerId: "cus_123",
        nextDueDate: new Date("2027-01-09T00:00:00.000Z"),
        value: 35,
      },
    }));
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({
          status: "ativa",
          currentPeriodEnd: new Date("2027-01-09T00:00:00.000Z"),
        }),
      ),
      gateway: gatewayMock({ createCheckoutSession }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
    expect(result.mensagem).toContain("já tem uma assinatura ativa");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("recusa assinar de novo com cobrança em atraso e aponta para pagar a cobrança aberta", async () => {
    const createCheckoutSession = vi.fn();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({ status: "inadimplente" }),
      ),
      gateway: gatewayMock({
        createCheckoutSession,
        getSubscription: async (id: string) => ({
          id,
          status: "OVERDUE",
          customerId: "cus_123",
          nextDueDate: new Date("2026-12-09T00:00:00.000Z"),
          value: 35,
        }),
      }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.mensagem).toContain("cobrança em atraso");
    expect(result.mensagem).toContain("Gerenciar cobrança");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("recusa assinar durante o período já pago com renovação cancelada, dizendo a data", async () => {
    const createCheckoutSession = vi.fn();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({
          status: "ativa",
          cancelAtPeriodEnd: true,
          currentPeriodEnd: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
        }),
      ),
      gateway: gatewayMock({ createCheckoutSession }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.mensagem).toContain("renovação foi cancelada");
    expect(result.mensagem).toContain("pagar duas vezes");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("reassina quando a assinatura ativa aqui já foi encerrada no gateway, sem novo teste", async () => {
    const subscriptions = subscriptionsMock(
      subscriptionRow({ status: "ativa" }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        getSubscription: async () => null,
      }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(true);
    expect(subscriptions.upserts.at(-1)).toMatchObject({
      status: "ativa",
      trialInicioEm: null,
      trialFimEm: null,
    });
  });

  it("cancela a assinatura anterior viva no gateway antes de reassinar após cancelamento só local", async () => {
    const ordem: string[] = [];
    const cancelSubscription = vi.fn(async () => {
      ordem.push("cancelar-antiga");
    });
    const createCheckoutSession = vi.fn(async () => {
      ordem.push("criar-nova");
      return {
        url: "https://asaas.com/fatura/nova",
        subscription: {
          id: "sub_nova",
          status: "ACTIVE",
          customerId: "cus_123",
          nextDueDate: new Date("2027-01-09T00:00:00.000Z"),
          value: 35,
        },
      };
    });
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({ status: "cancelada" }),
      ),
      gateway: gatewayMock({ cancelSubscription, createCheckoutSession }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(true);
    expect(cancelSubscription).toHaveBeenCalledWith({
      subscriptionId: "sub_123",
    });
    expect(ordem).toEqual(["cancelar-antiga", "criar-nova"]);
  });

  it("não cria assinatura nova se não conseguir cancelar a anterior viva no gateway", async () => {
    const createCheckoutSession = vi.fn();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({ status: "cancelada" }),
      ),
      gateway: gatewayMock({
        createCheckoutSession,
        cancelSubscription: async () => {
          throw new Error("Pagamento: erro interno XYZ");
        },
      }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("GATEWAY_ERRO");
    expect(result.mensagem).not.toContain("XYZ");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("não assina sem confirmar o estado da assinatura atual quando o gateway não responde", async () => {
    const createCheckoutSession = vi.fn();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({ status: "ativa" }),
      ),
      gateway: gatewayMock({
        createCheckoutSession,
        getSubscription: async () => {
          throw new Error("rede fora");
        },
      }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("GATEWAY_ERRO");
    expect(result.mensagem).toContain("cobrança duplicada");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("recusa um segundo checkout simultâneo do mesmo nutricionista", async () => {
    let liberar!: () => void;
    const createCheckoutSession = vi.fn(
      () =>
        new Promise<{
          url: string;
          subscription: {
            id: string;
            status: string;
            customerId: string;
            nextDueDate: Date;
            value: number;
          };
        }>((resolve) => {
          liberar = () =>
            resolve({
              url: "https://asaas.com/fatura/abc",
              subscription: {
                id: "sub_nova",
                status: "ACTIVE",
                customerId: "cus_123",
                nextDueDate: new Date("2027-01-09T00:00:00.000Z"),
                value: 35,
              },
            });
        }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock({ createCheckoutSession }),
      nutritionists: nutritionistsMock(),
    });

    const primeiro = service.createCheckout(SESSION_ID, "unico");
    // Espera o primeiro chegar ao gateway antes do segundo clique.
    await vi.waitFor(() =>
      expect(createCheckoutSession).toHaveBeenCalledTimes(1),
    );
    const segundo = await service.createCheckout(SESSION_ID, "unico");
    liberar();
    const resultadoPrimeiro = await primeiro;

    expect(segundo.success).toBe(false);
    if (!segundo.success) {
      expect(segundo.mensagem).toContain("em andamento");
    }
    expect(resultadoPrimeiro.success).toBe(true);
    expect(createCheckoutSession).toHaveBeenCalledTimes(1);
  });

  it("desfaz a assinatura criada no gateway se o registro local falhar", async () => {
    const cancelSubscription = vi.fn(async () => {});
    const subscriptions = subscriptionsMock(null, {
      upsertByNutritionistId: async () => {
        throw new Error("banco fora");
      },
    });
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({ cancelSubscription }),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("GATEWAY_ERRO");
    expect(result.mensagem).toContain("nenhuma cobrança nova ficou ativa");
    expect(cancelSubscription).toHaveBeenCalledWith({
      subscriptionId: "sub_123",
    });
  });
});

describe("subscriptionService.updatePaymentMethod", () => {
  it("troca a forma no gateway e salva no sistema", async () => {
    const updateBillingType = vi.fn(async () => {});
    const subscriptions = subscriptionsMock(
      subscriptionRow({ proximaFormaPagamento: "pix" }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({ updateBillingType }),
    });

    const result = await service.updatePaymentMethod(SESSION_ID, "cartao");

    expect(result).toEqual({
      success: true,
      data: { metodo: "cartao", gatewaySincronizado: true },
    });
    expect(updateBillingType).toHaveBeenCalledWith({
      subscriptionId: "sub_123",
      billingType: "CREDIT_CARD",
    });
    expect(subscriptions.upserts[0]).toMatchObject({
      proximaFormaPagamento: "cartao",
    });
  });

  it("salva só no sistema quando o gateway não está configurado", async () => {
    const updateBillingType = vi.fn(async () => {});
    const subscriptions = subscriptionsMock(subscriptionRow());
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({ configured: false, updateBillingType }),
    });

    const result = await service.updatePaymentMethod(SESSION_ID, "pix");

    expect(result).toEqual({
      success: true,
      data: { metodo: "pix", gatewaySincronizado: false },
    });
    expect(updateBillingType).not.toHaveBeenCalled();
  });

  it("recusa a troca para VIP e para teste", async () => {
    for (const status of ["vip", "teste"] as const) {
      const service = createSubscriptionService({
        sessions: sessionsMock(OWNER_ID),
        subscriptions: subscriptionsMock(
          subscriptionRow({
            status,
            currentPeriodEnd: null,
            trialInicioEm: new Date("2026-12-01T00:00:00.000Z"),
            trialFimEm: new Date("2026-12-16T00:00:00.000Z"),
          }),
        ),
        gateway: gatewayMock(),
      });
      const result = await service.updatePaymentMethod(SESSION_ID, "cartao");
      expect(result.success).toBe(false);
      if (result.success) continue;
      expect(result.reason).toBe("INVALID_INPUT");
    }
  });

  it("devolve GATEWAY_ERRO sem salvar quando o gateway falha", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        updateBillingType: async () => {
          throw new Error("Pagamento: Assinatura inválida.");
        },
      }),
    });

    const result = await service.updatePaymentMethod(SESSION_ID, "cartao");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("GATEWAY_ERRO");
    expect(result.mensagem).toContain(
      "Não foi possível trocar a forma de pagamento",
    );
    expect(result.mensagem).not.toContain("Assinatura inválida");
    expect(subscriptions.upserts).toHaveLength(0);
  });
});

describe("subscriptionService.updatePaymentMethod — casos de borda", () => {
  it("com cobrança vencida, troca para as próximas e avisa que a vencida continua na forma original", async () => {
    const updateBillingType = vi.fn(async () => {});
    const subscriptions = subscriptionsMock(
      subscriptionRow({
        status: "inadimplente",
        proximaFormaPagamento: "pix",
      }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({ updateBillingType }),
    });

    const result = await service.updatePaymentMethod(SESSION_ID, "cartao");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.mensagem).toContain("cobrança vencida continua");
    expect(result.data.mensagem).toContain("Gerenciar cobrança");
    expect(updateBillingType).toHaveBeenCalledWith({
      subscriptionId: "sub_123",
      billingType: "CREDIT_CARD",
    });
    expect(subscriptions.upserts[0]).toMatchObject({
      proximaFormaPagamento: "cartao",
    });
  });

  it("recusa trocar a forma com a renovação cancelada, dizendo até quando o período vale", async () => {
    const updateBillingType = vi.fn(async () => {});
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({
          status: "ativa",
          cancelAtPeriodEnd: true,
          currentPeriodEnd: new Date("2027-01-09T00:00:00.000Z"),
        }),
      ),
      gateway: gatewayMock({ updateBillingType }),
    });

    const result = await service.updatePaymentMethod(SESSION_ID, "pix");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.mensagem).toContain("renovação");
    expect(result.mensagem).toContain("09/01/2027");
    expect(updateBillingType).not.toHaveBeenCalled();
  });
});

describe("subscriptionService.createPortal", () => {
  it("responde SEM_ASSINATURA sem assinatura no Asaas", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock(),
    });

    await expect(service.createPortal(SESSION_ID)).resolves.toEqual({
      success: false,
      reason: "SEM_ASSINATURA",
    });
  });

  it("abre a cobrança mais recente da assinatura", async () => {
    const createPortalSession = vi.fn(async () => ({
      url: "https://asaas.com/fatura/atual",
    }));
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(subscriptionRow()),
      gateway: gatewayMock({ createPortalSession }),
    });

    const result = await service.createPortal(SESSION_ID);

    expect(result).toEqual({
      success: true,
      data: { url: "https://asaas.com/fatura/atual" },
    });
    expect(createPortalSession).toHaveBeenCalledWith({
      subscriptionId: "sub_123",
    });
  });

  it("abre a cobrança para quem está em atraso regularizar", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({ status: "inadimplente" }),
      ),
      gateway: gatewayMock(),
    });

    const result = await service.createPortal(SESSION_ID);

    expect(result.success).toBe(true);
  });

  it("recusa abrir cobrança de VIP, cancelada e teste, explicando o caminho", async () => {
    const createPortalSession = vi.fn(async () => ({
      url: "https://asaas.com/fatura/atual",
    }));
    for (const status of ["vip", "cancelada", "teste"] as const) {
      const service = createSubscriptionService({
        sessions: sessionsMock(OWNER_ID),
        subscriptions: subscriptionsMock(
          subscriptionRow({ status, currentPeriodEnd: null }),
        ),
        gateway: gatewayMock({ createPortalSession }),
      });

      const result = await service.createPortal(SESSION_ID);

      expect(result.success).toBe(false);
      if (result.success) continue;
      expect(result.reason).toBe("INVALID_INPUT");
      expect(result.mensagem).toBeTruthy();
    }
    expect(createPortalSession).not.toHaveBeenCalled();
  });
});

describe("subscriptionService.handleWebhook", () => {
  it("rejeita token inválido", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock(),
    });

    const result = await service.handleWebhook(
      { event: "SUBSCRIPTION_UPDATED", subscription: { id: "sub_123" } },
      "token-invalido",
    );

    expect(result).toEqual({
      success: false,
      reason: "INVALID_WEBHOOK_SIGNATURE",
    });
  });

  it("sincroniza no SUBSCRIPTION_UPDATED", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        getSubscription: async (id: string) => ({
          id,
          status: "INACTIVE",
          customerId: "cus_123",
          nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
          value: 35,
        }),
      }),
    });

    const result = await service.handleWebhook(
      { event: "SUBSCRIPTION_UPDATED", subscription: { id: "sub_123" } },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(subscriptions.upserts[0]!.status).toBe("cancelada");
  });

  it("marca cancelada no SUBSCRIPTION_DELETED sem buscar na API", async () => {
    const getSubscription = vi.fn();
    const subscriptions = subscriptionsMock(subscriptionRow());
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({ getSubscription }),
    });

    const result = await service.handleWebhook(
      { event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_123" } },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(getSubscription).not.toHaveBeenCalled();
    expect(subscriptions.upserts[0]!.status).toBe("cancelada");
  });

  it("marca inadimplente no PAYMENT_OVERDUE mesmo sem resposta da API", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        getSubscription: async () => {
          throw new Error("Asaas fora do ar");
        },
      }),
    });

    const result = await service.handleWebhook(
      {
        event: "PAYMENT_OVERDUE",
        payment: { id: "pay_123", subscription: "sub_123" },
      },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(subscriptions.upserts[0]!.status).toBe("inadimplente");
  });

  it("registra a cobrança no PAYMENT_RECEIVED", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const cobrancas = cobrancasMock();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
      cobrancas,
    });

    const result = await service.handleWebhook(
      {
        event: "PAYMENT_RECEIVED",
        payment: {
          id: "pay_123",
          subscription: "sub_123",
          value: 35,
          dueDate: "2026-01-09",
          billingType: "PIX",
          status: "RECEIVED",
          confirmedDate: "2026-01-09T10:00:00.000Z",
        },
      },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(cobrancas.upserts).toHaveLength(1);
    expect(cobrancas.upserts[0]).toEqual({
      asaasPaymentId: "pay_123",
      data: {
        valor: 35,
        vencimento: new Date("2026-01-09T00:00:00.000Z"),
        formaPagamento: "pix",
        status: "paga",
        pagoEm: new Date("2026-01-09T10:00:00.000Z"),
      },
    });
  });

  it("não deixa o webhook apagar um VIP no SUBSCRIPTION_DELETED", async () => {
    const subscriptions = subscriptionsMock(
      subscriptionRow({ status: "vip", currentPeriodEnd: null }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
    });

    const result = await service.handleWebhook(
      { event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_123" } },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(subscriptions.upserts).toHaveLength(0);
  });

  function emailsAssinaturaMock() {
    return {
      notificarCobrancaGerada: vi.fn(async () => undefined),
      notificarPagamentoConfirmado: vi.fn(async () => undefined),
      notificarCobrancaVencida: vi.fn(async () => undefined),
      notificarAssinaturaCancelada: vi.fn(async () => undefined),
    };
  }

  it("PAYMENT_CREATED registra a cobrança pendente e avisa por e-mail", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const cobrancas = cobrancasMock();
    const emailsAssinatura = emailsAssinaturaMock();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
      cobrancas,
      emailsAssinatura,
    });

    const result = await service.handleWebhook(
      {
        event: "PAYMENT_CREATED",
        payment: {
          id: "pay_123",
          subscription: "sub_123",
          value: 35,
          dueDate: "2026-02-09",
          billingType: "BOLETO",
          status: "PENDING",
        },
      },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(cobrancas.upserts).toHaveLength(1);
    expect(cobrancas.upserts[0]!.data.status).toBe("pendente");
    expect(emailsAssinatura.notificarCobrancaGerada).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      asaasPaymentId: "pay_123",
      valor: 35,
      vencimento: new Date("2026-02-09T00:00:00.000Z"),
      formaPagamento: "boleto",
    });
  });

  it("PAYMENT_CONFIRMED e PAYMENT_OVERDUE avisam por e-mail", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const emailsAssinatura = emailsAssinaturaMock();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
      cobrancas: cobrancasMock(),
      emailsAssinatura,
    });
    const payment = {
      id: "pay_123",
      subscription: "sub_123",
      value: 35,
      dueDate: "2026-01-09",
      billingType: "PIX",
    };

    await service.handleWebhook(
      {
        event: "PAYMENT_CONFIRMED",
        payment: {
          ...payment,
          status: "CONFIRMED",
          confirmedDate: "2026-01-09T10:00:00.000Z",
        },
      },
      WEBHOOK_TOKEN,
    );
    expect(
      emailsAssinatura.notificarPagamentoConfirmado,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        asaasPaymentId: "pay_123",
        pagoEm: new Date("2026-01-09T10:00:00.000Z"),
      }),
    );

    await service.handleWebhook(
      {
        event: "PAYMENT_OVERDUE",
        payment: { ...payment, id: "pay_456", status: "OVERDUE" },
      },
      WEBHOOK_TOKEN,
    );
    expect(emailsAssinatura.notificarCobrancaVencida).toHaveBeenCalledWith(
      expect.objectContaining({ asaasPaymentId: "pay_456" }),
    );
  });

  it("SUBSCRIPTION_DELETED avisa o cancelamento uma vez só", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const emailsAssinatura = emailsAssinaturaMock();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
      emailsAssinatura,
    });
    const evento = {
      event: "SUBSCRIPTION_DELETED",
      subscription: { id: "sub_123" },
    };

    await service.handleWebhook(evento, WEBHOOK_TOKEN);
    // Repetição do gateway: já está cancelada, sem segundo aviso.
    await service.handleWebhook(evento, WEBHOOK_TOKEN);

    expect(
      emailsAssinatura.notificarAssinaturaCancelada,
    ).toHaveBeenCalledTimes(1);
    expect(
      emailsAssinatura.notificarAssinaturaCancelada,
    ).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      chave: "assinatura-cancelada:gateway:sub_123",
      periodoPagoAte: new Date("2026-02-09T00:00:00.000Z"),
      vip: false,
    });
  });

  it("SUBSCRIPTION_DELETED depois do cancelamento pelo nutricionista não avisa de novo", async () => {
    // A renovação já foi cancelada na aba Plano (e o e-mail já saiu
    // naquela ação): o evento do gateway só confirma o encerramento.
    const subscriptions = subscriptionsMock(
      subscriptionRow({ cancelAtPeriodEnd: true }),
    );
    const emailsAssinatura = emailsAssinaturaMock();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
      emailsAssinatura,
    });

    const result = await service.handleWebhook(
      { event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_123" } },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(
      emailsAssinatura.notificarAssinaturaCancelada,
    ).not.toHaveBeenCalled();
  });

  it("VIP não recebe e-mail de cobrança nem de cancelamento pelo webhook", async () => {
    const subscriptions = subscriptionsMock(
      subscriptionRow({ status: "vip", currentPeriodEnd: null }),
    );
    const emailsAssinatura = emailsAssinaturaMock();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
      cobrancas: cobrancasMock(),
      emailsAssinatura,
    });

    await service.handleWebhook(
      {
        event: "PAYMENT_CREATED",
        payment: {
          id: "pay_123",
          subscription: "sub_123",
          value: 35,
          dueDate: "2026-02-09",
          billingType: "PIX",
          status: "PENDING",
        },
      },
      WEBHOOK_TOKEN,
    );
    await service.handleWebhook(
      { event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_123" } },
      WEBHOOK_TOKEN,
    );

    expect(emailsAssinatura.notificarCobrancaGerada).not.toHaveBeenCalled();
    expect(
      emailsAssinatura.notificarAssinaturaCancelada,
    ).not.toHaveBeenCalled();
  });

  it("falha do serviço de e-mail não derruba o webhook", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const emailsAssinatura = emailsAssinaturaMock();
    emailsAssinatura.notificarPagamentoConfirmado.mockRejectedValue(
      new Error("SES fora do ar"),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
      cobrancas: cobrancasMock(),
      emailsAssinatura,
    });

    const result = await service.handleWebhook(
      {
        event: "PAYMENT_RECEIVED",
        payment: {
          id: "pay_123",
          subscription: "sub_123",
          value: 35,
          dueDate: "2026-01-09",
          billingType: "PIX",
          status: "RECEIVED",
        },
      },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: true } });
  });

  it("evento fora de ordem não rebaixa cobrança paga nem avisa cobrança gerada", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const cobrancas = cobrancasMock([chargeRow({ status: "paga" })]);
    const emailsAssinatura = emailsAssinaturaMock();
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock(),
      cobrancas,
      emailsAssinatura,
    });

    const result = await service.handleWebhook(
      {
        event: "PAYMENT_CREATED",
        payment: {
          id: "pay_123",
          subscription: "sub_123",
          value: 35,
          dueDate: "2026-01-09",
          billingType: "PIX",
          status: "PENDING",
        },
      },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(cobrancas.upserts).toHaveLength(0);
    expect(emailsAssinatura.notificarCobrancaGerada).not.toHaveBeenCalled();
  });

  it("ignora eventos desconhecidos sem erro", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock(),
    });

    const result = await service.handleWebhook(
      { event: "CUSTOMER_CREATED", customer: { id: "cus_123" } },
      WEBHOOK_TOKEN,
    );

    expect(result).toEqual({ success: true, data: { handled: false } });
  });
});

describe("subscriptionService.cancelarAssinatura", () => {
  const emDias = (dias: number) =>
    new Date(Date.now() + dias * 24 * 60 * 60 * 1000);

  it("cancela no gateway antes do registro local e mantém o período pago", async () => {
    const ordem: string[] = [];
    const cancelSubscription = vi.fn(async () => {
      ordem.push("gateway");
    });
    const subscriptions = subscriptionsMock(
      subscriptionRow({ currentPeriodEnd: emDias(10) }),
      {
        cancelarRenovacao: async () => {
          ordem.push("local");
          return subscriptionRow({
            currentPeriodEnd: emDias(10),
            cancelAtPeriodEnd: true,
          });
        },
      },
    );
    const record = vi.fn(async () => undefined);
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({ cancelSubscription }),
      audit: { record },
    });

    const result = await service.cancelarAssinatura(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(ordem).toEqual(["gateway", "local"]);
    expect(cancelSubscription).toHaveBeenCalledWith({
      subscriptionId: "sub_123",
    });
    expect(result.data.assinatura.cancelamentoAgendado).toBe(true);
    expect(result.data.assinatura.status).toBe("ativa");
    expect(result.data.assinatura.proximaCobranca).toBeNull();
    expect(result.data.mensagem).toContain("Renovação cancelada");
    expect(result.data.mensagem).toContain("somente para conferência");
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "ASSINATURA_CANCELADA" }),
    );
  });

  it("falha no gateway não cancela o registro local", async () => {
    const subscriptions = subscriptionsMock(
      subscriptionRow({ currentPeriodEnd: emDias(10) }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        cancelSubscription: async () => {
          throw new Error("gateway fora do ar");
        },
      }),
    });

    const result = await service.cancelarAssinatura(SESSION_ID);

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("GATEWAY_ERRO");
    expect(result.mensagem).toContain("Nada foi alterado");
    const row = await subscriptions.findByNutritionistId(OWNER_ID);
    expect(row?.cancelAtPeriodEnd).toBe(false);
  });

  it("com assinatura no gateway mas sem gateway configurado, recusa sem alterar", async () => {
    const subscriptions = subscriptionsMock(
      subscriptionRow({ currentPeriodEnd: emDias(10) }),
    );
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({ configured: false }),
    });

    const result = await service.cancelarAssinatura(SESSION_ID);

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.mensagem).toContain("Nada foi alterado");
    const row = await subscriptions.findByNutritionistId(OWNER_ID);
    expect(row?.cancelAtPeriodEnd).toBe(false);
  });

  it("sem assinatura no gateway, cancela só o registro local", async () => {
    const cancelSubscription = vi.fn(async () => {});
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({
          asaasSubscriptionId: null,
          currentPeriodEnd: emDias(10),
        }),
      ),
      gateway: gatewayMock({ configured: false, cancelSubscription }),
    });

    const result = await service.cancelarAssinatura(SESSION_ID);

    expect(result.success).toBe(true);
    expect(cancelSubscription).not.toHaveBeenCalled();
  });

  it("inadimplente cancela e a conta fica somente para conferência", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({
          status: "inadimplente",
          currentPeriodEnd: emDias(-3),
        }),
      ),
      gateway: gatewayMock(),
    });

    const result = await service.cancelarAssinatura(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.assinatura.cancelamentoAgendado).toBe(true);
    expect(result.data.mensagem).toContain("somente para conferência");
    expect(result.data.mensagem).toContain("assine novamente");
  });

  it("VIP e teste gratuito são recusados sem chamar o gateway", async () => {
    for (const row of [
      subscriptionRow({ status: "vip", currentPeriodEnd: null }),
      subscriptionRow({
        status: "teste",
        currentPeriodEnd: null,
        trialInicioEm: emDias(-5),
        trialFimEm: emDias(10),
      }),
    ]) {
      const cancelSubscription = vi.fn(async () => {});
      const service = createSubscriptionService({
        sessions: sessionsMock(OWNER_ID),
        subscriptions: subscriptionsMock(row),
        gateway: gatewayMock({ cancelSubscription }),
      });

      const result = await service.cancelarAssinatura(SESSION_ID);

      expect(result.success).toBe(false);
      if (result.success) return;
      expect(result.mensagem).toContain(
        row.status === "vip" ? "VIP sem cobrança" : "teste gratuito",
      );
      expect(cancelSubscription).not.toHaveBeenCalled();
    }
  });

  it("renovação já cancelada e assinatura já cancelada são recusadas com o caminho", async () => {
    for (const row of [
      subscriptionRow({ cancelAtPeriodEnd: true, currentPeriodEnd: emDias(10) }),
      subscriptionRow({ status: "cancelada", currentPeriodEnd: emDias(-1) }),
      null,
    ]) {
      const service = createSubscriptionService({
        sessions: sessionsMock(OWNER_ID),
        subscriptions: subscriptionsMock(row),
        gateway: gatewayMock(),
      });

      const result = await service.cancelarAssinatura(SESSION_ID);

      expect(result.success).toBe(false);
      if (result.success) return;
      expect(result.mensagem).toBeTruthy();
    }
  });

  it("dispara o e-mail de assinatura cancelada da #176 com o período pago", async () => {
    const periodoPagoAte = emDias(10);
    const notificarAssinaturaCancelada = vi.fn(async () => undefined);
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(
        subscriptionRow({ currentPeriodEnd: periodoPagoAte }),
      ),
      gateway: gatewayMock(),
      emailsAssinatura: {
        notificarCobrancaGerada: vi.fn(async () => undefined),
        notificarPagamentoConfirmado: vi.fn(async () => undefined),
        notificarCobrancaVencida: vi.fn(async () => undefined),
        notificarAssinaturaCancelada,
      },
    });

    const result = await service.cancelarAssinatura(SESSION_ID);

    expect(result.success).toBe(true);
    expect(notificarAssinaturaCancelada).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      chave: expect.stringMatching(/^assinatura-cancelada:proprio:/),
      periodoPagoAte,
      vip: false,
    });
  });

  it("sem sessão recusa", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(null),
      subscriptions: subscriptionsMock(subscriptionRow()),
      gateway: gatewayMock(),
    });

    const result = await service.cancelarAssinatura(SESSION_ID);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});
