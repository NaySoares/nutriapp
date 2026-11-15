import { z } from "zod";

export const nutritionistCreateSchema = z.object({
  email: z.string().email("Informe um email válido."),
  nome: z.string().trim().min(1, "Informe o nome.").max(120),
  senhaHash: z.string(),
  crn: z.string().trim().optional(),
});
export type NutritionistCreate = z.infer<typeof nutritionistCreateSchema>;

export const nutritionistUpdateSchema = nutritionistCreateSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    { message: "Informe ao menos um campo para atualizar." }
  );
export type NutritionistUpdate = z.infer<typeof nutritionistUpdateSchema>;