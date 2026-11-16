import { z } from "zod";

export const foodCreateSchema = z.object({
  fonte: z.string().trim().min(1).max(120),
  idExterno: z.string().trim().max(120).nullable().default(null),
  nome: z.string().trim().min(1).max(120),
  nomeBusca: z.string().trim().min(1).max(120),
  grupo: z.string().trim().max(120),
  porcaoReferencia: z.number(),
  energiaKcal: z.number(),
  proteinaG: z.number(),
  lipidiosG: z.number(),
  carboidratoG: z.number(),
  fibraG: z.number(),
  sodioMg: z.number(),
  outros: z.record(z.unknown()).nullable().default(null),
  medidaId: z.string().uuid().optional(),
  planoId: z.string().uuid().optional()
});

const foodUpdateBase = foodCreateSchema.partial();

export const foodUpdateSchema = foodUpdateBase.refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  { message: "Informe ao menos um campo para atualizar." }
);

export const foodIdSchema = z.string().uuid();
