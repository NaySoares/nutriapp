import { describe, expect, it } from "vitest";
import {
  montarEmailAssinaturaCancelada,
  montarEmailCobrancaGerada,
  montarEmailCobrancaVencida,
  montarEmailFimTeste,
  montarEmailFimTolerancia,
  montarEmailPagamentoConfirmado,
} from "./subscriptionEmails.js";

const LINK = "https://salgaapp.example/app/configuracoes?aba=Plano";
const SUPORTE = "suporte@axioslab.com.br";
const COBRANCA = {
  nome: "Marina Duarte",
  valor: 35,
  vencimento: new Date("2026-01-09T00:00:00.000Z"),
  formaPagamento: "pix" as const,
};

describe("e-mails de assinatura (montagem)", () => {
  it("cobrança gerada: valor, vencimento, forma e botão para a aba Plano", () => {
    const email = montarEmailCobrancaGerada(COBRANCA, LINK, SUPORTE);
    expect(email.subject).toBe(
      "Nova cobrança da sua assinatura — SalgaApp",
    );
    expect(email.text).toContain("Olá, Marina!");
    expect(email.text).toContain("R$ 35,00");
    expect(email.text).toContain("09/01/2026");
    expect(email.text).toContain("Forma de pagamento: Pix.");
    expect(email.html).toContain(LINK);
    expect(email.html).toContain("SalgaApp");
    expect(email.text).toContain(SUPORTE);
  });

  it("nenhum e-mail traz link de pagamento nem pede clique para pagar", () => {
    const emails = [
      montarEmailCobrancaGerada(COBRANCA, LINK, SUPORTE),
      montarEmailPagamentoConfirmado(
        { ...COBRANCA, pagoEm: new Date("2026-01-09T10:00:00.000Z") },
        LINK,
        SUPORTE,
      ),
      montarEmailCobrancaVencida(COBRANCA, LINK, SUPORTE),
      montarEmailAssinaturaCancelada(
        { nome: "Marina Duarte", periodoPagoAte: null, vip: false },
        LINK,
        SUPORTE,
      ),
      montarEmailFimTeste(
        {
          nome: "Marina Duarte",
          trialFimEm: new Date("2026-01-20T00:00:00.000Z"),
        },
        LINK,
        SUPORTE,
      ),
      montarEmailFimTolerancia(COBRANCA, LINK, SUPORTE),
    ];
    for (const email of emails) {
      expect(email.text).toContain(
        "O SalgaApp não pede pagamento por link de e-mail.",
      );
      expect(email.text).toContain("Configurações > Plano");
      expect(email.html).not.toContain("asaas");
      expect(email.text.toLowerCase()).not.toContain("clique aqui");
    }
  });

  it("pagamento confirmado: valor, data e forma", () => {
    const email = montarEmailPagamentoConfirmado(
      {
        ...COBRANCA,
        formaPagamento: "cartao",
        pagoEm: new Date("2026-01-09T10:00:00.000Z"),
      },
      LINK,
      SUPORTE,
    );
    expect(email.subject).toBe("Pagamento confirmado — SalgaApp");
    expect(email.text).toContain("foi confirmado em 09/01/2026");
    expect(email.text).toContain("cartão de crédito");
    expect(email.text).toContain("assinatura segue ativa");
  });

  it("cobrança vencida: avisa a tolerância de 7 dias com a data final", () => {
    const email = montarEmailCobrancaVencida(COBRANCA, LINK, SUPORTE);
    expect(email.subject).toBe("Cobrança da assinatura vencida — SalgaApp");
    expect(email.text).toContain("venceu em 09/01/2026");
    expect(email.text).toContain("7 dias de tolerância, até 16/01/2026");
    expect(email.text).toContain("Se você já pagou, desconsidere");
  });

  it("cancelamento com período pago vigente mostra até quando vale", () => {
    const email = montarEmailAssinaturaCancelada(
      {
        nome: "Marina Duarte",
        periodoPagoAte: new Date("2026-02-09T00:00:00.000Z"),
        vip: false,
      },
      LINK,
      SUPORTE,
    );
    expect(email.subject).toBe("Sua assinatura do SalgaApp foi cancelada");
    expect(email.text).toContain("não haverá novas cobranças");
    expect(email.text).toContain(
      "período já pago continua valendo até 09/02/2026",
    );
  });

  it("revogação de VIP tem texto próprio, sem falar de cobrança", () => {
    const email = montarEmailAssinaturaCancelada(
      { nome: "Marina Duarte", periodoPagoAte: null, vip: true },
      LINK,
      SUPORTE,
    );
    expect(email.subject).toBe("Seu acesso VIP ao SalgaApp foi encerrado");
    expect(email.text).toContain("acesso VIP");
    expect(email.text).not.toContain("novas cobranças");
  });

  it("fim de teste: data do fim e convite para assinar", () => {
    const email = montarEmailFimTeste(
      {
        nome: "Marina Duarte",
        trialFimEm: new Date("2026-01-20T00:00:00.000Z"),
      },
      LINK,
      SUPORTE,
    );
    expect(email.subject).toBe("Seu teste gratuito do SalgaApp terminou");
    expect(email.text).toContain("terminou em 20/01/2026");
    expect(email.text).toContain("Seus dados continuam guardados");
  });

  it("fim de tolerância: cobrança em aberto e somente conferência", () => {
    const email = montarEmailFimTolerancia(COBRANCA, LINK, SUPORTE);
    expect(email.subject).toBe(
      "O prazo de tolerância da sua assinatura terminou — SalgaApp",
    );
    expect(email.text).toContain("vencida em 09/01/2026");
    expect(email.text).toContain("somente para conferência");
  });

  it("escapa HTML do nome no corpo", () => {
    const email = montarEmailCobrancaGerada(
      { ...COBRANCA, nome: "<script>alert(1)</script> Silva" },
      LINK,
      SUPORTE,
    );
    expect(email.html).not.toContain("<script>alert(1)</script>");
    expect(email.html).toContain("&lt;script&gt;");
  });
});
