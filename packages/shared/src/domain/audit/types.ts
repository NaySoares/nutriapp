import type { z } from "zod";
import type {
  auditListQuerySchema,
  auditListResponseSchema,
  auditRecordSchema,
  auditSummarySchema,
} from "./schemas.js";
import type { AuditAction } from "./constants.js";

export type { AuditAction };

export type AuditRecord = z.infer<typeof auditRecordSchema>;
export type AuditSummary = z.infer<typeof auditSummarySchema>;
export type AuditListResponse = z.infer<typeof auditListResponseSchema>;

// Filtros já convertidos (a API transforma `de`/`ate` em Date antes de
// consultar): é o que o service de auditoria recebe do controller.
export type AuditListFilters = {
  page: number;
  pageSize: number;
  acao?: AuditAction;
  sucesso?: boolean;
  nutricionistaId?: string;
  de?: Date;
  ate?: Date;
};

export type AuditListQuery = z.infer<typeof auditListQuerySchema>;
