/**
 * Estado da assinatura nos fluxos de deletar/restaurar conta (ver
 * docs/decisoes.md). Funções puras, separadas do serviço para os
 * testes cobrirem cada transição sem banco nem gateway.
 *
 * Regras decididas com o usuário em 2026-12-15:
 * - Deletar cancela a RENOVAÇÃO (gateway + `cancelAtPeriodEnd`), sem
 *   reembolso: o período já pago continua valendo até o fim. VIP
 *   encerra na hora (não há período pago); teste expira sozinho.
 * - Restaurar não reativa a renovação nem ganha novo teste gratuito:
 *   período pago ainda vigente = acesso normal até o fim; vencida,
 *   cancelada ou sem assinatura = somente-leitura até assinar.
 * - A somente-leitura vale SÓ para a conta restaurada/reiniciada sem
 *   assinatura vigente (`restauradaEm` não nulo). É uma antecipação
 *   do item 6 (imposição de assinatura) restrita a este estado: os
 *   demais usuários continuam sem bloqueio por assinatura.
 */

export type AssinaturaEstadoRow = {
  status: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
  currentPeriodEnd: Date | null;
  trialFimEm: Date | null;
  cancelAtPeriodEnd: boolean;
} | null;

/** Atualização parcial da linha de assinatura numa transição. */
export type AssinaturaEstadoUpdate = {
  status?: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
  cancelAtPeriodEnd?: boolean;
  cancelamentoMotivo?: string | null;
  asaasSubscriptionId?: string | null;
  currentPeriodEnd?: Date | null;
  trialInicioEm?: Date | null;
  trialFimEm?: Date | null;
  proximaFormaPagamento?: "pix" | "cartao" | "boleto" | null;
};

export const MOTIVO_CONTA_DELETADA =
  "Conta excluída pelo usuário — renovação cancelada, sem reembolso";
export const MOTIVO_CONTA_REINICIADA =
  "Conta reiniciada pelo usuário (começar do zero) — sem novo teste gratuito";

/**
 * Assinatura vigente para uso normal: VIP, teste dentro do prazo ou
 * paga ativa com período ainda não vencido. Inadimplente não é
 * vigente (comportamento de somente-leitura, como o da conta
 * restaurada expirada); ativa com renovação cancelada continua
 * vigente até o fim do período pago.
 */
export function assinaturaVigente(
  row: AssinaturaEstadoRow,
  agora = new Date(),
): boolean {
  if (!row) return false;
  switch (row.status) {
    case "vip":
      return true;
    case "teste":
      return row.trialFimEm !== null && row.trialFimEm > agora;
    case "ativa":
      return row.currentPeriodEnd === null || row.currentPeriodEnd > agora;
    default:
      return false;
  }
}

/**
 * Somente-leitura da conta restaurada/reiniciada: só quando a conta
 * passou pela restauração (`restauradaEm`) e a assinatura não está
 * vigente. Conta comum com assinatura expirada NÃO entra aqui — a
 * imposição geral é o item 6 da categoria pagamento.
 */
export function somenteLeituraRestaurada(
  restauradaEm: Date | null | undefined,
  row: AssinaturaEstadoRow,
  agora = new Date(),
): boolean {
  if (!restauradaEm) return false;
  return !assinaturaVigente(row, agora);
}

/**
 * Transição ao deletar a conta. Devolve a atualização da linha (ou
 * null quando nada muda: sem assinatura, já cancelada ou em teste —
 * o teste expira sozinho e, se a conta voltar dentro do prazo, o
 * restante do teste continua valendo, sem prorrogação).
 */
export function estadoAssinaturaAoDeletar(
  row: AssinaturaEstadoRow,
): AssinaturaEstadoUpdate | null {
  if (!row) return null;
  if (row.status === "ativa" || row.status === "inadimplente") {
    // Renovação cancelada, período pago até o fim, sem reembolso. O
    // status fica como está até o período acabar (ou o webhook do
    // gateway marcar cancelada — a restauração trata os dois casos).
    return {
      cancelAtPeriodEnd: true,
      cancelamentoMotivo: MOTIVO_CONTA_DELETADA,
    };
  }
  if (row.status === "vip") {
    // VIP não tem período pago: encerra na exclusão e não volta na
    // restauração (quem concede VIP é o admin, de novo se quiser).
    return {
      status: "cancelada",
      cancelAtPeriodEnd: false,
      cancelamentoMotivo: MOTIVO_CONTA_DELETADA,
    };
  }
  return null;
}

/**
 * Transição ao restaurar a conta como estava. Nunca reativa a
 * renovação e nunca cria teste novo:
 * - período pago ainda vigente (inclusive se o webhook já marcou
 *   cancelada): volta a `ativa` só até o fim do período, com a
 *   renovação cancelada;
 * - teste ainda vigente: continua o mesmo teste, sem prorrogação;
 * - vencida/cancelada/teste expirado/VIP encerrado: `cancelada`
 *   (sem plano, somente-leitura até assinar);
 * - sem linha de assinatura: continua sem linha (sem plano).
 */
export function estadoAssinaturaAoRestaurar(
  row: AssinaturaEstadoRow,
  agora = new Date(),
): AssinaturaEstadoUpdate | null {
  if (!row) return null;
  const periodoPagoVigente =
    (row.status === "ativa" ||
      row.status === "inadimplente" ||
      row.status === "cancelada") &&
    row.currentPeriodEnd !== null &&
    row.currentPeriodEnd > agora &&
    // Cancelada pelo admin (sem cancelamento de renovação agendado)
    // não volta a ativa só porque o período não acabou.
    (row.status !== "cancelada" || row.cancelAtPeriodEnd);
  if (periodoPagoVigente) {
    return {
      status: "ativa",
      cancelAtPeriodEnd: true,
      cancelamentoMotivo: MOTIVO_CONTA_DELETADA,
    };
  }
  if (row.status === "teste" && row.trialFimEm !== null && row.trialFimEm > agora) {
    return null;
  }
  if (row.status === "vip") {
    // Não deveria existir (a exclusão encerra o VIP), mas se existir
    // não é reativado pela restauração.
    return {
      status: "cancelada",
      cancelAtPeriodEnd: false,
      cancelamentoMotivo: MOTIVO_CONTA_DELETADA,
    };
  }
  if (row.status === "cancelada" && !row.cancelAtPeriodEnd) return null;
  return {
    status: "cancelada",
    cancelAtPeriodEnd: false,
    cancelamentoMotivo: MOTIVO_CONTA_DELETADA,
  };
}

/**
 * Transição ao começar do zero: a conta nova nasce sem plano e sem
 * novo teste gratuito. O vínculo com a assinatura do gateway é
 * desfeito (o cliente do gateway é mantido para reuso/fiscal) e o
 * histórico de cobranças continua guardado.
 */
export function estadoAssinaturaAoReiniciar(
  row: AssinaturaEstadoRow,
): AssinaturaEstadoUpdate | null {
  if (!row) return null;
  return {
    status: "cancelada",
    cancelAtPeriodEnd: false,
    cancelamentoMotivo: MOTIVO_CONTA_REINICIADA,
    asaasSubscriptionId: null,
    currentPeriodEnd: null,
    trialInicioEm: null,
    trialFimEm: null,
    proximaFormaPagamento: null,
  };
}
