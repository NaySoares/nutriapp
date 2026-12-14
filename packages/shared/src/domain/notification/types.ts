import type { z } from "zod";
import type {
  adminBroadcastCreateSchema,
  adminBroadcastSchema,
  notificationActionSchema,
  notificationListQuerySchema,
  notificationRecordSchema,
} from "./schemas.js";
import type { NotificationKind } from "./constants.js";

export type { NotificationKind };
export type { NotificationActionType } from "./constants.js";

export type NotificationAction = z.infer<typeof notificationActionSchema>;

export type NotificationRecord = z.infer<typeof notificationRecordSchema>;

export type NotificationListQuery = z.infer<
  typeof notificationListQuerySchema
>;

export type NotificationListData = {
  items: NotificationRecord[];
  page: number;
  pageSize: number;
  total: number;
  naoLidas: number;
};

// Entrada da criação interna (eventos do sistema e derivadas de leitura).
// `chave` é a chave de idempotência: a mesma chave nunca gera duas linhas
// (ex.: "consulta-vencida:<agendamentoId>:<data>").
export type NotificationCreateInput = {
  nutricionistaId: string;
  tipo: NotificationKind;
  titulo: string;
  mensagem: string;
  link?: string | null;
  agendamentoId?: string | null;
  pacienteId?: string | null;
  acoes?: NotificationAction[] | null;
  remetenteId?: string | null;
  loteId?: string | null;
  chave: string;
};

export type ListNotificationsResult =
  | { success: true; data: NotificationListData }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type MarkNotificationReadResult =
  | { success: true; data: NotificationRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type MarkAllNotificationsReadResult =
  | { success: true; data: { atualizadas: number } }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DeleteNotificationResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

// Exclusão de um aviso enviado pelo admin: apaga o lote inteiro (todas
// as cópias nos sinos dos destinatários). `removidas` é quantas linhas
// foram apagadas; `titulo` vai para o detalhe da auditoria.
export type DeleteBroadcastResult =
  | {
      success: true;
      data: { loteId: string; titulo: string; removidas: number };
    }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

// "Limpar lidas" do sino: apaga só as notificações já lidas do dono.
// As não lidas ficam — são trabalho pendente (ver docs/decisoes.md).
export type ClearReadNotificationsResult =
  | { success: true; data: { removidas: number } }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

// Central do admin (avisos para os nutricionistas).

export type AdminBroadcastCreateInput = z.infer<
  typeof adminBroadcastCreateSchema
>;

export type AdminBroadcast = z.infer<typeof adminBroadcastSchema>;

/** Apelido usado na tela de Administração ("avisos enviados"). */
export type AdminAviso = AdminBroadcast;

export type AdminBroadcastListData = {
  items: AdminBroadcast[];
  page: number;
  pageSize: number;
  total: number;
};

export type CreateBroadcastResult =
  | {
      success: true;
      data: { loteId: string; titulo: string; mensagem: string; total: number };
    }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type ListBroadcastsResult =
  | { success: true; data: AdminBroadcastListData }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type AdminEmailStatusResult =
  | { success: true; data: { configurado: boolean } }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };
