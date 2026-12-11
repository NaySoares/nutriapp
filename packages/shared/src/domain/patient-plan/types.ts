import type { z } from "zod";
import type {
  planoPacienteCreateSchema,
  planoPacienteMealsSchema,
  planoPacienteUpdateSchema,
} from "./schemas.js";
import type { RefeicaoPlanoRecord } from "../plan-meal/types.js";
import type { PlanoModeloTotais } from "../plan/types.js";
import type { DadoAusente, DistribuicaoMacros } from "../../nutri-calc/index.js";

export type PlanoPacienteCreateInput = z.infer<typeof planoPacienteCreateSchema>;
export type PlanoPacienteUpdateInput = z.infer<typeof planoPacienteUpdateSchema>;
export type PlanoPacienteMealsInput = z.infer<typeof planoPacienteMealsSchema>;
export type { DistribuicaoMacros } from "../../nutri-calc/index.js";

/**
 * Plano alimentar de um paciente, como devolvido pela API. É privado de
 * quem criou: só aparece na ficha do paciente e só para o nutricionista
 * dono do paciente. As refeições guardam snapshot do conteúdo (ver
 * RefeicaoPlanoRecord): editar ou apagar a receita depois não muda o plano.
 */
export type PlanoPacienteRecord = {
  id: string;
  pacienteId: string;
  nome: string;
  descricao: string | null;
  objetivo: string | null;
  categoria: string | null;
  metaKcal: number | null;
  /**
   * Distribuição de macros do plano, em % das calorias-alvo. Null quando
   * o plano não define a sua — o alvo de macros usa o padrão 50/30/20
   * só para exibição.
   */
  distribuicaoMacros: DistribuicaoMacros | null;
  /** Modelo de origem, quando o plano nasceu de "aplicar modelo"; null nos demais. */
  versaoDe: string | null;
  criadoPor: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
  refeicoes: RefeicaoPlanoRecord[];
  /** Totais calculados a partir das refeições (snapshot do plano). */
  totais: PlanoModeloTotais;
};

export type PlanoPacientePage = {
  items: PlanoPacienteRecord[];
  total: number;
  page: number;
  pageSize: number;
};

/**
 * Resumo do plano com o alvo calórico: a meta do plano quando definida,
 * senão o GET da última medição do paciente. `diferencaKcal` é o total do
 * plano menos o alvo (null sem alvo). `dadosAusentes` lista os nutrientes
 * sem valor nos itens do plano (null nunca vira zero).
 */
export type PlanoPacienteResumo = {
  planoId: string;
  totais: PlanoModeloTotais;
  metaKcal: number | null;
  getKcal: number | null;
  tmbKcal: number | null;
  ultimaMedicaoEm: Date | null;
  alvoKcal: number | null;
  diferencaKcal: number | null;
  dadosAusentes: DadoAusente[];
};

export type ListPlanosPacienteResult =
  | { success: true; data: PlanoPacientePage }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type GetPlanoPacienteResult =
  | { success: true; data: PlanoPacienteRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type CreatePlanoPacienteResult =
  | { success: true; data: PlanoPacienteRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdatePlanoPacienteResult =
  | { success: true; data: PlanoPacienteRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DeletePlanoPacienteResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DuplicatePlanoPacienteResult =
  | { success: true; data: PlanoPacienteRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type ReplacePlanoPacienteMealsResult =
  | { success: true; data: PlanoPacienteRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type GetPlanoPacienteResumoResult =
  | { success: true; data: PlanoPacienteResumo }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };
