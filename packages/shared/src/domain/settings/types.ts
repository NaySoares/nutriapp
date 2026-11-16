import type { z } from "zod";
import type {
  defaultFormulaSchema,
  settingsCreateSchema,
  settingsSchema,
  settingsUpdateSchema,
} from "./schemas.js";

export type DefaultFormula = z.infer<typeof defaultFormulaSchema>;
export type SettingsCreate = z.infer<typeof settingsCreateSchema>;
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
export type SettingsInput = z.infer<typeof settingsSchema>;
