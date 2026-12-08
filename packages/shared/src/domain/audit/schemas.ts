import { z } from "zod";
import { AUDIT_ACTION_CODES } from "./constants.js";

// Filtros da listagem de auditoria (query string de GET /admin/auditoria).
// `de`/`ate` são datas no formato AAAA-MM-DD e valem o dia inteiro em UTC:
// `de` a partir das 00:00:00 e `ate` até as 23:59:59.999 do dia informado.
export const auditListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  acao: z.enum(AUDIT_ACTION_CODES).optional(),
  sucesso: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  nutricionistaId: z.string().uuid().optional(),
  de: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data inicial como AAAA-MM-DD.")
    .optional(),
  ate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data final como AAAA-MM-DD.")
    .optional(),
});

export const auditRecordSchema = z.object({
  id: z.string().uuid(),
  nutricionistaId: z.string().uuid().nullable(),
  acao: z.string(),
  entidade: z.string(),
  entidadeId: z.string().uuid().nullable(),
  sucesso: z.boolean(),
  detalhes: z.string().nullable(),
  ocorridoEm: z.string().datetime({ offset: true }),
  nutricionista: z
    .object({
      id: z.string().uuid(),
      nome: z.string(),
      email: z.string().email(),
    })
    .nullable(),
});

export const auditSummarySchema = z.object({
  totalEventos: z.number().int(),
  loginsSucesso: z.number().int(),
  loginsFalha: z.number().int(),
  usuariosAtivos: z.number().int(),
  usuarios: z.array(
    z.object({
      id: z.string().uuid(),
      nome: z.string(),
      email: z.string().email(),
    })
  ),
});

export const auditListResponseSchema = z.object({
  auditoria: z.object({
    items: z.array(auditRecordSchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
  }),
  resumo: auditSummarySchema,
});
