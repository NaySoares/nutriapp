import type { z } from "zod";
import type {
  ItemRefeicaoPlanoCreateSchema,
  ItemRefeicaoPlanoUpdateSchema,
  RefeicaoPlanoCreateSchema,
  RefeicaoPlanoUpdateSchema,
} from "./schemas.js";

export type RefeicaoPlanoCreate = z.infer<typeof RefeicaoPlanoCreateSchema>;
export type RefeicaoPlanoUpdate = z.infer<typeof RefeicaoPlanoUpdateSchema>;

export type ItemRefeicaoPlanoCreate = z.infer<
  typeof ItemRefeicaoPlanoCreateSchema
>;

export type ItemRefeicaoPlanoUpdate = z.infer<
  typeof ItemRefeicaoPlanoUpdateSchema
>;
