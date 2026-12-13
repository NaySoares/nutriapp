import type { z } from "zod";
import type {
  changePasswordSchema,
  defaultFormulaSchema,
  emailChangeCancelSchema,
  emailChangeConfirmSchema,
  emailChangeRequestSchema,
  settingsCreateSchema,
  settingsSchema,
  settingsUpdateSchema,
} from "./schemas.js";

export type DefaultFormula = z.infer<typeof defaultFormulaSchema>;
export type SettingsCreate = z.infer<typeof settingsCreateSchema>;
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
/** Forma completa das configurações (resposta da API). */
export type Settings = z.infer<typeof settingsSchema>;
export type SettingsInput = Settings;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type EmailChangeRequestInput = z.infer<typeof emailChangeRequestSchema>;
export type EmailChangeConfirmInput = z.infer<typeof emailChangeConfirmSchema>;
export type EmailChangeCancelInput = z.infer<typeof emailChangeCancelSchema>;
