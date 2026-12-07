import type { z } from "zod";
import type { Papel } from "./constants.js";
import type {
  nutritionistCreateSchema,
  nutritionistUpdateSchema,
} from "./schemas.js";

export type User = {
  id: string;
  nome: string;
  email: string;
  role: Papel;
  crn: string | null;
  avatarUrl?: string | null;
  logoPath: string | null;
};

export type NutritionistCreate = z.infer<typeof nutritionistCreateSchema>;
export type NutritionistUpdate = z.infer<typeof nutritionistUpdateSchema>;
