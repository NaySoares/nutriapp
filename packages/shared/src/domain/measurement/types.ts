import type { z } from "zod";
import type {
  circunferenciasSchema,
  dobrasCutaneasSchema,
  measurementCreateSchema,
  measurementRecordSchema,
  measurementUpdateSchema,
} from "./schemas.js";

export type CircunferenciasInput = z.infer<typeof circunferenciasSchema>;
export type DobrasCutaneasInput = z.infer<typeof dobrasCutaneasSchema>;
// ClassificacaoImc já é exportado por nutri-calc; o schema do registro
// o reutiliza via classificacaoImcSchema sem reexportar o tipo.
export type MeasurementCreateInput = z.infer<typeof measurementCreateSchema>;
export type MeasurementUpdateInput = z.infer<typeof measurementUpdateSchema>;
export type MeasurementRecord = z.infer<typeof measurementRecordSchema>;

export type ListMeasurementsResult =
  | { success: true; data: MeasurementRecord[] }
  | { success: false; reason: "UNAUTHORIZED" | "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type CreateMeasurementResult =
  | { success: true; data: MeasurementRecord }
  | {
      success: false;
      reason: "UNAUTHORIZED" | "PATIENT_NOT_FOUND" | "CONSULTA_NOT_FOUND";
    }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdateMeasurementResult =
  | { success: true; data: MeasurementRecord }
  | {
      success: false;
      reason:
        | "UNAUTHORIZED"
        | "MEASUREMENT_NOT_FOUND"
        | "CONSULTA_NOT_FOUND";
    }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DeleteMeasurementResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" | "MEASUREMENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };
