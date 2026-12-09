import { z } from "zod";
import { NOTIFICATION_TYPES } from "./constants.js";

export const notificationKindSchema = z.enum(NOTIFICATION_TYPES);

export const notificationRecordSchema = z.object({
  id: z.string().uuid(),
  nutricionistaId: z.string().uuid(),
  tipo: notificationKindSchema,
  titulo: z.string(),
  mensagem: z.string(),
  lida: z.boolean(),
  link: z.string().nullable(),
  agendamentoId: z.string().uuid().nullable(),
  pacienteId: z.string().uuid().nullable(),
  criadoEm: z.string().datetime({ offset: true }),
  atualizadoEm: z.string().datetime({ offset: true }),
});

// Filtros da listagem de notificações (query string de GET /notifications).
export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  lida: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  tipo: notificationKindSchema.optional(),
});

export const notificationIdSchema = z.string().uuid();

export const notificationListResponseSchema = z.object({
  notificacoes: z.object({
    items: z.array(notificationRecordSchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
    naoLidas: z.number().int(),
  }),
});
