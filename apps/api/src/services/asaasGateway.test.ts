import { describe, expect, it } from "vitest";
import {
  ASAAS_USER_AGENT,
  createAsaasHttpGateway,
  readAsaasConfig,
  type AsaasGatewayConfig,
} from "./asaasGateway.js";

const API_KEY = "asaas_key_test_123";
const WEBHOOK_TOKEN = "asaas_webhook_token_123";

function config(
  overrides: Partial<AsaasGatewayConfig> = {},
): AsaasGatewayConfig {
  return {
    apiKey: API_KEY,
    apiUrl: "https://api-sandbox.asaas.com/v3",
    webhookToken: WEBHOOK_TOKEN,
    appUrl: "https://app.exemplo.com",
    ...overrides,
  };
}

type FetchCall = { url: string; init: RequestInit };

function fetchStub(
  responses: Record<
    string,
    Record<string, unknown> | { body: Record<string, unknown>; status: number }
  >,
  status = 200,
): { calls: FetchCall[]; fetchFn: typeof fetch } {
  const calls: FetchCall[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const key = `${init.method ?? "GET"} ${url}`;
    const entry = responses[key] ?? {};
    const isWrapped =
      "body" in entry && "status" in entry && typeof entry.status === "number";
    const body = isWrapped
      ? (entry as { body: Record<string, unknown> }).body
      : entry;
    const responseStatus = isWrapped
      ? (entry as { status: number }).status
      : status;
    return {
      ok: responseStatus >= 200 && responseStatus < 300,
      status: responseStatus,
      json: async () => body,
    };
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

function customerData(overrides: Record<string, unknown> = {}) {
  return {
    nome: "Nutri Exemplo",
    email: "nutri@exemplo.com",
    cpf: "52998224725",
    telefone: "91988881001",
    enderecoCep: "66000000",
    enderecoRua: "Av. Exemplo",
    enderecoNumero: "123",
    enderecoComplemento: "Sala 4",
    enderecoBairro: "Centro",
    enderecoCidade: "Belém",
    enderecoUf: "PA",
    ...overrides,
  };
}

function subscriptionPayload(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub_123",
    customer: "cus_123",
    status: "ACTIVE",
    nextDueDate: "2026-02-09",
    value: 35,
    billingType: "PIX",
    cycle: "MONTHLY",
    ...overrides,
  };
}

function paymentsPayload(urls: (string | null)[]) {
  return {
    data: urls.map((invoiceUrl, index) => ({
      id: `pay_${index}`,
      status: "PENDING",
      dueDate: "2026-02-09",
      value: 35,
      invoiceUrl,
    })),
  };
}

describe("asaasGateway — configuração", () => {
  it("lê a chave, a URL e o token do webhook das variáveis de ambiente", () => {
    const parsed = readAsaasConfig({
      ASAAS_API_KEY: API_KEY,
      ASAAS_API_URL: "https://api.asaas.com/v3",
      ASAAS_WEBHOOK_TOKEN: WEBHOOK_TOKEN,
      APP_URL: "https://app.exemplo.com",
    } as NodeJS.ProcessEnv);
    expect(parsed.apiKey).toBe(API_KEY);
    expect(parsed.apiUrl).toBe("https://api.asaas.com/v3");
    expect(parsed.webhookToken).toBe(WEBHOOK_TOKEN);
    expect(parsed.appUrl).toBe("https://app.exemplo.com");
  });

  it("usa a URL do sandbox quando ASAAS_API_URL não está definida", () => {
    const parsed = readAsaasConfig({ ASAAS_API_KEY: API_KEY } as NodeJS.ProcessEnv);
    expect(parsed.apiUrl).toBe("https://api-sandbox.asaas.com/v3");
  });

  it("usa a URL do sandbox quando ASAAS_API_URL está vazia (como no .env.example)", () => {
    const parsed = readAsaasConfig({
      ASAAS_API_KEY: API_KEY,
      ASAAS_API_URL: "",
    } as NodeJS.ProcessEnv);
    expect(parsed.apiUrl).toBe("https://api-sandbox.asaas.com/v3");
  });

  it("não está configurado sem ASAAS_API_KEY", () => {
    const gateway = createAsaasHttpGateway(
      config({ apiKey: undefined }),
      fetchStub({}).fetchFn,
    );
    expect(gateway.configured).toBe(false);
  });

  it("resolve o plano pelo valor da assinatura", () => {
    const gateway = createAsaasHttpGateway(config(), fetchStub({}).fetchFn);
    expect(gateway.planIdForValue(35)).toBe("unico");
    expect(gateway.planIdForValue(99)).toBeNull();
    expect(gateway.planIdForValue(null)).toBeNull();
  });
});

describe("asaasGateway — checkout", () => {
  it("cria o cliente quando não há um, a assinatura Pix e devolve o link da cobrança", async () => {
    const { calls, fetchFn } = fetchStub({
      "POST https://api-sandbox.asaas.com/v3/customers": { id: "cus_123" },
      "POST https://api-sandbox.asaas.com/v3/subscriptions":
        subscriptionPayload(),
      "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123/payments":
        paymentsPayload(["https://asaas.com/fatura/abc"]),
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    const result = await gateway.createCheckoutSession({
      customerId: null,
      customer: customerData(),
      value: 35,
      nutricionistaId: "nutri-1",
      metodo: "pix",
    });

    expect(result.url).toBe("https://asaas.com/fatura/abc");
    expect(result.subscription).toEqual({
      id: "sub_123",
      status: "ACTIVE",
      customerId: "cus_123",
      nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
      value: 35,
    });
    expect(calls).toHaveLength(3);
    expect(calls[0]!.url).toBe(
      "https://api-sandbox.asaas.com/v3/customers",
    );
    expect(
      (calls[0]!.init.headers as Record<string, string>).access_token,
    ).toBe(API_KEY);
    const customerBody = JSON.parse(calls[0]!.init.body as string) as Record<
      string,
      unknown
    >;
    expect(customerBody.name).toBe("Nutri Exemplo");
    expect(customerBody.email).toBe("nutri@exemplo.com");
    // O Asaas exige cpfCnpj para criar o cliente; telefone e endereço
    // do cadastro vão junto nos campos do cliente.
    expect(customerBody.cpfCnpj).toBe("52998224725");
    expect(customerBody.mobilePhone).toBe("91988881001");
    expect(customerBody.address).toBe("Av. Exemplo");
    expect(customerBody.addressNumber).toBe("123");
    expect(customerBody.complement).toBe("Sala 4");
    expect(customerBody.province).toBe("Centro");
    expect(customerBody.postalCode).toBe("66000000");
    const subscriptionBody = JSON.parse(
      calls[1]!.init.body as string,
    ) as Record<string, unknown>;
    expect(subscriptionBody.customer).toBe("cus_123");
    expect(subscriptionBody.billingType).toBe("PIX");
    expect(subscriptionBody.value).toBe(35);
    expect(subscriptionBody.cycle).toBe("MONTHLY");
    expect(subscriptionBody.nextDueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("reutiliza o cliente existente, atualiza os dados dele e não o cria de novo", async () => {
    const { calls, fetchFn } = fetchStub({
      "PUT https://api-sandbox.asaas.com/v3/customers/cus_123": {
        id: "cus_123",
      },
      "POST https://api-sandbox.asaas.com/v3/subscriptions":
        subscriptionPayload(),
      "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123/payments":
        paymentsPayload(["https://asaas.com/fatura/abc"]),
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    const result = await gateway.createCheckoutSession({
      customerId: "cus_123",
      customer: customerData(),
      value: 35,
      nutricionistaId: "nutri-1",
      metodo: "pix",
    });

    expect(result.url).toBe("https://asaas.com/fatura/abc");
    expect(calls).toHaveLength(3);
    // Atualiza o cliente com o cadastro atual (CPF corrigido na aba
    // Conta vale para a nova cobrança), sem criar outro cliente.
    expect(calls[0]!.init.method).toBe("PUT");
    expect(calls[0]!.url).toBe(
      "https://api-sandbox.asaas.com/v3/customers/cus_123",
    );
    const updateBody = JSON.parse(calls[0]!.init.body as string) as Record<
      string,
      unknown
    >;
    expect(updateBody.cpfCnpj).toBe("52998224725");
    expect(calls[1]!.url).toBe(
      "https://api-sandbox.asaas.com/v3/subscriptions",
    );
  });

  it("lança erro amigável com a descrição do gateway quando a assinatura falha", async () => {
    const { fetchFn } = fetchStub({
      "PUT https://api-sandbox.asaas.com/v3/customers/cus_123": {
        id: "cus_123",
      },
      "POST https://api-sandbox.asaas.com/v3/subscriptions": {
        body: {
          errors: [{ code: "invalid", description: "Cliente inválido." }],
        },
        status: 400,
      },
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    await expect(
      gateway.createCheckoutSession({
        customerId: "cus_123",
        customer: customerData(),
        value: 35,
        nutricionistaId: "nutri-1",
        metodo: "pix",
      }),
    ).rejects.toThrow("Pagamento: Cliente inválido.");
  });

  it("lança erro amigável sem JSON cru quando a cobrança não tem link e desfaz a assinatura criada", async () => {
    const { calls, fetchFn } = fetchStub({
      "PUT https://api-sandbox.asaas.com/v3/customers/cus_123": {
        id: "cus_123",
      },
      "POST https://api-sandbox.asaas.com/v3/subscriptions":
        subscriptionPayload(),
      "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123/payments":
        paymentsPayload([null]),
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    await expect(
      gateway.createCheckoutSession({
        customerId: "cus_123",
        customer: customerData(),
        value: 35,
        nutricionistaId: "nutri-1",
        metodo: "pix",
      }),
    ).rejects.toThrow("link de pagamento");
    // Sem o link, a assinatura recém-criada é removida: ela não
    // fica cobrando órfã e a nova tentativa não duplica.
    expect(
      calls.some(
        (call) =>
          call.init.method === "DELETE" &&
          call.url ===
            "https://api-sandbox.asaas.com/v3/subscriptions/sub_123",
      ),
    ).toBe(true);
  });

  it.each([
    ["cartao", "CREDIT_CARD"],
    ["pix", "PIX"],
    ["boleto", "BOLETO"],
  ] as const)(
    "cria a assinatura com billingType %s conforme a forma escolhida",
    async (metodo, billingType) => {
      const { calls, fetchFn } = fetchStub({
        "PUT https://api-sandbox.asaas.com/v3/customers/cus_123": {
          id: "cus_123",
        },
        "POST https://api-sandbox.asaas.com/v3/subscriptions":
          subscriptionPayload(),
        "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123/payments":
          paymentsPayload(["https://asaas.com/fatura/abc"]),
      });
      const gateway = createAsaasHttpGateway(config(), fetchFn);

      await gateway.createCheckoutSession({
        customerId: "cus_123",
        customer: customerData(),
        value: 35,
        nutricionistaId: "nutri-1",
        metodo,
      });

      const body = JSON.parse(calls[1]!.init.body as string) as Record<
        string,
        unknown
      >;
      expect(body.billingType).toBe(billingType);
    },
  );

  it("recria o cliente quando o guardado foi removido no Asaas e assina com o novo", async () => {
    const { calls, fetchFn } = fetchStub({
      "PUT https://api-sandbox.asaas.com/v3/customers/cus_removido": {
        body: {
          errors: [
            {
              code: "invalid_customer",
              description:
                "Não é possível criar uma cobrança para um usuário removido.",
            },
          ],
        },
        status: 400,
      },
      "POST https://api-sandbox.asaas.com/v3/customers": { id: "cus_novo" },
      "POST https://api-sandbox.asaas.com/v3/subscriptions":
        subscriptionPayload({ customer: "cus_novo" }),
      "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123/payments":
        paymentsPayload(["https://asaas.com/fatura/abc"]),
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    const result = await gateway.createCheckoutSession({
      customerId: "cus_removido",
      customer: customerData(),
      value: 35,
      nutricionistaId: "nutri-1",
      metodo: "cartao",
    });

    expect(result.subscription.customerId).toBe("cus_novo");
    const subscriptionBody = JSON.parse(
      calls.find((call) => call.url.endsWith("/subscriptions"))!.init
        .body as string,
    ) as Record<string, unknown>;
    expect(subscriptionBody.customer).toBe("cus_novo");
  });

  it("recria e retenta uma vez quando a assinatura recusa o cliente removido", async () => {
    let subscriptionAttempts = 0;
    const calls: FetchCall[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const respond = (status: number, body: Record<string, unknown>) => ({
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
      });
      if (url.endsWith("/customers/cus_removido")) {
        return respond(200, { id: "cus_removido" });
      }
      if (url.endsWith("/customers")) return respond(200, { id: "cus_novo" });
      if (url.endsWith("/subscriptions")) {
        subscriptionAttempts += 1;
        if (subscriptionAttempts === 1) {
          return respond(400, {
            errors: [
              {
                description:
                  "Não é possível criar uma cobrança para um usuário removido.",
              },
            ],
          });
        }
        return respond(200, subscriptionPayload({ customer: "cus_novo" }));
      }
      return respond(
        200,
        paymentsPayload(["https://asaas.com/fatura/abc"]),
      );
    }) as unknown as typeof fetch;
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    const result = await gateway.createCheckoutSession({
      customerId: "cus_removido",
      customer: customerData(),
      value: 35,
      nutricionistaId: "nutri-1",
      metodo: "pix",
    });

    expect(result.subscription.customerId).toBe("cus_novo");
    expect(subscriptionAttempts).toBe(2);
  });

  it("não recria o cliente em erro comum de validação", async () => {
    const { calls, fetchFn } = fetchStub({
      "PUT https://api-sandbox.asaas.com/v3/customers/cus_123": {
        body: {
          errors: [{ description: "O CPF informado é inválido." }],
        },
        status: 400,
      },
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    await expect(
      gateway.createCheckoutSession({
        customerId: "cus_123",
        customer: customerData(),
        value: 35,
        nutricionistaId: "nutri-1",
        metodo: "pix",
      }),
    ).rejects.toThrow("Pagamento: O CPF informado é inválido.");
    expect(
      calls.some(
        (call) =>
          call.init.method === "POST" && call.url.endsWith("/customers"),
      ),
    ).toBe(false);
  });

  it("devolve erro claro sem loop quando a retentativa também falha", async () => {
    let subscriptionAttempts = 0;
    let customerCreations = 0;
    const fetchFn = (async (url: string) => {
      const respond = (status: number, body: Record<string, unknown>) => ({
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
      });
      if (url.endsWith("/customers/cus_removido")) {
        return respond(404, {
          errors: [{ description: "Cliente não encontrado." }],
        });
      }
      if (url.endsWith("/customers")) {
        customerCreations += 1;
        return respond(200, { id: "cus_novo" });
      }
      if (url.endsWith("/subscriptions")) {
        subscriptionAttempts += 1;
        return respond(400, {
          errors: [{ description: "Valor da cobrança inválido." }],
        });
      }
      return respond(200, {});
    }) as unknown as typeof fetch;
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    await expect(
      gateway.createCheckoutSession({
        customerId: "cus_removido",
        customer: customerData(),
        value: 35,
        nutricionistaId: "nutri-1",
        metodo: "pix",
      }),
    ).rejects.toThrow("Pagamento: Valor da cobrança inválido.");
    expect(customerCreations).toBe(1);
    expect(subscriptionAttempts).toBe(1);
  });
});

describe("asaasGateway — portal e leitura", () => {
  it("devolve o link da cobrança aberta mais antiga, não o da mais recente", async () => {
    // A do próximo ciclo já foi gerada (pendente) e a vencida
    // continua aberta: pagar a mais recente não quitaria o atraso.
    const { calls, fetchFn } = fetchStub({
      "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123/payments": {
        data: [
          {
            id: "pay_vencida",
            status: "OVERDUE",
            dueDate: "2026-01-09",
            value: 35,
            invoiceUrl: "https://asaas.com/fatura/vencida",
          },
          {
            id: "pay_proxima",
            status: "PENDING",
            dueDate: "2026-02-09",
            value: 35,
            invoiceUrl: "https://asaas.com/fatura/proxima",
          },
        ],
      },
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    const result = await gateway.createPortalSession({
      subscriptionId: "sub_123",
    });

    expect(result.url).toBe("https://asaas.com/fatura/vencida");
    expect(calls[0]!.url).toBe(
      "https://api-sandbox.asaas.com/v3/subscriptions/sub_123/payments",
    );
  });

  it("sem cobrança aberta, devolve o link da fatura mais recente", async () => {
    const { fetchFn } = fetchStub({
      "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123/payments": {
        data: [
          {
            id: "pay_antiga",
            status: "RECEIVED",
            dueDate: "2026-01-09",
            value: 35,
            invoiceUrl: "https://asaas.com/fatura/antiga",
          },
          {
            id: "pay_atual",
            status: "RECEIVED",
            dueDate: "2026-02-09",
            value: 35,
            invoiceUrl: "https://asaas.com/fatura/atual",
          },
        ],
      },
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    const result = await gateway.createPortalSession({
      subscriptionId: "sub_123",
    });

    expect(result.url).toBe("https://asaas.com/fatura/atual");
  });

  it("lê a assinatura com status, vencimento e valor", async () => {
    const { fetchFn } = fetchStub({
      "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123":
        subscriptionPayload({ status: "OVERDUE" }),
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    const subscription = await gateway.getSubscription("sub_123");

    expect(subscription).toEqual({
      id: "sub_123",
      status: "OVERDUE",
      customerId: "cus_123",
      nextDueDate: new Date("2026-02-09T00:00:00.000Z"),
      value: 35,
    });
  });

  it("devolve null quando a assinatura não existe (404)", async () => {
    const { fetchFn } = fetchStub(
      {
        "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_ausente": {
          errors: [{ description: "Não encontrado." }],
        },
      },
      404,
    );
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    await expect(
      gateway.getSubscription("sub_ausente"),
    ).resolves.toBeNull();
  });

  it("troca a forma de pagamento da assinatura com PUT", async () => {
    const { calls, fetchFn } = fetchStub({
      "PUT https://api-sandbox.asaas.com/v3/subscriptions/sub_123": {},
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    await gateway.updateBillingType({
      subscriptionId: "sub_123",
      billingType: "CREDIT_CARD",
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.init.method).toBe("PUT");
    expect(calls[0]!.url).toBe(
      "https://api-sandbox.asaas.com/v3/subscriptions/sub_123",
    );
    // updatePendingPayments: a troca também vale para a cobrança já
    // gerada e pendente (a do próximo ciclo nasce com antecedência).
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      billingType: "CREDIT_CARD",
      updatePendingPayments: true,
    });
  });
});

describe("asaasGateway — verificação do webhook", () => {
  it("aceita o token correto", () => {
    const gateway = createAsaasHttpGateway(config(), fetchStub({}).fetchFn);
    expect(gateway.verifyWebhookToken(WEBHOOK_TOKEN)).toBe(true);
  });

  it("rejeita token errado, ausente ou sem token configurado", () => {
    const gateway = createAsaasHttpGateway(config(), fetchStub({}).fetchFn);
    const unconfigured = createAsaasHttpGateway(
      config({ webhookToken: undefined }),
      fetchStub({}).fetchFn,
    );
    expect(gateway.verifyWebhookToken("outro-token")).toBe(false);
    expect(gateway.verifyWebhookToken(undefined)).toBe(false);
    expect(unconfigured.verifyWebhookToken(WEBHOOK_TOKEN)).toBe(false);
  });
});

describe("asaasGateway — cancelar assinatura (deletar conta)", () => {
  it("faz DELETE na assinatura", async () => {
    const { calls, fetchFn } = fetchStub({
      "DELETE https://api-sandbox.asaas.com/v3/subscriptions/sub_123": {
        deleted: true,
      },
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);
    await gateway.cancelSubscription({ subscriptionId: "sub_123" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.init.method).toBe("DELETE");
  });

  it("404 conta como já cancelada", async () => {
    const { fetchFn } = fetchStub({}, 404);
    const gateway = createAsaasHttpGateway(config(), fetchFn);
    await expect(
      gateway.cancelSubscription({ subscriptionId: "sub_123" }),
    ).resolves.toBeUndefined();
  });

  it("erro do gateway vira exceção", async () => {
    const { fetchFn } = fetchStub({}, 500);
    const gateway = createAsaasHttpGateway(config(), fetchFn);
    await expect(
      gateway.cancelSubscription({ subscriptionId: "sub_123" }),
    ).rejects.toThrow();
  });
});

describe("asaasGateway — User-Agent", () => {
  it("identifica o SalgaApp em todas as chamadas ao Asaas", async () => {
    const { calls, fetchFn } = fetchStub({
      "POST https://api-sandbox.asaas.com/v3/customers": { id: "cus_123" },
      "POST https://api-sandbox.asaas.com/v3/subscriptions":
        subscriptionPayload(),
      "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123/payments":
        paymentsPayload(["https://asaas.com/fatura/abc"]),
      "GET https://api-sandbox.asaas.com/v3/subscriptions/sub_123":
        subscriptionPayload(),
      "PUT https://api-sandbox.asaas.com/v3/subscriptions/sub_123": {},
      "DELETE https://api-sandbox.asaas.com/v3/subscriptions/sub_123": {
        deleted: true,
      },
    });
    const gateway = createAsaasHttpGateway(config(), fetchFn);

    await gateway.createCheckoutSession({
      customerId: null,
      customer: customerData(),
      value: 35,
      nutricionistaId: "nutri-1",
      metodo: "pix",
    });
    await gateway.createPortalSession({ subscriptionId: "sub_123" });
    await gateway.getSubscription("sub_123");
    await gateway.updateBillingType({
      subscriptionId: "sub_123",
      billingType: "CREDIT_CARD",
    });
    await gateway.cancelSubscription({ subscriptionId: "sub_123" });

    // Checkout (3) + portal + leitura + troca de forma + cancelamento.
    expect(calls).toHaveLength(7);
    for (const call of calls) {
      const headers = call.init.headers as Record<string, string>;
      expect(headers["User-Agent"]).toBe(ASAAS_USER_AGENT);
      expect(headers["User-Agent"]).toContain("SalgaApp");
      expect(headers.access_token).toBe(API_KEY);
    }
  });
});
