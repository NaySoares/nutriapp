import type { z } from "zod";
import type { Papel, PrefixoNome } from "./constants.js";
import type {
  nutritionistCreateSchema,
  nutritionistUpdateSchema,
} from "./schemas.js";

export type User = {
  id: string;
  nome: string;
  /** Prefixo de exibição ("dr"/"dra"); null = nenhum. Ver `nomeComPrefixo`. */
  prefixoNome: PrefixoNome | null;
  email: string;
  role: Papel;
  crn: string | null;
  avatarUrl?: string | null;
  logoPath: string | null;
};

export type NutritionistCreate = z.infer<typeof nutritionistCreateSchema>;
export type NutritionistUpdate = z.infer<typeof nutritionistUpdateSchema>;
