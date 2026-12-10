import { z } from "zod";

export const lembreteRecordSchema = z.object({
  id: z.string().uuid(),
  pacienteId: z.string().uuid(),
  nutricionistaId: z.string().uuid(),
  titulo: z.string(),
  descricao: z.string().nullable(),
  /** Data do lembrete em AAAA-MM-DD. Null sem data. */
  data: z.string().nullable(),
  concluido: z.boolean(),
  criadoEm: z.string().datetime({ offset: true }),
  atualizadoEm: z.string().datetime({ offset: true }),
});

export const lembreteCreateSchema = z.object({
  titulo: z.string().trim().min(1, "Informe o título.").max(120),
  descricao: z.string().trim().max(500).optional(),
  data: z.string().date().optional(),
});

// Hoje só o "concluído" muda depois de criado (marcar/desmarcar na
// ficha); título, descrição e data são definidos na criação.
export const lembreteUpdateSchema = z
  .object({
    concluido: z.boolean(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Informe ao menos um campo para atualizar.",
  });

export const lembreteIdSchema = z.string().uuid();

export const lembreteListResponseSchema = z.object({
  lembretes: z.array(lembreteRecordSchema),
});

export const lembreteResponseSchema = z.object({
  lembrete: lembreteRecordSchema,
});
