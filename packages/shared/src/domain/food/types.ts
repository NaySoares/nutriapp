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

export type ListFoodResult =
  | { success: true; data: FoodPage }
  | { success: false; reason: "UNAUTHORIZED" };

export type ListFoodByIdsResult =
  | { success: true; data: FoodRecord[] }
  | { success: false; reason: "UNAUTHORIZED" };

export type CreateFoodResult =
  | { success: true; data: FoodRecord }
  | { success: false; reason: "UNAUTHORIZED" };

export type UpdateFoodResult =
  | { success: true; data: FoodRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" };

export type DeleteFoodResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" };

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
  | { success: false; reason: "UNAUTHORIZED" };
