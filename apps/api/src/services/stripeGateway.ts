import { createHmac, timingSafeEqual } from "node:crypto";
import type { PlanoAssinaturaId } from "@salgaapp/shared";

const STRIPE_API_URL = "https://api.stripe.com/v1";
/** Tolerância do timestamp da assinatura do webhook (padrão do Stripe). */
const WEBHOOK_TOLERANCE_SECONDS = 300;

export type StripeSubscriptionData = {
  id: string;
  status: string;
  customerId: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  priceId: string | null;
};

export type StripeWebhookEvent = {
  type: string;
  data: { object: Record<string, unknown> };
};

export type StripeGatewayConfig = {
  secretKey: string | undefined;
  webhookSecret: string | undefined;
  priceByPlan: Record<PlanoAssinaturaId, string | undefined>;
  appUrl: string | undefined;
};

export function readStripeConfig(
  env: NodeJS.ProcessEnv = process.env,
): StripeGatewayConfig {
  return {
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    priceByPlan: {
      essencial: env.STRIPE_PRICE_ESSENCIAL,
      profissional: env.STRIPE_PRICE_PROFISSIONAL,
    },
    appUrl: env.APP_URL,
  };
}

export type StripeGateway = {
  /** False sem STRIPE_SECRET_KEY: a cobrança não está configurada. */
  configured: boolean;
  priceIdForPlan: (planoId: PlanoAssinaturaId) => string | undefined;
  /** Plano do preço (para o webhook); null quando o preço não é nosso. */
  planIdForPrice: (priceId: string | null) => PlanoAssinaturaId | null;
  createCheckoutSession: (input: {
    customerId: string | null;
    priceId: string;
    nutricionistaId: string;
  }) => Promise<{ url: string }>;
  createPortalSession: (input: {
    customerId: string;
  }) => Promise<{ url: string }>;
  getSubscription: (id: string) => Promise<StripeSubscriptionData | null>;
  /**
   * Verifica a assinatura do webhook (`Stripe-Signature`) e devolve o
   * evento, ou null quando a assinatura é inválida, expirou ou o segredo
   * não está configurado.
   */
  verifyWebhookSignature: (
    payload: string,
    signature: string | undefined,
  ) => StripeWebhookEvent | null;
};

type FetchFn = (
  url: string,
  init: RequestInit,
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Gateway do Stripe sobre a API REST, sem SDK: o `stripe` não foi
 * adicionado como dependência porque o lockfile não pode ser regenerado
 * neste sandbox (o `pnpm add` falha com EPERM ao escrever o lockfile).
 * A interface permite trocar pela SDK oficial depois sem tocar nos
 * serviços — as chamadas são as mesmas (Checkout, Portal, Subscription).
 */
export function createStripeHttpGateway(
  config: StripeGatewayConfig = readStripeConfig(),
  fetchFn: FetchFn = fetch,
): StripeGateway {
  const secretKey = config.secretKey;
  const webhookSecret = config.webhookSecret;

  async function request(
    method: "GET" | "POST",
    path: string,
    body?: URLSearchParams,
  ): Promise<Record<string, unknown>> {
    const response = await fetchFn(`${STRIPE_API_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        ...(body
          ? { "Content-Type": "application/x-www-form-urlencoded" }
          : {}),
      },
      ...(body ? { body } : {}),
    });
    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok) {
      const error = data.error as { message?: string } | undefined;
      throw new Error(
        `Stripe: ${error?.message ?? `requisição falhou (${response.status}).`}`,
      );
    }
    return data;
  }

  return {
    configured: Boolean(secretKey),

    priceIdForPlan: (planoId) => config.priceByPlan[planoId],

    planIdForPrice: (priceId) => {
      if (!priceId) return null;
      const found = (Object.keys(config.priceByPlan) as PlanoAssinaturaId[]).find(
        (planoId) => config.priceByPlan[planoId] === priceId,
      );
      return found ?? null;
    },

    async createCheckoutSession({ customerId, priceId, nutricionistaId }) {
      const appUrl = config.appUrl ?? "http://localhost:3000";
      const body = new URLSearchParams({
        mode: "subscription",
        "line_items[0][price]": priceId,
        "line_items[0][quantity]": "1",
        success_url: `${appUrl}/app/configuracoes`,
        cancel_url: `${appUrl}/app/configuracoes`,
        client_reference_id: nutricionistaId,
      });
      if (customerId) body.set("customer", customerId);
      const data = await request("POST", "/checkout/sessions", body);
      const url = data.url;
      if (typeof url !== "string") {
        throw new Error("Stripe: a sessão de checkout não devolveu uma URL.");
      }
      return { url };
    },

    async createPortalSession({ customerId }) {
      const appUrl = config.appUrl ?? "http://localhost:3000";
      const body = new URLSearchParams({
        customer: customerId,
        return_url: `${appUrl}/app/configuracoes`,
      });
      const data = await request("POST", "/billing_portal/sessions", body);
      const url = data.url;
      if (typeof url !== "string") {
        throw new Error("Stripe: o portal do cliente não devolveu uma URL.");
      }
      return { url };
    },

    async getSubscription(id) {
      const data = await request("GET", `/subscriptions/${id}`);
      const customer = data.customer;
      const items = data.items as
        | { data?: { price?: { id?: string } }[] }
        | undefined;
      const periodEnd = data.current_period_end;
      return {
        id: String(data.id),
        status: String(data.status),
        customerId:
          typeof customer === "string"
            ? customer
            : String((customer as { id?: string } | null)?.id ?? ""),
        currentPeriodEnd:
          typeof periodEnd === "number"
            ? new Date(periodEnd * 1000)
            : null,
        cancelAtPeriodEnd: data.cancel_at_period_end === true,
        priceId: items?.data?.[0]?.price?.id ?? null,
      };
    },

    verifyWebhookSignature(payload, signature) {
      if (!webhookSecret || !signature) return null;
      const parts = Object.fromEntries(
        signature
          .split(",")
          .map((part) => part.split("=", 2))
          .filter((pair): pair is [string, string] => pair.length === 2),
      );
      const timestamp = Number(parts.t);
      const expected = parts.v1;
      if (!timestamp || !expected) return null;
      if (
        Math.abs(Math.floor(Date.now() / 1000) - timestamp) >
        WEBHOOK_TOLERANCE_SECONDS
      ) {
        return null;
      }
      const signedPayload = `${timestamp}.${payload}`;
      const digest = createHmac("sha256", webhookSecret)
        .update(signedPayload, "utf8")
        .digest("hex");
      const expectedBuffer = Buffer.from(expected, "utf8");
      const digestBuffer = Buffer.from(digest, "utf8");
      if (
        expectedBuffer.length !== digestBuffer.length ||
        !timingSafeEqual(expectedBuffer, digestBuffer)
      ) {
        return null;
      }
      try {
        return JSON.parse(payload) as StripeWebhookEvent;
      } catch {
        return null;
      }
    },
  };
}

export type StripeHttpGateway = ReturnType<typeof createStripeHttpGateway>;
