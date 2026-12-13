import { z } from "zod";
import { NOTIFICATION_ACTION_TYPES, NOTIFICATION_TYPES } from "./constants.js";

export const notificationKindSchema = z.enum(NOTIFICATION_TYPES);

export const notificationActionSchema = z.object({
  id: z.string().min(1).max(40),
  rotulo: z.string().min(1).max(40),
  tipo: z.enum(NOTIFICATION_ACTION_TYPES),
  /** Só para ações `link` (rota interna ou URL externa). */
  url: z.string().max(500).nullable().optional(),
});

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
  /** Botões de ação do painel (ex.: contato, concluir, remarcar, falta). */
  acoes: z.array(notificationActionSchema),
  /** Admin que enviou (só avisos); null nas geradas pelo sistema. */
  remetenteId: z.string().uuid().nullable(),
  /** Lote do envio (só avisos): as linhas de um envio compartilham o id. */
  loteId: z.string().nullable(),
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

// Criação de aviso pelo admin (central de notificações).
export const adminBroadcastCreateSchema = z.object({
  titulo: z.string().trim().min(1, "Informe o título.").max(120),
  mensagem: z.string().trim().min(1, "Informe a mensagem.").max(500),
  destino: z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("todos") }),
    z.object({
      tipo: z.literal("nutricionista"),
      nutricionistaId: z.string().uuid(),
    }),
  ]),
});

export const adminBroadcastListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminBroadcastDestinatarioSchema = z.object({
  nutricionistaId: z.string().uuid(),
  nome: z.string(),
  lida: z.boolean(),
});

export const adminBroadcastSchema = z.object({
  loteId: z.string(),
  titulo: z.string(),
  mensagem: z.string(),
  criadoEm: z.string().datetime({ offset: true }),
  total: z.number().int(),
  lidas: z.number().int(),
  // "Todos receberam": todo destinatário original leu a cópia ou a
  // apagou do próprio sino (ler ou apagar = recebeu o aviso). Inclui
  // os que já apagaram a cópia — sem isso o lote sumiria da lista
  // quando todos limpassem o sino e a tag nunca apareceria.
  todosReceberam: z.boolean(),
  destinatarios: z.array(adminBroadcastDestinatarioSchema),
});

export const adminBroadcastListResponseSchema = z.object({
  avisos: z.object({
    items: z.array(adminBroadcastSchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
  }),
});

export const adminBroadcastCreateResponseSchema = z.object({
  aviso: z.object({
    loteId: z.string(),
    titulo: z.string(),
    mensagem: z.string(),
    total: z.number().int(),
  }),
});

// Resposta da exclusão de um aviso: o lote apagado e quantas cópias
// (uma por destinatário) foram removidas dos sinos.
export const adminBroadcastDeleteResponseSchema = z.object({
  aviso: z.object({
    loteId: z.string(),
    titulo: z.string(),
    removidas: z.number().int().min(0),
  }),
});

// Resposta do "Limpar lidas" do sino: quantas notificações lidas foram
// apagadas. As não lidas nunca entram nessa contagem.
export const clearReadNotificationsResponseSchema = z.object({
  removidas: z.number().int().min(0),
});

// Status do envio de e-mail do admin: só diz se o SES está configurado.
// O envio em si é o broadcast (`POST /admin/email/broadcasts`).
export const adminEmailStatusResponseSchema = z.object({
  configurado: z.boolean(),
});
