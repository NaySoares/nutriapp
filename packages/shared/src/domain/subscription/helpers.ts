import type {
  FormaPagamentoAssinatura,
  StatusAssinatura,
  StatusCobrancaAssinatura,
  TipoPlanoAssinatura,
} from "./types.js";

/**
 * Mapeia o status da assinatura no gateway para o status exibido no
 * SalgaApp. Sem assinatura, a API devolve `sem_plano` (não há linha em
 * `assinaturas`); aqui só entram os status que o gateway de fato devolve
 * para assinaturas (`ACTIVE`, `INACTIVE`, `EXPIRED`, `OVERDUE`).
 */
export function mapAsaasStatus(status: string): StatusAssinatura {
  switch (status) {
    case "ACTIVE":
      return "ativa";
    case "OVERDUE":
      return "inadimplente";
    case "INACTIVE":
    case "EXPIRED":
      return "cancelada";
    default:
      return "sem_plano";
  }
}

/**
 * Mapeia o status de uma cobrança do gateway para o status persistido.
 * Recebido/confirmado (inclusive em dinheiro e via régua de cobrança)
 * vira `paga`; vencido vira `vencida`; reembolsado ou em contestação
 * vira `cancelada`; o resto (pendente, aguardando análise de risco)
 * vira `pendente`.
 */
export function mapAsaasPaymentStatus(
  status: string,
): StatusCobrancaAssinatura {
  switch (status) {
    case "RECEIVED":
    case "CONFIRMED":
    case "RECEIVED_IN_CASH":
    case "DUNNING_RECEIVED":
      return "paga";
    case "OVERDUE":
      return "vencida";
    case "REFUNDED":
    case "CHARGEBACK_REQUESTED":
    case "CHARGEBACK_DISPUTE":
    case "AWAITING_CHARGEBACK_REVERSAL":
      return "cancelada";
    default:
      return "pendente";
  }
}

/**
 * Mapeia a forma de pagamento de uma cobrança do gateway (`PIX`,
 * `BOLETO`, `CREDIT_CARD`, ...) para a forma exibida na aba. Boleto
 * não é forma de assinatura (a assinatura é Pix ou cartão); devolve
 * null para ele e para valores desconhecidos.
 */
export function mapAsaasBillingType(
  billingType: string | null | undefined,
): FormaPagamentoAssinatura | null {
  switch (billingType) {
    case "PIX":
      return "pix";
    case "CREDIT_CARD":
      return "cartao";
    default:
      return null;
  }
}

/**
 * Status efetivo de uma assinatura guardada: um teste cujo fim já
 * passou não é mais um teste — o usuário volta a ser `sem_plano`
 * (mesmo comportamento de quem nunca assinou: aviso na sidebar, sem
 * bloqueio de login — ver docs/decisoes.md). O status gravado continua
 * `teste` e `trialFimEm` continua guardado, para a aba mostrar quando
 * o teste terminou. VIP nunca expira por aqui.
 */
export function statusAssinaturaEfetivo(
  status: StatusAssinatura,
  trialFimEm: Date | null,
  agora = new Date(),
): StatusAssinatura {
  if (status === "teste" && trialFimEm !== null && trialFimEm < agora) {
    return "sem_plano";
  }
  return status;
}

/** Tipo do plano a partir do status efetivo (null sem assinatura). */
export function tipoPlanoDeStatus(
  status: StatusAssinatura,
): TipoPlanoAssinatura | null {
  switch (status) {
    case "vip":
      return "vip";
    case "teste":
      return "teste";
    case "ativa":
    case "inadimplente":
    case "cancelada":
      return "assinatura";
    default:
      return null;
  }
}
