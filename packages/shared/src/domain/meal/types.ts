import type { z } from "zod";
import type { TYPE_MEAL } from "./constants.js";
import type {
  ItemMealCreateSchema,
  ItemMealUpdateSchema,
  MealCreateSchema,
  MealUpdateSchema,
  mealIdSchema,
} from "./schemas.js";

export type TypeMeal = (typeof TYPE_MEAL)[keyof typeof TYPE_MEAL];

export type ItemsMealRecord = {
  id: string;
  alimentoId: string;
  nome: string;
  gramas: number;
  medidaId: string | null;
  /** Snapshot da descrição da medida ("colher de sopa cheia"); null sem medida. */
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  ordem: number;
};

export type MealRecord = {
  id: string;
  nome: string;
  descricao: string | null;
  tipo: TypeMeal;
  porcaoGramas: number | null;
  energiaKcal: number | null;
  proteinaG: number | null;
  lipidiosG: number | null;
  carboidratoG: number | null;
  fibraG: number | null;
  sodioMg: number | null;
  itens: Array<ItemsMealRecord>;
  criadoEm: Date;
  atualizadoEm: Date;
  /** Nutricionista que criou (null = base: só o admin gerencia). */
  criadoPor?: string | null;
  /** Arquivada (soft delete): some da busca/criação, os planos mantêm a cópia. */
  arquivadoEm?: Date | null;
};

export type ItemsMealListData = {
  id: string;
  alimentoId: string;
  nome: string;
  gramas: number;
  medidaId: string | null;
  /** Snapshot da descrição da medida ("colher de sopa cheia"); null sem medida. */
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  ordem: number;
  alimento: {
    porcaoReferencia: number;
    energiaKcal: number | null;
    proteinaG: number | null;
    carboidratoG: number | null;
    lipidiosG: number | null;
    fibraG: number | null;
    sodioMg: number | null;
  };
};

export type MealListData = {
  id: string;
  nome: string;
  descricao: string | null;
  tipo: TypeMeal;
  porcaoGramas: number | null;
  energiaKcal: number | null;
  proteinaG: number | null;
  lipidiosG: number | null;
  carboidratoG: number | null;
  fibraG: number | null;
  sodioMg: number | null;
  criadoEm: Date;
  atualizadoEm: Date;
  itens: Array<ItemsMealListData>;
  /** Em quantos planos modelo a receita está em uso. */
  usos: number;
  criadoPor?: string | null;
  arquivadoEm?: Date | null;
};

export type MealPage = {
  items: MealRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export type MealListPage = {
  items: MealListData[];
  total: number;
  page: number;
  pageSize: number;
};

export type MealIdSchema = z.infer<typeof mealIdSchema>;
export type MealCreate = z.infer<typeof MealCreateSchema>;
export type MealUpdate = z.infer<typeof MealUpdateSchema>;
export type ItemMealCreate = z.infer<typeof ItemMealCreateSchema>;
export type ItemMealUpdate = z.infer<typeof ItemMealUpdateSchema>;

export type ListMealResult =
  | { success: true; data: MealListPage }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type CreateMealResult =
  | { success: true; data: MealRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdateMealResult =
  | { success: true; data: MealRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

/** Onde uma receita está em uso (para bloquear a exclusão e mostrar onde). */
export type MealUsage = {
  planos: { id: string; nome: string }[];
  totalPlanos: number;
};

export type DeleteMealResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "EM_USO"; uso: MealUsage; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type ArchiveMealResult =
  | { success: true; data: MealRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DuplicateMealResult =
  | { success: true; data: MealRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };
