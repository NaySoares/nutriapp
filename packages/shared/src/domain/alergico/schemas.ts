import { z } from "zod";

/**
 * Alérgico do catálogo compartilhado (ver `Alergico` no schema Prisma):
 * o nome que a nutricionista digita na ficha, sem vínculo com alimento
 * por enquanto — a relação alérgico↔alimento (alertas ao adicionar um
 * alimento do grupo do alérgico) é futura (ver docs/decisoes.md).
 */
export const alergicoCreateSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome do alérgico.").max(120),
});

export const alergicoIdSchema = z.string().uuid();

export const alergicoListQuerySchema = z.object({
  q: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
