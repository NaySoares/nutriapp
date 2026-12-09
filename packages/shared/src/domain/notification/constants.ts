// Tipos de notificação dentro do sistema (header). O código é o valor
// gravado no banco (enum TipoNotificacao); o rótulo é o que a tela exibe.
// Só notificações dentro do sistema: sem envio por e-mail nem push.
export const NOTIFICATION_TYPES = [
  "falta",
  "retorno",
  "consulta",
  "pagamento",
] as const;

export type NotificationKind = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPE_LABELS: Record<NotificationKind, string> = {
  falta: "Falta",
  retorno: "Retorno vencendo",
  consulta: "Consulta amanhã",
  pagamento: "Pagamento pendente",
};
