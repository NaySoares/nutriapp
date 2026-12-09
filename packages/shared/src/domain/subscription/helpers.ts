import type { StatusAssinatura } from "./types.js";

/**
 * Mapeia o status da assinatura no Stripe para o status exibido no
 * SalgaApp. Sem assinatura, a API devolve `sem_plano` (não há linha em
 * `assinaturas`); aqui só entram os status que o Stripe de fato devolve.
 */
export function mapStripeStatus(status: string): StatusAssinatura {
  switch (status) {
    case "active":
      return "ativa";
    case "trialing":
      return "teste";
    case "past_due":
    case "incomplete":
    case "incomplete_expired":
      return "inadimplente";
    case "canceled":
    case "unpaid":
    case "paused":
      return "cancelada";
    default:
      return "sem_plano";
  }
}
