import type { z } from "zod";
import type {
  consultaRelatorioPacienteSchema,
  evolucaoClinicaResponseSchema,
  evolucaoClinicaSchema,
  medicaoRelatorioSchema,
  pacienteEmRiscoSchema,
  pacienteRelatorioSchema,
  perfilClinicoResponseSchema,
  perfilClinicoSchema,
  relatorioPacienteResponseSchema,
  relatorioPacienteSchema,
  relatorioPeriodoQuerySchema,
  relatorioOverviewResponseSchema,
  visaoGeralSchema,
} from "./schemas.js";

export type RelatorioPeriodoQuery = z.infer<typeof relatorioPeriodoQuerySchema>;
export type PacienteEmRisco = z.infer<typeof pacienteEmRiscoSchema>;
export type VisaoGeralRelatorio = z.infer<typeof visaoGeralSchema>;
export type RelatorioOverviewResponse = z.infer<
  typeof relatorioOverviewResponseSchema
>;
export type PerfilClinico = z.infer<typeof perfilClinicoSchema>;
export type PerfilClinicoResponse = z.infer<
  typeof perfilClinicoResponseSchema
>;
export type MedicaoRelatorio = z.infer<typeof medicaoRelatorioSchema>;
export type EvolucaoClinica = z.infer<typeof evolucaoClinicaSchema>;
export type EvolucaoClinicaResponse = z.infer<
  typeof evolucaoClinicaResponseSchema
>;
export type ConsultaRelatorioPaciente = z.infer<
  typeof consultaRelatorioPacienteSchema
>;
export type PacienteRelatorio = z.infer<typeof pacienteRelatorioSchema>;
export type RelatorioPaciente = z.infer<typeof relatorioPacienteSchema>;
export type RelatorioPacienteResponse = z.infer<
  typeof relatorioPacienteResponseSchema
>;

export type RelatorioOverviewResult =
  | { success: true; data: VisaoGeralRelatorio }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type EvolucaoClinicaResult =
  | { success: true; data: EvolucaoClinica }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type PerfilClinicoResult =
  | { success: true; data: PerfilClinico }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type RelatorioPacienteResult =
  | { success: true; data: RelatorioPaciente }
  | { success: false; reason: "UNAUTHORIZED" | "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };
