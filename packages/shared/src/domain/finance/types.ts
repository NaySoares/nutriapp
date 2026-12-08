import type { z } from "zod";
import type { formaPagamentoSchema } from "../settings/schemas.js";
import type {
  conclusaoFinanceiraSchema,
  lancamentoCreateSchema,
  lancamentoListQuerySchema,
  lancamentoRecordSchema,
  lancamentoUpdateSchema,
  resumoFinanceiroQuerySchema,
  resumoFinanceiroSchema,
  statusLancamentoArmazenadoSchema,
  statusLancamentoSchema,
  tipoLancamentoSchema,
} from "./schemas.js";

export type TipoLancamento = z.infer<typeof tipoLancamentoSchema>;
export type FormaPagamento = z.infer<typeof formaPagamentoSchema>;
export type StatusLancamento = z.infer<typeof statusLancamentoSchema>;
export type StatusLancamentoArmazenado = z.infer<
  typeof statusLancamentoArmazenadoSchema
>;
export type LancamentoFinanceiroCreate = z.infer<
  typeof lancamentoCreateSchema
>;
export type LancamentoFinanceiroUpdate = z.infer<
  typeof lancamentoUpdateSchema
>;
export type LancamentoFinanceiroRecord = z.infer<
  typeof lancamentoRecordSchema
>;
export type LancamentoFinanceiroListQuery = z.infer<
  typeof lancamentoListQuerySchema
>;
export type ResumoFinanceiroQuery = z.infer<
  typeof resumoFinanceiroQuerySchema
>;
export type ResumoFinanceiro = z.infer<typeof resumoFinanceiroSchema>;
export type ConclusaoFinanceira = z.infer<typeof conclusaoFinanceiraSchema>;

export type ListLancamentosResult =
  | { success: true; data: LancamentoFinanceiroRecord[] }
  | { success: false; reason: "UNAUTHORIZED" };

export type CreateLancamentoResult =
  | { success: true; data: LancamentoFinanceiroRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PATIENT_NOT_FOUND" };

export type UpdateLancamentoResult =
  | { success: true; data: LancamentoFinanceiroRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PATIENT_NOT_FOUND" };

export type DeleteLancamentoResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" };

export type ResumoFinanceiroResult =
  | { success: true; data: ResumoFinanceiro }
  | { success: false; reason: "UNAUTHORIZED" };
