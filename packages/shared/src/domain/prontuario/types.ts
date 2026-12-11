import type { z } from "zod";
import type {
  prontuarioRecordSchema,
  prontuarioUpsertSchema,
} from "./schemas.js";

export type ProntuarioRecord = z.infer<typeof prontuarioRecordSchema>;
export type ProntuarioUpsertInput = z.infer<typeof prontuarioUpsertSchema>;

export type GetProntuarioResult =
  | { success: true; data: ProntuarioRecord | null }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpsertProntuarioResult =
  | { success: true; data: ProntuarioRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };
