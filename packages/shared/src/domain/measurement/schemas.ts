import { z } from "zod";
import { activityLevelSchema } from "../settings/schemas.js";

export const measurementCreateSchema = z.object({
  data: z.string().date(),
  pesoKg: z.number().min(2).max(500),
  alturaCm: z.number().min(50).max(250),
  circunferencias: z.record(z.number().positive()).optional(),
  nivelAtividade: activityLevelSchema,
});

export const measurementUpdateSchema = measurementCreateSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    { message: "Informe ao menos um campo para atualizar." }
  );

export const measurementIdSchema = z.string().uuid();
