import { z } from "zod";

export const formulaSchema = z.enum([
  "mifflin",
  "harris_benedict",
]);

export const defaultFormulaSchema = formulaSchema;

export const activityLevelSchema = z.enum([
  "sedentario",
  "leve",
  "moderado",
  "ativo",
  "muito_ativo",
]);

export const settingsSchema = z.object({
  formulaPadrao: formulaSchema,
  fatoresAtividade: z.object({
    sedentario: z.number().positive(),
    leve: z.number().positive(),
    moderado: z.number().positive(),
    ativo: z.number().positive(),
    muito_ativo: z.number().positive(),
  }),
});

export const settingsCreateSchema = z.object({
  timezone: z.string(),
  formulaPadrao: z.string().trim().optional(),
  fatoresAtividade: z.record(z.unknown()).nullable().default(null),
});

export const settingsUpdateSchema = settingsCreateSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    { message: "Informe ao menos um campo para atualizar." }
  );
