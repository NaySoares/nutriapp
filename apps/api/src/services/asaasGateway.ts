import { timingSafeEqual } from "node:crypto";
import type {
  FormaPagamentoAssinatura,
  PlanoAssinaturaId,
} from "@salgaapp/shared";

/**
 * Base da API v3 do Asaas em sandbox (padrão sem ASAAS_API_URL).
 * É a URL atual da documentação (docs.asaas.com): a antiga
 * `sandbox.asaas.com/api/v3` não é mais a base do ambiente de
 * testes. Produção é `https://api.asaas.com/v3`, via ASAAS_API_URL.
 */
const ASAAS_SANDBOX_API_URL = "https://api-sandbox.asaas.com/v3";

/**
 * Identificação da aplicação no header `User-Agent`, exigido pelo
 * Asaas para contas raiz criadas a partir de 13/06/2024
 * (docs.asaas.com). Vai em todas as chamadas ao gateway.
 */
export const ASAAS_USER_AGENT = "SalgaApp";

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
    // Vazia (como vem no .env.example) conta como ausente: sandbox
    // não exige a variável, só produção precisa dela.
    apiUrl: env.ASAAS_API_URL?.trim() || ASAAS_SANDBOX_API_URL,
    webhookToken: env.ASAAS_WEBHOOK_TOKEN,
    appUrl: env.APP_URL,
  };
}

/**
 * Dados do cliente no Asaas, vindos do perfil + dados de cadastro
 * (Configurações > Conta). `cpf` é obrigatório: o Asaas exige
 * `cpfCnpj` para criar o cliente e recusa a cobrança sem ele — o
 * checkout barra antes, com mensagem apontando para a aba Conta.
 * Telefone e endereço são opcionais e só vão quando preenchidos.
 */
export type AsaasCustomerData = {
  nome: string;
  email: string;
  cpf: string;
  telefone: string | null;
  enderecoCep: string | null;
  enderecoRua: string | null;
  enderecoNumero: string | null;
  enderecoComplemento: string | null;
  enderecoBairro: string | null;
  enderecoCidade: string | null;
  enderecoUf: string | null;
};

export type AsaasGateway = {
  /** False sem ASAAS_API_KEY: a cobrança não está configurada. */
  configured: boolean;
  /** Plano do valor da assinatura; null quando o valor não é o nosso. */
  planIdForValue: (value: number | null) => PlanoAssinaturaId | null;
  /**
   * Cria a assinatura no Asaas já com a forma de pagamento escolhida
   * ao assinar e devolve a URL da primeira cobrança. A escolha é
   * feita no SalgaApp (não `UNDEFINED` no Asaas) para a recorrência
   * ficar definida desde a primeira cobrança e gravada no sistema:
   * cartão cobra automático todo mês; Pix e boleto são pagos mês a
   * mês. Sem Pix Automático: o Pix é o QR comum de cada ciclo —
   * decisão do usuário, ver docs/decisoes.md.
   */
  createCheckoutSession: (input: {
    customerId: string | null;
    customer: AsaasCustomerData;
    value: number;
    nutricionistaId: string;
    metodo: FormaPagamentoAssinatura;
  }) => Promise<{ url: string; subscription: AsaasSubscriptionData }>;
  /**
   * Devolve a URL da cobrança que o nutricionista precisa pagar:
   * a aberta mais antiga (pendente ou vencida) quando existe uma —
   * é ela que regulariza um atraso — e, sem cobrança aberta, a mais
   * recente (para ver a fatura atual). O Asaas gera a cobrança do
   * próximo ciclo com antecedência, então "a mais recente" sozinha
   * abriria a fatura do mês seguinte e deixaria a vencida aberta.
   * O Asaas não tem um portal do cliente como o do Stripe — não há
   * troca de cartão pelo nutricionista nesta versão.
   */
  createPortalSession: (input: {
    subscriptionId: string;
  }) => Promise<{ url: string }>;
  getSubscription: (id: string) => Promise<AsaasSubscriptionData | null>;
  /**
   * Troca a forma de pagamento da assinatura (`PIX`, `CREDIT_CARD`
   * ou `BOLETO`): vale para a próxima cobrança em diante, inclusive
   * a já gerada e ainda pendente (`updatePendingPayments` — sem ele
   * o Asaas só mudaria as cobranças ainda não geradas, e como a do
   * próximo ciclo nasce com antecedência, a troca só valeria um mês
   * depois do prometido na tela). Cobrança já vencida não é
   * alterada: continua pagável na forma original. Sem teste real
   * contra o Asaas nesta frente (ver docs/decisoes.md).
   */
  updateBillingType: (input: {
    subscriptionId: string;
    billingType: "PIX" | "CREDIT_CARD" | "BOLETO";
  }) => Promise<void>;
  /**
   * Cancela a assinatura no gateway (DELETE /subscriptions/:id): para
   * as próximas cobranças, sem reembolso do período já pago. Pela
   * documentação do Asaas, a remoção também exclui as cobranças
   * pendentes ou vencidas da assinatura — cobrança aberta não
   * continua cobrável depois do cancelamento. Usado ao deletar a
   * conta, no cancelamento pelo admin, ao conceder VIP sobre uma
   * assinatura paga e para desfazer uma assinatura recém-criada que
   * não pôde ser concluída. Assinatura já inexistente no gateway
   * (404) conta como cancelada — o objetivo (não cobrar de novo) já
   * está cumprido.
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

/** Forma escolhida no SalgaApp -> `billingType` do Asaas. */
export function billingTypeDeMetodo(
  metodo: FormaPagamentoAssinatura,
): "PIX" | "CREDIT_CARD" | "BOLETO" {
  switch (metodo) {
    case "cartao":
      return "CREDIT_CARD";
    case "boleto":
      return "BOLETO";
    default:
      return "PIX";
  }
}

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

  /** Headers de toda chamada ao Asaas (chave, identificação e JSON). */
  function headers(): Record<string, string> {
    return {
      access_token: apiKey ?? "",
      "User-Agent": ASAAS_USER_AGENT,
      "Content-Type": "application/json",
    };
  }

  /**
   * Erro da API do Asaas com status e códigos preservados, para o
   * checkout distinguir "cliente guardado foi removido" (recuperável:
   * recria o cliente) de qualquer outra recusa (CPF inválido, rede,
   * autenticação), que não deve recriar nada.
   */
  class AsaasApiError extends Error {
    constructor(
      readonly status: number,
      readonly codes: string[],
      message: string,
    ) {
      super(message);
      this.name = "AsaasApiError";
    }
  }

  function apiError(
    data: Record<string, unknown>,
    status: number,
  ): AsaasApiError {
    const errors = data.errors as
      | { code?: string; description?: string }[]
      | undefined;
    const codes = (errors ?? [])
      .map((error) => error.code)
      .filter((code): code is string => typeof code === "string");
    const description = errors?.[0]?.description;
    const message =
      typeof description === "string" && description.trim() !== ""
        ? `Pagamento: ${description}`
        : `Pagamento: a requisição falhou (${status}). Tente novamente mais tarde.`;
    return new AsaasApiError(status, codes, message);
  }

  /**
   * O cliente guardado não existe mais no Asaas (removido no painel
   * ou de outra conta/ambiente). Não há código de erro estável
   * documentado para isso: a detecção é pelo status 404 ao mexer no
   * cliente guardado ou pela descrição de cliente/usuário removido,
   * excluído ou não encontrado — a mensagem vista na prática foi
   * "não é possível criar uma cobrança para um usuário removido".
   */
  function isCustomerGone(error: unknown): boolean {
    if (!(error instanceof AsaasApiError)) return false;
    if (error.status === 404) return true;
    const text = error.message.toLowerCase();
    const mentionsCustomer = /cliente|usu[aá]rio|customer/.test(text);
    const mentionsGone =
      /removid|exclu[ií]d|deletad|n[aã]o encontrad|inexistente/.test(text);
    return mentionsCustomer && mentionsGone;
  }

  async function request(
    method: "GET" | "POST" | "PUT",
    path: string,
    body?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const response = await fetchFn(`${apiUrl}${path}`, {
      method,
      headers: headers(),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok) {
      throw apiError(data, response.status);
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
    status: string | null;
  }[] {
    const list = Array.isArray(data.data)
      ? (data.data as Record<string, unknown>[])
      : [];
    return list.map((payment) => ({
      invoiceUrl:
        typeof payment.invoiceUrl === "string" ? payment.invoiceUrl : null,
      dueDate:
        typeof payment.dueDate === "string" ? payment.dueDate : null,
      status: typeof payment.status === "string" ? payment.status : null,
    }));
  }

  /**
   * DELETE /subscriptions/:id (ver `cancelSubscription` na
   * interface). Função interna para o checkout também desfazer uma
   * assinatura recém-criada que não devolveu link de pagamento —
   * sem isso ela ficaria cobrando órfã, sem registro no sistema, e
   * uma nova tentativa de assinar criaria uma segunda.
   */
  async function cancelRemoteSubscription(
    subscriptionId: string,
  ): Promise<void> {
    const response = await fetchFn(
      `${apiUrl}/subscriptions/${subscriptionId}`,
      {
        method: "DELETE",
        headers: headers(),
      },
    );
    // Já cancelada/inexistente no gateway: nada mais será cobrado.
    if (response.status === 404) return;
    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok) {
      throw apiError(data, response.status);
    }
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
      customer: customerData,
      value,
      nutricionistaId,
      metodo,
    }) {
      // Campos do cliente na API do Asaas (docs.asaas.com): `cpfCnpj`
      // é exigido na criação; endereço usa address/addressNumber/
      // complement/province (bairro)/postalCode (CEP). Cidade/UF não
      // têm campo próprio no cliente — o Asaas resolve pelo CEP —,
      // então não são enviados. Opcionais vazios ficam fora do corpo
      // para não apagar dado que já esteja no Asaas.
      const customerBody: Record<string, unknown> = {
        name: customerData.nome,
        email: customerData.email,
        cpfCnpj: customerData.cpf,
        externalReference: nutricionistaId,
      };
      if (customerData.telefone) {
        customerBody.mobilePhone = customerData.telefone;
      }
      if (customerData.enderecoRua) {
        customerBody.address = customerData.enderecoRua;
      }
      if (customerData.enderecoNumero) {
        customerBody.addressNumber = customerData.enderecoNumero;
      }
      if (customerData.enderecoComplemento) {
        customerBody.complement = customerData.enderecoComplemento;
      }
      if (customerData.enderecoBairro) {
        customerBody.province = customerData.enderecoBairro;
      }
      if (customerData.enderecoCep) {
        customerBody.postalCode = customerData.enderecoCep;
      }
      async function createCustomer(): Promise<string> {
        const created = await request("POST", "/customers", customerBody);
        if (typeof created.id !== "string") {
          throw new Error(
            "A criação do cliente não devolveu um identificador.",
          );
        }
        return created.id;
      }

      // Recuperação de cliente removido: o ID guardado pode apontar
      // para um cliente deletado no painel do Asaas (ou de outra
      // conta/ambiente). Nesse caso recria o cliente com os dados de
      // cadastro e segue — uma única vez, sem loop. Quem chama grava
      // o novo ID a partir da assinatura criada, substituindo o
      // vínculo órfão. Outros erros não recriam nada.
      let recreated = false;
      async function recreateCustomer(): Promise<string> {
        recreated = true;
        const id = await createCustomer();
        console.error(
          "Cliente do Asaas guardado não existia mais (removido); cliente recriado para o checkout.",
        );
        return id;
      }

      let customer = customerId;
      if (!customer) {
        customer = await createCustomer();
      } else {
        // Cliente já existe no Asaas: atualiza CPF/telefone/endereço
        // com o cadastro atual antes de assinar de novo, para a
        // cobrança e a nota saírem com os dados corrigidos na aba
        // Conta (e não com um CPF antigo ou ausente).
        try {
          await request("PUT", `/customers/${customer}`, customerBody);
        } catch (error) {
          if (!isCustomerGone(error)) throw error;
          customer = await recreateCustomer();
        }
      }
      let subscription: Record<string, unknown>;
      try {
        subscription = await request("POST", "/subscriptions", {
          customer,
          billingType: billingTypeDeMetodo(metodo),
          value,
          nextDueDate: today(),
          cycle: "MONTHLY",
          description: "Assinatura SalgaApp — plano Único",
        });
      } catch (error) {
        // A atualização do cliente passou, mas a criação da
        // assinatura recusou o cliente removido: recria e retenta
        // uma única vez. Se já recriou acima, não tenta de novo.
        if (recreated || !customerId || !isCustomerGone(error)) {
          throw error;
        }
        customer = await recreateCustomer();
        subscription = await request("POST", "/subscriptions", {
          customer,
          billingType: billingTypeDeMetodo(metodo),
          value,
          nextDueDate: today(),
          cycle: "MONTHLY",
          description: "Assinatura SalgaApp — plano Único",
        });
      }
      const subscriptionData = toSubscriptionData(subscription);
      let firstUrl: string | null = null;
      try {
        const payments = await request(
          "GET",
          `/subscriptions/${subscriptionData.id}/payments`,
        );
        firstUrl =
          paymentsOf(payments).find(
            (payment) => payment.invoiceUrl !== null,
          )?.invoiceUrl ?? null;
      } catch (error) {
        // A assinatura já existe no gateway: sem o link, desfaz a
        // criação para ela não cobrar órfã (sem registro local) e a
        // nova tentativa não duplicar a assinatura.
        await cancelRemoteSubscription(subscriptionData.id).catch(
          () => undefined,
        );
        throw error;
      }
      if (!firstUrl) {
        await cancelRemoteSubscription(subscriptionData.id).catch(
          () => undefined,
        );
        throw new Error(
          "A assinatura foi criada, mas a cobrança não devolveu um link de pagamento.",
        );
      }
      return { url: firstUrl, subscription: subscriptionData };
    },

    async createPortalSession({ subscriptionId }) {
      const payments = await request(
        "GET",
        `/subscriptions/${subscriptionId}/payments`,
      );
      const list = paymentsOf(payments).filter(
        (payment) => payment.invoiceUrl !== null,
      );
      // Cobrança aberta (pendente ou vencida): a mais antiga é a que
      // precisa ser paga — pagar a do próximo ciclo não quita o
      // atraso. A lista vem em ordem de vencimento, mas ordena de
      // novo para não depender disso.
      const aberta = list
        .filter(
          (payment) =>
            payment.status === "PENDING" || payment.status === "OVERDUE",
        )
        .sort((a, b) =>
          (a.dueDate ?? "").localeCompare(b.dueDate ?? ""),
        )[0];
      // Sem cobrança aberta, a mais recente com link (a fatura atual,
      // já paga ou a vencer).
      const escolhida = aberta ?? list[list.length - 1];
      if (!escolhida?.invoiceUrl) {
        throw new Error(
          "A assinatura não tem nenhuma cobrança com link de pagamento.",
        );
      }
      return { url: escolhida.invoiceUrl };
    },

    async getSubscription(id) {
      const response = await fetchFn(`${apiUrl}/subscriptions/${id}`, {
        method: "GET",
        headers: headers(),
      });
      if (response.status === 404) return null;
      const data = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        throw apiError(data, response.status);
      }
      return toSubscriptionData(data);
    },

    async updateBillingType({ subscriptionId, billingType }) {
      await request("PUT", `/subscriptions/${subscriptionId}`, {
        billingType,
        // Aplica também à cobrança já gerada e pendente (a do
        // próximo ciclo nasce com antecedência no Asaas): sem isto,
        // a troca só valeria para as cobranças ainda não geradas.
        updatePendingPayments: true,
      });
    },

    async cancelSubscription({ subscriptionId }) {
      await cancelRemoteSubscription(subscriptionId);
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
