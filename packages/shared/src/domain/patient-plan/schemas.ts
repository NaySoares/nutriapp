import { z } from "zod";
import { refeicaoModeloSchema } from "../plan/schemas.js";

const uuidSchema = z.string().uuid();
const decimalSchema = z.number().finite().nonnegative();

/**
 * Distribuição de macros do plano, em % das calorias-alvo. Os três
 * percentuais somam no máximo 100 — a soma pode ficar abaixo (ex.:
 * 20/20/20), e só os sliders a ajustam sozinhos quando ela passaria de
 * 100 (ver `ajustarDistribuicaoMacros`). Sem distribuição, o alvo de
 * macros usa o padrão 50/30/20 só para exibição (nunca gravado).
 */
export const distribuicaoMacrosSchema = z
  .object({
    carboidratoPct: z.number().int().min(0).max(100),
    proteinaPct: z.number().int().min(0).max(100),
    gorduraPct: z.number().int().min(0).max(100),
  })
  .refine(
    (value) =>
      value.carboidratoPct + value.proteinaPct + value.gorduraPct <= 100,
    { message: "A distribuição de macros não pode passar de 100%." },
  );

export const planoPacienteCreateSchema = z.object({
  nome: z.string().trim().min(1).max(255),
  descricao: z.string().trim().max(1000).nullable().optional(),
  objetivo: z.string().trim().max(120).nullable().optional(),
  categoria: z.string().trim().max(120).nullable().optional(),
  metaKcal: decimalSchema.nullable().optional(),
  distribuicaoMacros: distribuicaoMacrosSchema.nullable().optional(),
  refeicoes: z.array(refeicaoModeloSchema).min(1, "O plano precisa de ao menos uma refeição."),
});

export const planoPacienteUpdateSchema = z
  .object({
    nome: z.string().trim().min(1).max(255).optional(),
    descricao: z.string().trim().max(1000).nullable().optional(),
    objetivo: z.string().trim().max(120).nullable().optional(),
    categoria: z.string().trim().max(120).nullable().optional(),
    metaKcal: decimalSchema.nullable().optional(),
    distribuicaoMacros: distribuicaoMacrosSchema.nullable().optional(),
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
