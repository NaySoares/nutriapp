import type { z } from "zod";
import type {
  pacienteEmRiscoSchema,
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

export type RelatorioOverviewResult =
  | { success: true; data: VisaoGeralRelatorio }
  | { success: false; reason: "UNAUTHORIZED" };
