import { z } from "zod";
import { refeicaoModeloSchema } from "../plan/schemas.js";

const uuidSchema = z.string().uuid();
const decimalSchema = z.number().finite().nonnegative();

export const planoPacienteCreateSchema = z.object({
  nome: z.string().trim().min(1).max(255),
  descricao: z.string().trim().max(1000).nullable().optional(),
  objetivo: z.string().trim().max(120).nullable().optional(),
  categoria: z.string().trim().max(120).nullable().optional(),
  metaKcal: decimalSchema.nullable().optional(),
  refeicoes: z.array(refeicaoModeloSchema).min(1, "O plano precisa de ao menos uma refeição."),
});

export const planoPacienteUpdateSchema = z
  .object({
    nome: z.string().trim().min(1).max(255).optional(),
    descricao: z.string().trim().max(1000).nullable().optional(),
    objetivo: z.string().trim().max(120).nullable().optional(),
    categoria: z.string().trim().max(120).nullable().optional(),
    metaKcal: decimalSchema.nullable().optional(),
    refeicoes: z.array(refeicaoModeloSchema).min(1).optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: "Informe ao menos um campo para atualizar.",
  });

/** Substitui as refeições e os itens do plano (PUT /plans/:id/meals). */
export const planoPacienteMealsSchema = z.object({
  refeicoes: z.array(refeicaoModeloSchema).min(1, "O plano precisa de ao menos uma refeição."),
});

export const planoPacienteIdSchema = uuidSchema;

export const planoPacienteFiltersSchema = z.object({
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});
