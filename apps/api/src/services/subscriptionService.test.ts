import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  SubscriptionRepository,
  SubscriptionRow,
  SubscriptionUpsert,
} from "../repositories/subscriptionRepository.js";
import type { StripeGateway } from "./stripeGateway.js";
import { createSubscriptionService } from "./subscriptionService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";
const WEBHOOK_SECRET = "whsec_test_123";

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
    stripeCustomerId: "cus_123",
    stripeSubscriptionId: "sub_123",
    planoId: "unico",
    status: "ativa",
    currentPeriodEnd: new Date("2026-02-09T10:00:00.000Z"),
    cancelAtPeriodEnd: false,
    cancelamentoMotivo: null,
    ...overrides,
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
    findByNutritionistId: async () => current,
    findByStripeSubscriptionId: async (subscriptionId: string) =>
      current?.stripeSubscriptionId === subscriptionId ? current : null,
    upsertByNutritionistId: async (_id: string, data: SubscriptionUpsert) => {
      upserts.push(data);
      current = {
        ...(current ??
          subscriptionRow({
            stripeCustomerId: null,
            stripeSubscriptionId: null,
          })),
        ...data,
        stripeCustomerId:
          data.stripeCustomerId ?? current?.stripeCustomerId ?? null,
        stripeSubscriptionId:
          data.stripeSubscriptionId ?? current?.stripeSubscriptionId ?? null,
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
    ...overrides,
  };
}

function gatewayMock(
  overrides: Partial<StripeGateway> = {},
): StripeGateway {
  return {
    configured: true,
    priceIdForPlan: (planoId) => `price_${planoId}`,
    planIdForPrice: (priceId) =>
      priceId === "price_unico" ? "unico" : null,
    createCheckoutSession: async () => ({
      url: "https://checkout.stripe.com/pay/cs_test",
    }),
    createPortalSession: async () => ({
      url: "https://billing.stripe.com/session/abc",
    }),
    getSubscription: async (id: string) => ({
      id,
      status: "active",
      customerId: "cus_123",
      currentPeriodEnd: new Date("2026-02-09T10:00:00.000Z"),
      cancelAtPeriodEnd: false,
      priceId: "price_unico",
    }),
    verifyWebhookSignature: () => null,
    ...overrides,
  };
}

function signPayload(payload: string): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const digest = createHmac("sha256", WEBHOOK_SECRET)
    .update(`${timestamp}.${payload}`, "utf8")
    .digest("hex");
  return `t=${timestamp},v1=${digest}`;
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
          renovacaoEm: null,
          cancelamentoAgendado: false,
          stripeConfigurado: false,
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
          status: "active",
          customerId: "cus_123",
          currentPeriodEnd: new Date("2026-02-09T10:00:00.000Z"),
          cancelAtPeriodEnd: true,
          priceId: "price_unico",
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
      renovacaoEm: "2026-02-09T10:00:00.000Z",
      cancelamentoAgendado: true,
      stripeConfigurado: true,
    });
  });

  it("sincroniza o status com o Stripe quando ele mudou", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        getSubscription: async (id: string) => ({
          id,
          status: "past_due",
          customerId: "cus_123",
          currentPeriodEnd: new Date("2026-02-09T10:00:00.000Z"),
          cancelAtPeriodEnd: false,
          priceId: "price_unico",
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

  it("mantém o dado gravado quando o Stripe não responde", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(subscriptionRow()),
      gateway: gatewayMock({
        getSubscription: async () => {
          throw new Error("Stripe fora do ar");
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
  it("responde STRIPE_NAO_CONFIGURADO sem chave ou sem preço", async () => {
    const notConfigured = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock({ configured: false }),
    });
    const noPrice = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock({ priceIdForPlan: () => undefined }),
    });

    await expect(
      notConfigured.createCheckout(SESSION_ID, "unico"),
    ).resolves.toEqual({
      success: false,
      reason: "STRIPE_NAO_CONFIGURADO",
    });
    await expect(
      noPrice.createCheckout(SESSION_ID, "unico"),
    ).resolves.toEqual({
      success: false,
      reason: "STRIPE_NAO_CONFIGURADO",
    });
  });

  it("cria o checkout com o cliente existente quando há assinatura", async () => {
    const createCheckoutSession = vi.fn(async () => ({
      url: "https://checkout.stripe.com/pay/cs_test",
    }));
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(subscriptionRow()),
      gateway: gatewayMock({ createCheckoutSession }),
    });

    const result = await service.createCheckout(SESSION_ID, "unico");

    expect(result).toEqual({
      success: true,
      data: { url: "https://checkout.stripe.com/pay/cs_test" },
    });
    expect(createCheckoutSession).toHaveBeenCalledWith({
      customerId: "cus_123",
      priceId: "price_unico",
      nutricionistaId: OWNER_ID,
    });
  });
});

describe("subscriptionService.createPortal", () => {
  it("responde SEM_ASSINATURA sem cliente no Stripe", async () => {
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

  it("cria a sessão do portal com o cliente da assinatura", async () => {
    const createPortalSession = vi.fn(async () => ({
      url: "https://billing.stripe.com/session/abc",
    }));
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(subscriptionRow()),
      gateway: gatewayMock({ createPortalSession }),
    });

    const result = await service.createPortal(SESSION_ID);

    expect(result).toEqual({
      success: true,
      data: { url: "https://billing.stripe.com/session/abc" },
    });
    expect(createPortalSession).toHaveBeenCalledWith({
      customerId: "cus_123",
    });
  });
});

describe("subscriptionService.handleWebhook", () => {
  it("rejeita assinatura inválida", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock(),
    });

    const result = await service.handleWebhook(
      JSON.stringify({ type: "ping" }),
      "t=1,v1=invalido",
    );

    expect(result).toEqual({
      success: false,
      reason: "INVALID_WEBHOOK_SIGNATURE",
    });
  });

  it("grava a assinatura no checkout.session.completed", async () => {
    const subscriptions = subscriptionsMock(null);
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        verifyWebhookSignature: (payload: string) =>
          JSON.parse(payload) as {
            type: string;
            data: { object: Record<string, unknown> };
          },
      }),
    });
    const payload = JSON.stringify({
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: OWNER_ID,
          subscription: "sub_123",
          customer: "cus_123",
        },
      },
    });

    const result = await service.handleWebhook(payload, signPayload(payload));

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(subscriptions.upserts).toHaveLength(1);
    expect(subscriptions.upserts[0]!).toMatchObject({
      stripeSubscriptionId: "sub_123",
      planoId: "unico",
      status: "ativa",
    });
  });

  it("sincroniza no customer.subscription.updated", async () => {
    const subscriptions = subscriptionsMock(subscriptionRow());
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions,
      gateway: gatewayMock({
        verifyWebhookSignature: (payload: string) =>
          JSON.parse(payload) as {
            type: string;
            data: { object: Record<string, unknown> };
          },
        getSubscription: async (id: string) => ({
          id,
          status: "canceled",
          customerId: "cus_123",
          currentPeriodEnd: new Date("2026-02-09T10:00:00.000Z"),
          cancelAtPeriodEnd: true,
          priceId: "price_unico",
        }),
      }),
    });
    const payload = JSON.stringify({
      type: "customer.subscription.updated",
      data: { object: { id: "sub_123" } },
    });

    const result = await service.handleWebhook(payload, signPayload(payload));

    expect(result).toEqual({ success: true, data: { handled: true } });
    expect(subscriptions.upserts[0]!.status).toBe("cancelada");
  });

  it("ignora eventos desconhecidos sem erro", async () => {
    const service = createSubscriptionService({
      sessions: sessionsMock(OWNER_ID),
      subscriptions: subscriptionsMock(null),
      gateway: gatewayMock({
        verifyWebhookSignature: (payload: string) =>
          JSON.parse(payload) as {
            type: string;
            data: { object: Record<string, unknown> };
          },
      }),
    });
    const payload = JSON.stringify({
      type: "customer.created",
      data: { object: { id: "cus_123" } },
    });

    const result = await service.handleWebhook(payload, signPayload(payload));

    expect(result).toEqual({ success: true, data: { handled: false } });
  });
});
