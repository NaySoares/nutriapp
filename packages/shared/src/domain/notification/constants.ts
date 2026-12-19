// Tipos de notificação dentro do sistema (header). O código é o valor
// gravado no banco (enum TipoNotificacao); o rótulo é o que a tela exibe.
// Só notificações dentro do sistema: sem push. O e-mail do admin é uma
// seção à parte, ainda sem envio (ver docs/decisoes.md).
//
// `falta` é legado: a notificação de falta não é mais gerada (a regra da
// consulta vencida, com a ação "marcar como falta", cobre o fluxo) — o
// valor fica no enum para as linhas já gravadas continuarem válidas.
export const NOTIFICATION_TYPES = [
  "falta",
  "retorno",
  "consulta",
  "pagamento",
  "consulta_vencida",
  "dados_faltando",
  "pagamento_vencido",
  "retorno_vencido",
  "aviso",
  // Mensagem nova do paciente no aplicativo (pacote 9): avisa a
  // nutricionista no sino, com link para a aba Mensagens da ficha.
  "mensagem_paciente",
] as const;

export type NotificationKind = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPE_LABELS: Record<NotificationKind, string> = {
  falta: "Falta",
  retorno: "Retorno amanhã",
  consulta: "Consulta amanhã",
  pagamento: "Pagamento pendente",
  consulta_vencida: "Consulta vencida",
  dados_faltando: "Dados incompletos",
  pagamento_vencido: "Pagamento vencido",
  retorno_vencido: "Retorno vencido",
  aviso: "Aviso",
  mensagem_paciente: "Mensagem do paciente",
};

/**
 * Tipos de ação que uma notificação pode carregar (botões no painel).
 *
 * - `link`: só navega (interno, ex.: `/app/agenda`, ou externo, ex.:
 *   `https://wa.me/<telefone>` e `tel:<telefone>`).
 * - `concluir_consulta` / `marcar_falta`: chamam `PATCH /appointments/:id`
 *   com o status correspondente; o `agendamentoId` da notificação diz qual
 *   consulta.
 */
export const NOTIFICATION_ACTION_TYPES = [
  "link",
  "concluir_consulta",
  "marcar_falta",
] as const;

export type NotificationActionType =
  (typeof NOTIFICATION_ACTION_TYPES)[number];
