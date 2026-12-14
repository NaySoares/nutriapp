import type { z } from "zod";
import type {
  foodCreateSchema,
  foodUpdateSchema,
} from "./schemas.js";

export type FoodRecord = {
  id: string;
  fonte: string;
  idExterno: string | null;
  nome: string;
  nomeBusca: string;
  grupo: string;
  porcaoReferencia: number;
  energiaKcal: number;
  proteinaG: number;
  lipidiosG: number;
  carboidratoG: number;
  fibraG: number;
  sodioMg: number;
  outros: Record<string, unknown> | null;
  criadoEm: Date;
  atualizadoEm: Date;
  /** Nutricionista que criou (null = importado/base: só o admin gerencia). */
  criadoPor?: string | null;
  /** Arquivado (soft delete): some da busca/criação, segue nas receitas e planos. */
  arquivadoEm?: Date | null;
  planoId?: string | undefined;
  medidaId?: string | undefined;
};

export type FoodPage = {
  items: FoodRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export type FoodCreateInput = z.infer<typeof foodCreateSchema>;
export type FoodUpdateInput = z.infer<typeof foodUpdateSchema>;
export type foodUpdate = FoodUpdateInput;

/** Onde um alimento está em uso (para bloquear a exclusão e mostrar onde). */
export type FoodUsage = {
  receitas: { id: string; nome: string }[];
  totalReceitas: number;
  planos: { id: string; nome: string }[];
  totalPlanos: number;
};

export type ListFoodResult =
  | { success: true; data: FoodPage }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type ListFoodGroupsResult =
  | { success: true; data: string[] }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type ListFoodByIdsResult =
  | { success: true; data: FoodRecord[] }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type CreateFoodResult =
  | { success: true; data: FoodRecord; avisos?: FoodRecord[] }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdateFoodResult =
  | { success: true; data: FoodRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DeleteFoodResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "EM_USO"; uso: FoodUsage; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type ArchiveFoodResult =
  | { success: true; data: FoodRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type MergeFoodsResult =
  | {
      success: true;
      data: {
        canonico: FoodRecord;
        duplicadoId: string;
        receitasAtualizadas: number;
        itensPlanoAtualizados: number;
        medidasAtualizadas: number;
      };
    }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type FoodImportError = {
  linha: number;
  nome: string;
  motivo: string;
};

export type FoodImportSummary = {
  importados: number;
  atualizados: number;
  ignorados: number;
  erros: FoodImportError[];
};

export type ImportFoodsResult =
  | { success: true; data: FoodImportSummary }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "FORBIDDEN" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };
