import { describe, expect, it, vi } from "vitest";
import type { SendEmailInput } from "../email.js";
import type { ChargeRow } from "../repositories/chargeRepository.js";
import type { SubscriptionRow } from "../repositories/subscriptionRepository.js";
import type {
  EmailAssinaturaCreate,
  EmailAssinaturaRow,
  SubscriptionEmailRepository,
} from "../repositories/subscriptionEmailRepository.js";
import { createSubscriptionEmailService } from "./subscriptionEmailService.js";

const OWNER_ID = "owner-id";
const AGORA = new Date("2026-01-20T12:00:00.000Z");

/** Repositório em memória com a mesma semântica do real. */
function emailsMock() {
  const rows: EmailAssinaturaRow[] = [];
  let seq = 0;
  const repo: SubscriptionEmailRepository = {
    registrarSeNovo: async (data: EmailAssinaturaCreate) => {
      const existente = rows.find((row) => row.chave === data.chave);
      if (existente) return existente;
      seq += 1;
      const row: EmailAssinaturaRow = {
        id: `email-${seq}`,
        nutricionistaId: data.nutricionistaId,
        tipo: data.tipo,
        chave: data.chave,
        assunto: data.assunto,
        texto: data.texto,
        html: data.html,
        tentativaEm: null,
        enviadoEm: null,
        criadoEm: new Date(),
      };
      rows.push(row);
      return row;
    },
    reivindicarEnvio: async (id, agora, expiradaAntesDe) => {
      const row = rows.find((r) => r.id === id);
      if (!row || row.enviadoEm) return false;
      if (row.tentativaEm && row.tentativaEm >= expiradaAntesDe) {
        return false;
      }
      row.tentativaEm = agora;
      return true;
    },
    marcarEnviado: async (id, enviadoEm) => {
      const row = rows.find((r) => r.id === id);
      if (!row) return;
      row.enviadoEm = enviadoEm;
      row.assunto = null;
      row.texto = null;
      row.html = null;
    },
    listarPendentes: async (desde) =>
      rows.filter((row) => !row.enviadoEm && row.criadoEm >= desde),
  };
  return { repo, rows };
}

function assinaturaRow(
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
    proximaFormaPagamento: "pix",
    criadoEm: new Date("2026-01-09T10:00:00.000Z"),
    atualizadoEm: new Date("2026-01-09T10:00:00.000Z"),
    ...overrides,
  };
}

function cobrancaRow(overrides: Partial<ChargeRow> = {}): ChargeRow {
  return {
    id: "cobranca-1",
    assinaturaId: "assinatura-1",
    asaasPaymentId: "pay_123",
    valor: 35,
    vencimento: new Date("2026-01-09T00:00:00.000Z"),
    formaPagamento: "pix",
    status: "vencida",
    pagoEm: null,
    ...overrides,
  };
}

function setup(
  overrides: {
    enviarEmail?: (input: SendEmailInput) => Promise<void>;
    emailConfigurado?: () => boolean;
    deletadoEm?: Date | null;
    assinaturas?: SubscriptionRow[];
    cobrancas?: ChargeRow[];
  } = {},
) {
  const { repo, rows } = emailsMock();
  const enviados: SendEmailInput[] = [];
  const logs: string[] = [];
  const service = createSubscriptionEmailService({
    emails: repo,
    nutritionists: {
      findProfile: async (id: string) =>
        id === OWNER_ID
          ? ({
              id: OWNER_ID,
              email: "marina@example.com",
              nome: "Marina Duarte",
              deletadoEm: overrides.deletadoEm ?? null,
            } as never)
          : null,
    },
    subscriptions: { findAll: async () => overrides.assinaturas ?? [] },
    cobrancas: { findAll: async () => overrides.cobrancas ?? [] },
    enviarEmail:
      overrides.enviarEmail ??
      (async (input) => {
        enviados.push(input);
      }),
    emailConfigurado: overrides.emailConfigurado ?? (() => true),
    urlApp: () => "https://salgaapp.example",
    log: { error: (message) => logs.push(message) },
  });
  return { service, rows, enviados, logs };
}

const COBRANCA = {
  nutricionistaId: OWNER_ID,
  asaasPaymentId: "pay_123",
  valor: 35,
  vencimento: new Date("2026-01-09T00:00:00.000Z"),
  formaPagamento: "pix" as const,
};

describe("subscriptionEmailService — disparo e idempotência", () => {
  it("envia a cobrança gerada e apaga o corpo guardado depois do envio", async () => {
    const { service, rows, enviados } = setup();
    await service.notificarCobrancaGerada(COBRANCA);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.to).toBe("marina@example.com");
    expect(enviados[0]!.subject).toContain("Nova cobrança");
    expect(enviados[0]!.text).toContain(
      "https://salgaapp.example/app/configuracoes?aba=Plano",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.enviadoEm).not.toBeNull();
    expect(rows[0]!.texto).toBeNull();
    expect(rows[0]!.html).toBeNull();
  });

  it("webhook repetido não duplica o e-mail", async () => {
    const { service, rows, enviados } = setup();
    await service.notificarCobrancaVencida(COBRANCA);
    await service.notificarCobrancaVencida(COBRANCA);
    await service.notificarCobrancaVencida(COBRANCA);
    expect(enviados).toHaveLength(1);
    expect(rows).toHaveLength(1);
  });

  it("pagamento confirmado repetido (CONFIRMED + RECEIVED) gera um e-mail só", async () => {
    const { service, enviados } = setup();
    const dados = { ...COBRANCA, pagoEm: new Date("2026-01-09T10:00:00.000Z") };
    await service.notificarPagamentoConfirmado(dados);
    await service.notificarPagamentoConfirmado(dados);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.subject).toContain("Pagamento confirmado");
  });

  it("cobranças diferentes geram e-mails diferentes", async () => {
    const { service, enviados } = setup();
    await service.notificarCobrancaGerada(COBRANCA);
    await service.notificarCobrancaGerada({
      ...COBRANCA,
      asaasPaymentId: "pay_456",
    });
    expect(enviados).toHaveLength(2);
  });

  it("falha do SES não lança, deixa pendente e a varredura reenvia", async () => {
    let falhar = true;
    const enviados: SendEmailInput[] = [];
    const { service, rows, logs } = setup({
      enviarEmail: async (input) => {
        if (falhar) throw new Error("SES fora do ar para marina@example.com");
        enviados.push(input);
      },
    });
    await expect(
      service.notificarPagamentoConfirmado({ ...COBRANCA, pagoEm: null }),
    ).resolves.toBeUndefined();
    expect(enviados).toHaveLength(0);
    expect(rows[0]!.enviadoEm).toBeNull();
    expect(rows[0]!.texto).not.toBeNull();
    // Log sem dado pessoal: nem destinatário, nem a mensagem crua.
    expect(logs.join(" ")).not.toContain("marina@example.com");

    falhar = false;
    // A reivindicação da tentativa que falhou expira em 10 minutos;
    // a varredura seguinte reenvia o pendente.
    const resultado = await service.varrerPrazos(
      new Date(Date.now() + 11 * 60 * 1000),
    );
    expect(resultado.reenviados).toBe(1);
    expect(enviados).toHaveLength(1);
    expect(rows[0]!.enviadoEm).not.toBeNull();
  });

  it("sem SES configurado não registra nem envia", async () => {
    const { service, rows, enviados } = setup({
      emailConfigurado: () => false,
    });
    await service.notificarCobrancaGerada(COBRANCA);
    expect(enviados).toHaveLength(0);
    expect(rows).toHaveLength(0);
  });

  it("conta deletada não recebe e-mail de assinatura", async () => {
    const { service, rows, enviados } = setup({
      deletadoEm: new Date("2026-01-15T00:00:00.000Z"),
    });
    await service.notificarAssinaturaCancelada({
      nutricionistaId: OWNER_ID,
      chave: "assinatura-cancelada:gateway:sub_123",
      periodoPagoAte: null,
      vip: false,
    });
    expect(enviados).toHaveLength(0);
    expect(rows).toHaveLength(0);
  });

  it("cancelamento repetido com a mesma chave não duplica", async () => {
    const { service, enviados } = setup();
    const dados = {
      nutricionistaId: OWNER_ID,
      chave: "assinatura-cancelada:gateway:sub_123",
      periodoPagoAte: new Date("2099-02-09T00:00:00.000Z"),
      vip: false,
    };
    await service.notificarAssinaturaCancelada(dados);
    await service.notificarAssinaturaCancelada(dados);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.text).toContain("09/02/2099");
  });
});

describe("subscriptionEmailService.varrerPrazos", () => {
  it("avisa o fim do teste dentro da janela, uma vez só", async () => {
    const { service, enviados } = setup({
      assinaturas: [
        assinaturaRow({
          status: "teste",
          trialInicioEm: new Date("2026-01-01T00:00:00.000Z"),
          trialFimEm: new Date("2026-01-16T00:00:00.000Z"),
        }),
      ],
    });
    await service.varrerPrazos(AGORA);
    await service.varrerPrazos(AGORA);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.subject).toContain("teste gratuito");
  });

  it("não avisa teste vencido há muito tempo (janela de 7 dias)", async () => {
    const { service, enviados } = setup({
      assinaturas: [
        assinaturaRow({
          status: "teste",
          trialFimEm: new Date("2025-11-01T00:00:00.000Z"),
        }),
      ],
    });
    await service.varrerPrazos(AGORA);
    expect(enviados).toHaveLength(0);
  });

  it("não avisa teste ainda vigente nem quem já assinou", async () => {
    const { service, enviados } = setup({
      assinaturas: [
        assinaturaRow({
          status: "teste",
          trialFimEm: new Date("2026-01-25T00:00:00.000Z"),
        }),
        assinaturaRow({ id: "assinatura-2", status: "ativa" }),
      ],
    });
    await service.varrerPrazos(AGORA);
    expect(enviados).toHaveLength(0);
  });

  it("avisa o fim da tolerância: vencida há 7 dias e inadimplente", async () => {
    const { service, enviados } = setup({
      assinaturas: [assinaturaRow({ status: "inadimplente" })],
      cobrancas: [
        cobrancaRow({ vencimento: new Date("2026-01-10T00:00:00.000Z") }),
      ],
    });
    // Vencimento 10/01 + 7 dias = 17/01; agora é 20/01.
    await service.varrerPrazos(AGORA);
    await service.varrerPrazos(AGORA);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.subject).toContain("tolerância");
  });

  it("não avisa fim de tolerância antes dos 7 dias, nem se já pagou ou cancelou", async () => {
    const dentroDaTolerancia = setup({
      assinaturas: [assinaturaRow({ status: "inadimplente" })],
      cobrancas: [
        cobrancaRow({ vencimento: new Date("2026-01-15T00:00:00.000Z") }),
      ],
    });
    await dentroDaTolerancia.service.varrerPrazos(AGORA);
    expect(dentroDaTolerancia.enviados).toHaveLength(0);

    const jaPagou = setup({
      assinaturas: [assinaturaRow({ status: "ativa" })],
      cobrancas: [cobrancaRow({ status: "paga" })],
    });
    await jaPagou.service.varrerPrazos(AGORA);
    expect(jaPagou.enviados).toHaveLength(0);

    const cancelou = setup({
      assinaturas: [assinaturaRow({ status: "cancelada" })],
      cobrancas: [cobrancaRow()],
    });
    await cancelou.service.varrerPrazos(AGORA);
    expect(cancelou.enviados).toHaveLength(0);
  });

  it("varredura sem SES configurado não faz nada", async () => {
    const { service, enviados } = setup({
      emailConfigurado: () => false,
      assinaturas: [
        assinaturaRow({
          status: "teste",
          trialFimEm: new Date("2026-01-16T00:00:00.000Z"),
        }),
      ],
    });
    const resultado = await service.varrerPrazos(AGORA);
    expect(resultado).toEqual({ reenviados: 0, avisos: 0 });
    expect(enviados).toHaveLength(0);
  });

  it("falha ao listar assinaturas não lança", async () => {
    const { repo } = emailsMock();
    const service = createSubscriptionEmailService({
      emails: repo,
      nutritionists: { findProfile: async () => null },
      subscriptions: {
        findAll: async () => {
          throw new Error("banco fora do ar");
        },
      },
      cobrancas: { findAll: async () => [] },
      enviarEmail: vi.fn(async () => undefined),
      emailConfigurado: () => true,
      urlApp: () => "https://salgaapp.example",
    });
    await expect(service.varrerPrazos(AGORA)).resolves.toEqual({
      reenviados: 0,
      avisos: 0,
    });
  });
});
