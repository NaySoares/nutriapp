import type { FormaPagamentoAssinatura } from "@salgaapp/shared";
import type { EmailTransacionalMontado } from "./email.js";
import { montarEmailTemplate } from "./emailTemplate.js";

/**
 * Montagem dos e-mails transacionais da assinatura (cobrança gerada,
 * pagamento confirmado, cobrança vencida, cancelamento, fim de teste
 * e fim de tolerância), na moldura padrão do template (marca
 * "SalgaApp" em texto, rodapé com motivo e suporte). Quem dispara —
 * com idempotência e reenvio — é o subscriptionEmailService.ts.
 *
 * Nenhum e-mail traz link de pagamento: o botão leva para a aba Plano
 * dentro do sistema e o texto orienta entrar pelo endereço de
 * sempre. Link de "pague aqui" em e-mail treina clique inseguro —
 * mesma linha do rodapé do plano alimentar (sem botão de denúncia).
 */

/** Dias de tolerância depois do vencimento antes do somente-leitura. */
export const DIAS_TOLERANCIA_ASSINATURA = 7;

/** Caminho da aba Plano (Configurações) dentro do sistema. */
export const CAMINHO_ABA_PLANO = "/app/configuracoes?aba=Plano";

export type DadosCobrancaEmail = {
  nome: string;
  valor: number;
  vencimento: Date;
  formaPagamento: FormaPagamentoAssinatura | null;
};

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? "";
}

function formatarValor(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/**
 * Data em pt-BR sem deslocar o dia: vencimento é data pura (gravada
 * à meia-noite UTC), então a formatação é em UTC para o dia exibido
 * ser o dia do vencimento em qualquer fuso do servidor.
 */
function formatarData(data: Date): string {
  return data.toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

function rotuloFormaPagamento(
  forma: FormaPagamentoAssinatura | null,
): string | null {
  switch (forma) {
    case "pix":
      return "Pix";
    case "cartao":
      return "cartão de crédito";
    case "boleto":
      return "boleto";
    default:
      return null;
  }
}

function linhaFormaPagamento(
  forma: FormaPagamentoAssinatura | null,
): string {
  const rotulo = rotuloFormaPagamento(forma);
  return rotulo ? ` Forma de pagamento: ${rotulo}.` : "";
}

const AVISO_SEM_LINK_DE_PAGAMENTO =
  "O SalgaApp não pede pagamento por link de e-mail. Para conferir ou pagar, entre no sistema pelo endereço que você já usa e abra Configurações > Plano.";

function montar(input: {
  titulo: string;
  preheader: string;
  paragrafos: string[];
  paragrafosFinais?: string[];
  motivo: string;
  planoLink: string;
  suporte: string;
  subject: string;
}): EmailTransacionalMontado {
  const { html, texto } = montarEmailTemplate({
    titulo: input.titulo,
    preheader: input.preheader,
    paragrafos: input.paragrafos,
    acao: { rotulo: "Abrir o SalgaApp", url: input.planoLink },
    paragrafosFinais: [
      ...(input.paragrafosFinais ?? []),
      AVISO_SEM_LINK_DE_PAGAMENTO,
    ],
    motivo: input.motivo,
    suporte: input.suporte,
  });
  return { subject: input.subject, text: texto, html };
}

/** Cobrança do ciclo gerada no gateway (PAYMENT_CREATED). */
export function montarEmailCobrancaGerada(
  dados: DadosCobrancaEmail,
  planoLink: string,
  suporte: string,
): EmailTransacionalMontado {
  const valor = formatarValor(dados.valor);
  const vencimento = formatarData(dados.vencimento);
  return montar({
    titulo: "Nova cobrança da sua assinatura",
    preheader: `Cobrança de ${valor} com vencimento em ${vencimento}.`,
    paragrafos: [
      `Olá, ${primeiroNome(dados.nome)}! Uma nova cobrança da sua assinatura do SalgaApp foi gerada: ${valor}, com vencimento em ${vencimento}.${linhaFormaPagamento(dados.formaPagamento)}`,
      dados.formaPagamento === "cartao"
        ? "A cobrança é feita no cartão cadastrado. Você pode conferir os detalhes na aba Plano, dentro do sistema."
        : "Para pagar, entre no sistema e abra Configurações > Plano — lá está a cobrança deste ciclo.",
    ],
    motivo:
      "Você recebeu este e-mail porque uma cobrança da sua assinatura do SalgaApp foi gerada.",
    planoLink,
    suporte,
    subject: "Nova cobrança da sua assinatura — SalgaApp",
  });
}

/** Pagamento da cobrança confirmado (PAYMENT_CONFIRMED/RECEIVED). */
export function montarEmailPagamentoConfirmado(
  dados: DadosCobrancaEmail & { pagoEm: Date | null },
  planoLink: string,
  suporte: string,
): EmailTransacionalMontado {
  const valor = formatarValor(dados.valor);
  const quando = dados.pagoEm
    ? ` em ${formatarData(dados.pagoEm)}`
    : "";
  return montar({
    titulo: "Pagamento confirmado",
    preheader: `Recebemos o pagamento de ${valor} da sua assinatura.`,
    paragrafos: [
      `Olá, ${primeiroNome(dados.nome)}! O pagamento de ${valor} da sua assinatura do SalgaApp foi confirmado${quando}.${linhaFormaPagamento(dados.formaPagamento)}`,
      "Sua assinatura segue ativa. O histórico de cobranças fica em Configurações > Plano, dentro do sistema.",
    ],
    motivo:
      "Você recebeu este e-mail porque o pagamento da sua assinatura do SalgaApp foi confirmado.",
    planoLink,
    suporte,
    subject: "Pagamento confirmado — SalgaApp",
  });
}

/** Cobrança vencida sem pagamento (PAYMENT_OVERDUE). */
export function montarEmailCobrancaVencida(
  dados: DadosCobrancaEmail,
  planoLink: string,
  suporte: string,
): EmailTransacionalMontado {
  const valor = formatarValor(dados.valor);
  const vencimento = formatarData(dados.vencimento);
  const fimTolerancia = new Date(
    dados.vencimento.getTime() +
      DIAS_TOLERANCIA_ASSINATURA * 24 * 60 * 60 * 1000,
  );
  return montar({
    titulo: "Cobrança da assinatura vencida",
    preheader: `A cobrança de ${valor} venceu em ${vencimento} e ainda não foi paga.`,
    paragrafos: [
      `Olá, ${primeiroNome(dados.nome)}! A cobrança de ${valor} da sua assinatura do SalgaApp venceu em ${vencimento} e ainda não consta como paga.${linhaFormaPagamento(dados.formaPagamento)}`,
      `Você tem ${DIAS_TOLERANCIA_ASSINATURA} dias de tolerância, até ${formatarData(fimTolerancia)}, para regularizar sem perder o acesso completo. Para pagar, entre no sistema e abra Configurações > Plano.`,
      "Se você já pagou, desconsidere este aviso — a confirmação pode levar um tempo para aparecer.",
    ],
    motivo:
      "Você recebeu este e-mail porque uma cobrança da sua assinatura do SalgaApp venceu sem pagamento.",
    planoLink,
    suporte,
    subject: "Cobrança da assinatura vencida — SalgaApp",
  });
}

export type DadosCancelamentoEmail = {
  nome: string;
  /** Fim do período já pago, quando o acesso continua até lá. */
  periodoPagoAte: Date | null;
  /** Cancelamento é a revogação de um acesso VIP pelo administrador. */
  vip: boolean;
};

/**
 * Assinatura cancelada: pelo gateway (SUBSCRIPTION_DELETED e afins),
 * pelo administrador ou pela revogação do VIP. O motivo interno do
 * cancelamento não vai no e-mail.
 */
export function montarEmailAssinaturaCancelada(
  dados: DadosCancelamentoEmail,
  planoLink: string,
  suporte: string,
): EmailTransacionalMontado {
  // Quem chama só passa `periodoPagoAte` quando o período ainda está
  // vigente; aqui é só exibição.
  const periodo = dados.periodoPagoAte
    ? ` O período já pago continua valendo até ${formatarData(dados.periodoPagoAte)}; depois disso, a conta fica somente para conferência até você assinar de novo.`
    : "";
  const paragrafo = dados.vip
    ? `Olá, ${primeiroNome(dados.nome)}! Seu acesso VIP ao SalgaApp foi encerrado por um administrador. Para continuar usando o sistema sem interrupção, assine o plano em Configurações > Plano.`
    : `Olá, ${primeiroNome(dados.nome)}! Sua assinatura do SalgaApp foi cancelada e não haverá novas cobranças.${periodo}`;
  return montar({
    titulo: dados.vip
      ? "Seu acesso VIP foi encerrado"
      : "Sua assinatura foi cancelada",
    preheader: dados.vip
      ? "Seu acesso VIP ao SalgaApp foi encerrado."
      : "Sua assinatura do SalgaApp foi cancelada e não haverá novas cobranças.",
    paragrafos: [
      paragrafo,
      "Se isso não era o esperado, fale com o suporte respondendo este e-mail.",
    ],
    motivo: dados.vip
      ? "Você recebeu este e-mail porque seu acesso VIP ao SalgaApp foi encerrado."
      : "Você recebeu este e-mail porque sua assinatura do SalgaApp foi cancelada.",
    planoLink,
    suporte,
    subject: dados.vip
      ? "Seu acesso VIP ao SalgaApp foi encerrado"
      : "Sua assinatura do SalgaApp foi cancelada",
  });
}

/** Teste gratuito terminou sem assinatura (varredura do agendador). */
export function montarEmailFimTeste(
  dados: { nome: string; trialFimEm: Date },
  planoLink: string,
  suporte: string,
): EmailTransacionalMontado {
  const fim = formatarData(dados.trialFimEm);
  return montar({
    titulo: "Seu teste gratuito terminou",
    preheader: `O teste gratuito do SalgaApp terminou em ${fim}.`,
    paragrafos: [
      `Olá, ${primeiroNome(dados.nome)}! Seu teste gratuito do SalgaApp terminou em ${fim}.`,
      "Para continuar usando tudo — pacientes, medições, planos alimentares, agenda e financeiro — assine o plano único em Configurações > Plano, dentro do sistema. Seus dados continuam guardados.",
    ],
    motivo:
      "Você recebeu este e-mail porque o teste gratuito da sua conta no SalgaApp terminou.",
    planoLink,
    suporte,
    subject: "Seu teste gratuito do SalgaApp terminou",
  });
}

/**
 * Tolerância de 7 dias depois do vencimento terminou sem pagamento
 * (varredura do agendador sobre a cobrança vencida).
 */
export function montarEmailFimTolerancia(
  dados: DadosCobrancaEmail,
  planoLink: string,
  suporte: string,
): EmailTransacionalMontado {
  const valor = formatarValor(dados.valor);
  const vencimento = formatarData(dados.vencimento);
  return montar({
    titulo: "O prazo de tolerância da assinatura terminou",
    preheader: `A cobrança de ${valor} segue em aberto desde ${vencimento}.`,
    paragrafos: [
      `Olá, ${primeiroNome(dados.nome)}! A cobrança de ${valor} da sua assinatura do SalgaApp, vencida em ${vencimento}, continua em aberto e o prazo de tolerância de ${DIAS_TOLERANCIA_ASSINATURA} dias terminou.`,
      "Até regularizar, sua conta fica somente para conferência dos dados. Para pagar e voltar ao acesso completo, entre no sistema e abra Configurações > Plano. Seus dados continuam guardados.",
      "Se você já pagou, desconsidere este aviso — a confirmação pode levar um tempo para aparecer.",
    ],
    motivo:
      "Você recebeu este e-mail porque o prazo de tolerância da sua assinatura do SalgaApp terminou sem pagamento.",
    planoLink,
    suporte,
    subject: "O prazo de tolerância da sua assinatura terminou — SalgaApp",
  });
}
