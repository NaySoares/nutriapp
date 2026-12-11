import type { StatusAssinatura } from "./types.js";

/**
 * Mapeia o status da assinatura no Asaas para o status exibido no
 * SalgaApp. Sem assinatura, a API devolve `sem_plano` (não há linha em
 * `assinaturas`); aqui só entram os status que o Asaas de fato devolve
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
