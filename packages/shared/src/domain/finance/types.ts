import type { z } from "zod";
import type { formaPagamentoSchema } from "../settings/schemas.js";
import type {
  conclusaoFinanceiraSchema,
  despesaRecorrenteCreateSchema,
  despesaRecorrenteRecordSchema,
  despesaRecorrenteUpdateSchema,
  evolucaoFinanceiraQuerySchema,
  evolucaoMesSchema,
  lancamentoCreateSchema,
  lancamentoListQuerySchema,
  lancamentoRecordSchema,
  lancamentoUpdateSchema,
  resumoFinanceiroQuerySchema,
  reciboVerificadoSchema,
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
export type ReciboVerificado = z.infer<typeof reciboVerificadoSchema>;
export type ConclusaoFinanceira = z.infer<typeof conclusaoFinanceiraSchema>;

export type ListLancamentosResult =
  | { success: true; data: LancamentoFinanceiroRecord[] }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type CreateLancamentoResult =
  | { success: true; data: LancamentoFinanceiroRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdateLancamentoResult =
  | { success: true; data: LancamentoFinanceiroRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DeleteLancamentoResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

/** Emissão do recibo: garante (idempotente) o código verificador. */
export type EmitirReciboResult =
  | { success: true; data: LancamentoFinanceiroRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "RECIBO_INDISPONIVEL" }
  | { success: false; reason: "PERSONA_INVALIDA" };

/**
 * Conferência pública: código inválido/inexistente e lançamento
 * excluído são o mesmo resultado, para não vazar existência.
 */
export type VerificarReciboResult =
  | { success: true; data: ReciboVerificado }
  | { success: false; reason: "RECIBO_NAO_ENCONTRADO" };

export type ResumoFinanceiroResult =
  | { success: true; data: ResumoFinanceiro }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DespesaRecorrenteCreate = z.infer<
  typeof despesaRecorrenteCreateSchema
>;
export type DespesaRecorrenteUpdate = z.infer<
  typeof despesaRecorrenteUpdateSchema
>;
export type DespesaRecorrenteRecord = z.infer<
  typeof despesaRecorrenteRecordSchema
>;
export type EvolucaoFinanceiraQuery = z.infer<
  typeof evolucaoFinanceiraQuerySchema
>;
export type EvolucaoMes = z.infer<typeof evolucaoMesSchema>;

export type ListRecorrenciasResult =
  | { success: true; data: DespesaRecorrenteRecord[] }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type CreateRecorrenciaResult =
  | { success: true; data: DespesaRecorrenteRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdateRecorrenciaResult =
  | { success: true; data: DespesaRecorrenteRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DeleteRecorrenciaResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type EvolucaoFinanceiraResult =
  | { success: true; data: EvolucaoMes[] }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };
