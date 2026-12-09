import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createStripeHttpGateway,
  readStripeConfig,
  type StripeGatewayConfig,
} from "./stripeGateway.js";

const SECRET = "sk_test_123";
const WEBHOOK_SECRET = "whsec_test_123";

function config(
  overrides: Partial<StripeGatewayConfig> = {},
): StripeGatewayConfig {
  return {
    secretKey: SECRET,
    webhookSecret: WEBHOOK_SECRET,
    priceByPlan: {
      essencial: "price_essencial",
      profissional: "price_profissional",
    },
    appUrl: "https://app.exemplo.com",
    ...overrides,
  };
}

type FetchCall = { url: string; init: RequestInit };

function fetchStub(
  response: Record<string, unknown>,
  status = 200,
): { calls: FetchCall[]; fetchFn: typeof fetch } {
  const calls: FetchCall[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => response,
    };
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

function signPayload(payload: string, secret = WEBHOOK_SECRET): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`, "utf8")
    .digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

describe("stripeGateway — configuração", () => {
  it("lê as chaves e preços das variáveis de ambiente", () => {
    const parsed = readStripeConfig({
      STRIPE_SECRET_KEY: SECRET,
      STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
      STRIPE_PRICE_ESSENCIAL: "price_essencial",
      STRIPE_PRICE_PROFISSIONAL: "price_profissional",
      APP_URL: "https://app.exemplo.com",
    } as NodeJS.ProcessEnv);
    expect(parsed.secretKey).toBe(SECRET);
    expect(parsed.priceByPlan.essencial).toBe("price_essencial");
    expect(parsed.appUrl).toBe("https://app.exemplo.com");
  });

  it("não está configurado sem STRIPE_SECRET_KEY", () => {
    const gateway = createStripeHttpGateway(
      config({ secretKey: undefined }),
      fetchStub({}).fetchFn,
    );
    expect(gateway.configured).toBe(false);
  });

  it("resolve o plano pelo ID do preço e vice-versa", () => {
    const gateway = createStripeHttpGateway(
      config(),
      fetchStub({}).fetchFn,
    );
    expect(gateway.priceIdForPlan("essencial")).toBe("price_essencial");
    expect(gateway.planIdForPrice("price_profissional")).toBe("profissional");
    expect(gateway.planIdForPrice("price_desconhecido")).toBeNull();
    expect(gateway.planIdForPrice(null)).toBeNull();
  });
});

describe("stripeGateway — checkout e portal", () => {
  it("cria a sessão de checkout com o preço, o cliente e a referência do nutricionista", async () => {
    const { calls, fetchFn } = fetchStub({
      url: "https://checkout.stripe.com/pay/cs_test",
    });
    const gateway = createStripeHttpGateway(config(), fetchFn);

    const result = await gateway.createCheckoutSession({
      customerId: "cus_123",
      priceId: "price_profissional",
      nutricionistaId: "nutri-1",
    });

    expect(result.url).toBe("https://checkout.stripe.com/pay/cs_test");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      "https://api.stripe.com/v1/checkout/sessions",
    );
    const body = new URLSearchParams(calls[0]!.init.body as string);
    expect(body.get("mode")).toBe("subscription");
    expect(body.get("line_items[0][price]")).toBe("price_profissional");
    expect(body.get("customer")).toBe("cus_123");
    expect(body.get("client_reference_id")).toBe("nutri-1");
    expect(body.get("success_url")).toBe(
      "https://app.exemplo.com/app/configuracoes",
    );
    expect(
      (calls[0]!.init.headers as Record<string, string>).Authorization,
    ).toBe(`Bearer ${SECRET}`);
  });

  it("cria a sessão de checkout sem cliente quando não há assinatura", async () => {
    const { calls, fetchFn } = fetchStub({
      url: "https://checkout.stripe.com/pay/cs_test",
    });
    const gateway = createStripeHttpGateway(config(), fetchFn);

    await gateway.createCheckoutSession({
      customerId: null,
      priceId: "price_essencial",
      nutricionistaId: "nutri-1",
    });

    const body = new URLSearchParams(calls[0]!.init.body as string);
    expect(body.get("customer")).toBeNull();
  });

  it("lança erro com a mensagem do Stripe quando a sessão falha", async () => {
    const { fetchFn } = fetchStub(
      { error: { message: "No such price: 'price_invalido'" } },
      400,
    );
    const gateway = createStripeHttpGateway(config(), fetchFn);

    await expect(
      gateway.createCheckoutSession({
        customerId: null,
        priceId: "price_invalido",
        nutricionistaId: "nutri-1",
      }),
    ).rejects.toThrow("No such price");
  });

  it("cria a sessão do portal do cliente", async () => {
    const { calls, fetchFn } = fetchStub({
      url: "https://billing.stripe.com/session/abc",
    });
    const gateway = createStripeHttpGateway(config(), fetchFn);

    const result = await gateway.createPortalSession({
      customerId: "cus_123",
    });

    expect(result.url).toBe("https://billing.stripe.com/session/abc");
    expect(calls[0]!.url).toBe(
      "https://api.stripe.com/v1/billing_portal/sessions",
    );
    const body = new URLSearchParams(calls[0]!.init.body as string);
    expect(body.get("customer")).toBe("cus_123");
    expect(body.get("return_url")).toBe(
      "https://app.exemplo.com/app/configuracoes",
    );
  });

  it("lê a assinatura com status, período e preço", async () => {
    const { fetchFn } = fetchStub({
      id: "sub_123",
      status: "past_due",
      customer: "cus_123",
      current_period_end: 1770000000,
      cancel_at_period_end: true,
      items: { data: [{ price: { id: "price_profissional" } }] },
    });
    const gateway = createStripeHttpGateway(config(), fetchFn);

    const subscription = await gateway.getSubscription("sub_123");

    expect(subscription).toEqual({
      id: "sub_123",
      status: "past_due",
      customerId: "cus_123",
      currentPeriodEnd: new Date(1770000000 * 1000),
      cancelAtPeriodEnd: true,
      priceId: "price_profissional",
    });
  });
});

describe("stripeGateway — verificação do webhook", () => {
  it("aceita a assinatura válida e devolve o evento", () => {
    const gateway = createStripeHttpGateway(
      config(),
      fetchStub({}).fetchFn,
    );
    const payload = JSON.stringify({
      type: "customer.subscription.updated",
      data: { object: { id: "sub_123" } },
    });

    const event = gateway.verifyWebhookSignature(
      payload,
      signPayload(payload),
    );

    expect(event?.type).toBe("customer.subscription.updated");
  });

  it("rejeita assinatura com segredo errado", () => {
    const gateway = createStripeHttpGateway(
      config(),
      fetchStub({}).fetchFn,
    );
    const payload = JSON.stringify({ type: "ping" });

    expect(
      gateway.verifyWebhookSignature(payload, signPayload(payload, "outro")),
    ).toBeNull();
  });

  it("rejeita assinatura de payload adulterado", () => {
    const gateway = createStripeHttpGateway(
      config(),
      fetchStub({}).fetchFn,
    );
    const payload = JSON.stringify({ type: "ping" });
    const signature = signPayload(payload);

    expect(
      gateway.verifyWebhookSignature(
        JSON.stringify({ type: "outro" }),
        signature,
      ),
    ).toBeNull();
  });

  it("rejeita timestamp fora da tolerância de 5 minutos", () => {
    const gateway = createStripeHttpGateway(
      config(),
      fetchStub({}).fetchFn,
    );
    const payload = JSON.stringify({ type: "ping" });
    const oldTimestamp = Math.floor(Date.now() / 1000) - 3600;
    const digest = createHmac("sha256", WEBHOOK_SECRET)
      .update(`${oldTimestamp}.${payload}`, "utf8")
      .digest("hex");

    expect(
      gateway.verifyWebhookSignature(payload, `t=${oldTimestamp},v1=${digest}`),
    ).toBeNull();
  });

  it("rejeita sem assinatura ou sem segredo configurado", () => {
    const gateway = createStripeHttpGateway(
      config(),
      fetchStub({}).fetchFn,
    );
    const unconfigured = createStripeHttpGateway(
      config({ webhookSecret: undefined }),
      fetchStub({}).fetchFn,
    );
    const payload = JSON.stringify({ type: "ping" });

    expect(gateway.verifyWebhookSignature(payload, undefined)).toBeNull();
    expect(
      unconfigured.verifyWebhookSignature(payload, signPayload(payload)),
    ).toBeNull();
  });
});
