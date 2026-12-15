import { timingSafeEqual } from "node:crypto";
import type { PlanoAssinaturaId } from "@salgaapp/shared";

/** Base da API v3 do Asaas em sandbox (padrão sem ASAAS_API_URL). */
const ASAAS_SANDBOX_API_URL = "https://sandbox.asaas.com/api/v3";

export type AsaasSubscriptionData = {
  id: string;
  status: string;
  customerId: string;
  /** Próximo vencimento (`nextDueDate`, AAAA-MM-DD) ou null sem ele. */
  nextDueDate: Date | null;
  value: number | null;
};

export type AsaasWebhookEvent = {
  event: string;
  subscription?: Record<string, unknown>;
  payment?: Record<string, unknown>;
};

export type AsaasGatewayConfig = {
  apiKey: string | undefined;
  apiUrl: string;
  webhookToken: string | undefined;
  appUrl: string | undefined;
};

export function readAsaasConfig(
  env: NodeJS.ProcessEnv = process.env,
): AsaasGatewayConfig {
  return {
    apiKey: env.ASAAS_API_KEY,
    apiUrl: env.ASAAS_API_URL ?? ASAAS_SANDBOX_API_URL,
    webhookToken: env.ASAAS_WEBHOOK_TOKEN,
    appUrl: env.APP_URL,
  };
}

export type AsaasGateway = {
  /** False sem ASAAS_API_KEY: a cobrança não está configurada. */
  configured: boolean;
  /** Plano do valor da assinatura; null quando o valor não é o nosso. */
  planIdForValue: (value: number | null) => PlanoAssinaturaId | null;
  /**
   * Cria a assinatura no Asaas e devolve a URL da primeira cobrança
   * (página do Asaas onde o nutricionista paga por Pix, boleto ou
   * cartão). Sem Pix Automático: o Pix é o QR comum de cada ciclo,
   * pago mês a mês — decisão do usuário, ver docs/decisoes.md.
   */
  createCheckoutSession: (input: {
    customerId: string | null;
    customerName: string | null;
    customerEmail: string | null;
    value: number;
    nutricionistaId: string;
  }) => Promise<{ url: string; subscription: AsaasSubscriptionData }>;
  /**
   * Devolve a URL da cobrança mais recente da assinatura (página do
   * Asaas para ver e pagar a fatura). O Asaas não tem um portal do
   * cliente como o do Stripe — não há troca de cartão pelo
   * nutricionista nesta versão.
   */
  createPortalSession: (input: {
    subscriptionId: string;
  }) => Promise<{ url: string }>;
  getSubscription: (id: string) => Promise<AsaasSubscriptionData | null>;
  /**
   * Troca a forma de pagamento da assinatura (`PIX` ou `CREDIT_CARD`):
   * vale para a próxima cobrança em diante. Sem teste real sem
   * credenciais (ver docs/decisoes.md).
   */
  updateBillingType: (input: {
    subscriptionId: string;
    billingType: "PIX" | "CREDIT_CARD";
  }) => Promise<void>;
  /**
   * Cancela a assinatura no gateway (DELETE /subscriptions/:id): para
   * as próximas cobranças, sem reembolso do período já pago. Usado ao
   * deletar a conta. Assinatura já inexistente no gateway (404) conta
   * como cancelada — o objetivo (não cobrar de novo) já está cumprido.
   */
  cancelSubscription: (input: { subscriptionId: string }) => Promise<void>;
  /**
   * Verifica o token do webhook (`asaas-access-token`, configurado no
   * painel do Asaas) com comparação em tempo constante. False sem
   * token configurado, sem header ou com token diferente.
   */
  verifyWebhookToken: (token: string | undefined) => boolean;
};

type FetchFn = (
  url: string,
  init: RequestInit,
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Gateway do Asaas sobre a API REST v3, sem SDK: não há SDK oficial e a
 * integração é REST/JSON simples, bem documentada em português
 * (docs.asaas.com). A interface permite trocar a implementação depois
 * sem tocar nos serviços.
 */
export function createAsaasHttpGateway(
  config: AsaasGatewayConfig = readAsaasConfig(),
  fetchFn: FetchFn = fetch,
): AsaasGateway {
  const apiKey = config.apiKey;
  const webhookToken = config.webhookToken;
  const apiUrl = config.apiUrl.replace(/\/$/, "");

  function friendlyError(
    data: Record<string, unknown>,
    status: number,
  ): string {
    const errors = data.errors as
      | { description?: string }[]
      | undefined;
    const description = errors?.[0]?.description;
    if (typeof description === "string" && description.trim() !== "") {
      return `Pagamento: ${description}`;
    }
    return `Pagamento: a requisição falhou (${status}). Tente novamente mais tarde.`;
  }

  async function request(
    method: "GET" | "POST" | "PUT",
    path: string,
    body?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const response = await fetchFn(`${apiUrl}${path}`, {
      method,
      headers: {
        access_token: apiKey ?? "",
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok) {
      throw new Error(friendlyError(data, response.status));
    }
    return data;
  }

  function toSubscriptionData(
    data: Record<string, unknown>,
  ): AsaasSubscriptionData {
    const nextDueDate = data.nextDueDate;
    return {
      id: String(data.id),
      status: String(data.status),
      customerId: String(data.customer ?? ""),
      nextDueDate:
        typeof nextDueDate === "string"
          ? new Date(`${nextDueDate}T00:00:00.000Z`)
          : null,
      value: typeof data.value === "number" ? data.value : null,
    };
  }

  function paymentsOf(data: Record<string, unknown>): {
    invoiceUrl: string | null;
    dueDate: string | null;
  }[] {
    const list = Array.isArray(data.data)
      ? (data.data as Record<string, unknown>[])
      : [];
    return list.map((payment) => ({
      invoiceUrl:
        typeof payment.invoiceUrl === "string" ? payment.invoiceUrl : null,
      dueDate:
        typeof payment.dueDate === "string" ? payment.dueDate : null,
    }));
  }

  /** Data de hoje (AAAA-MM-DD) como primeiro vencimento da assinatura. */
  function today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  return {
    configured: Boolean(apiKey),

    planIdForValue: (value) => (value === 35 ? "unico" : null),

    async createCheckoutSession({
      customerId,
      customerName,
      customerEmail,
      value,
      nutricionistaId,
    }) {
      let customer = customerId;
      if (!customer) {
        if (!customerName || !customerEmail) {
          throw new Error(
            "Não foi possível identificar o nutricionista para criar a cobrança.",
          );
        }
        const created = await request("POST", "/customers", {
          name: customerName,
          email: customerEmail,
          externalReference: nutricionistaId,
        });
        if (typeof created.id !== "string") {
          throw new Error(
            "A criação do cliente não devolveu um identificador.",
          );
        }
        customer = created.id;
      }
      const subscription = await request("POST", "/subscriptions", {
        customer,
        billingType: "PIX",
        value,
        nextDueDate: today(),
        cycle: "MONTHLY",
        description: "Assinatura SalgaApp — plano Único",
      });
      const subscriptionData = toSubscriptionData(subscription);
      const payments = await request(
        "GET",
        `/subscriptions/${subscriptionData.id}/payments`,
      );
      const first = paymentsOf(payments).find(
        (payment) => payment.invoiceUrl !== null,
      );
      if (!first?.invoiceUrl) {
        throw new Error(
          "A assinatura foi criada, mas a cobrança não devolveu um link de pagamento.",
        );
      }
      return { url: first.invoiceUrl, subscription: subscriptionData };
    },

    async createPortalSession({ subscriptionId }) {
      const payments = await request(
        "GET",
        `/subscriptions/${subscriptionId}/payments`,
      );
      const list = paymentsOf(payments).filter(
        (payment) => payment.invoiceUrl !== null,
      );
      // A lista vem em ordem de vencimento; a cobrança mais recente é a
      // última com link (a atual, paga ou a vencer).
      const latest = list[list.length - 1];
      if (!latest?.invoiceUrl) {
        throw new Error(
          "A assinatura não tem nenhuma cobrança com link de pagamento.",
        );
      }
      return { url: latest.invoiceUrl };
    },

    async getSubscription(id) {
      const response = await fetchFn(`${apiUrl}/subscriptions/${id}`, {
        method: "GET",
        headers: {
          access_token: apiKey ?? "",
          "Content-Type": "application/json",
        },
      });
      if (response.status === 404) return null;
      const data = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        throw new Error(friendlyError(data, response.status));
      }
      return toSubscriptionData(data);
    },

    async updateBillingType({ subscriptionId, billingType }) {
      await request("PUT", `/subscriptions/${subscriptionId}`, {
        billingType,
      });
    },

    async cancelSubscription({ subscriptionId }) {
      const response = await fetchFn(
        `${apiUrl}/subscriptions/${subscriptionId}`,
        {
          method: "DELETE",
          headers: {
            access_token: apiKey ?? "",
            "Content-Type": "application/json",
          },
        },
      );
      // Já cancelada/inexistente no gateway: nada mais será cobrado.
      if (response.status === 404) return;
      const data = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        throw new Error(friendlyError(data, response.status));
      }
    },

    verifyWebhookToken(token) {
      if (!webhookToken || !token) return false;
      const expected = Buffer.from(webhookToken, "utf8");
      const received = Buffer.from(token, "utf8");
      return (
        expected.length === received.length &&
        timingSafeEqual(expected, received)
      );
    },
  };
}

export type AsaasHttpGateway = ReturnType<typeof createAsaasHttpGateway>;
