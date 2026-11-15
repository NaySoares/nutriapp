import { z } from "zod";

export const defaultFormulaSchema = z.enum ([
  "mifflin",
  "harris_benedict",
]);

export type DefaultFormula = z.infer<typeof defaultFormulaSchema>;
export const DEFAULT_FORMULA_LABELS = {
  mifflin: "Mifflin",
  harris_benedict: "Harris Benedict",
};

export const settingsCreateSchema = z.object({
  timezone: z.string(),
  formulaPadrao: z.string().trim().optional(),
  fatoresAtividade: z.record(z.unknown()).nullable().default(null),
});
export type SettingsCreate = z.infer<typeof settingsCreateSchema>;

export const settingsUpdateSchema = settingsCreateSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    { message: "Informe ao menos um campo para atualizar." }
  );
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
