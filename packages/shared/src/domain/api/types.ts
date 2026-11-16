import type { z } from "zod";
import type { apiErrorSchema } from "./schemas.js";

export type ApiError = z.infer<typeof apiErrorSchema>;
