import type { z } from "zod";
import type {
  lembreteCreateSchema,
  lembreteRecordSchema,
  lembreteUpdateSchema,
} from "./schemas.js";

export type LembreteRecord = z.infer<typeof lembreteRecordSchema>;
export type LembreteCreateInput = z.infer<typeof lembreteCreateSchema>;
export type LembreteUpdateInput = z.infer<typeof lembreteUpdateSchema>;

export type ListLembretesResult =
  | { success: true; data: LembreteRecord[] }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type CreateLembreteResult =
  | { success: true; data: LembreteRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdateLembreteResult =
  | { success: true; data: LembreteRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "LEMBRETE_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DeleteLembreteResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "LEMBRETE_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };
