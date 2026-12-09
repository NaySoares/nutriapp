import type { z } from "zod";
import type {
  notificationListQuerySchema,
  notificationRecordSchema,
} from "./schemas.js";
import type { NotificationKind } from "./constants.js";

export type { NotificationKind };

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
// (ex.: "falta:<agendamentoId>").
export type NotificationCreateInput = {
  nutricionistaId: string;
  tipo: NotificationKind;
  titulo: string;
  mensagem: string;
  link?: string | null;
  agendamentoId?: string | null;
  pacienteId?: string | null;
  chave: string;
};

export type ListNotificationsResult =
  | { success: true; data: NotificationListData }
  | { success: false; reason: "UNAUTHORIZED" };

export type MarkNotificationReadResult =
  | { success: true; data: NotificationRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" };

export type MarkAllNotificationsReadResult =
  | { success: true; data: { atualizadas: number } }
  | { success: false; reason: "UNAUTHORIZED" };

export type DeleteNotificationResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" };
