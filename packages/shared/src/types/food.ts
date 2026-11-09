import { z } from "zod";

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

export const FOOD_CATEGORIES = ["Frutas", "Verduras e legumes", "Cereais e derivados", "Leguminosas", "Carnes e ovos", "Leites e derivados", "Óleos e gorduras", "Outros"] as const;

export const foodCreateSchema = z.object({
  fonte: z.string().trim().min(1).max(120),
  idExterno: z.string().trim().max(120).nullable().default(null),
  nome: z.string().trim().min(1).max(120),
  nomeBusca: z.string().trim().min(1).max(120),
  grupo: z.string().trim().max(120),
  porcaoReferencia: z.number(),
  energiaKcal: z.number(),
  proteinaG: z.number(),
  lipidiosG: z.number(),
  carboidratoG: z.number(),
  fibraG: z.number(),
  sodioMg: z.number(),
  outros: z.record(z.unknown()).nullable().default(null),
  medidaId: z.string().uuid().optional(),
  planoId: z.string().uuid().optional()
})

const foodUpdateBase = foodCreateSchema.partial();
export type foodUpdate = z.infer<typeof foodUpdateBase>;

export const foodUpdateSchema: z.ZodType<foodUpdate> =
  foodUpdateBase.refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    { message: "Informe ao menos um campo para atualizar." }
  );

export const foodIdSchema = z.string().uuid();

export type FoodCreateInput = z.infer<typeof foodCreateSchema>;
export type FoodUpdateInput = z.infer<typeof foodUpdateSchema>;

export type ListFoodResult =
  | { success: true; data: FoodPage }
  | { success: false; reason: "UNAUTHORIZED" }

export type ListFoodByIdsResult =
| { success: true; data: FoodRecord[] }
| { success: false; reason: "UNAUTHORIZED" }

export type CreateFoodResult =
  | { success: true; data: FoodRecord }
  | { success: false; reason: "UNAUTHORIZED" }

export type UpdateFoodResult =
  | { success: true; data: FoodRecord }
  | { success: false; reason: "UNAUTHORIZED"}
  | { success: false; reason: "NOT_FOUND" }

export type DeleteFoodResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED"}
  | { success: false; reason: "NOT_FOUND" }

