import type { z } from "zod";
import type {
  measurementCreateSchema,
  measurementUpdateSchema,
} from "./schemas.js";

export type MeasurementCreateInput = z.infer<typeof measurementCreateSchema>;
export type MeasurementUpdateInput = z.infer<typeof measurementUpdateSchema>;
