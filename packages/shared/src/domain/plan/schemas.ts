import { z } from "zod";
import { RefeicaoPlanoCreateSchema } from "../plan-meal/schemas.js";

const uuidSchema = z.string().uuid();
const decimalSchema = z.number().finite().nonnegative();

export const OBJETIVOS_PLANO_MODELO = [
  "Ganho de massa",
  "Emagrecimento",
  "Reeducação alimentar",
  "Manutenção",
  "Performance esportiva",
  "Saúde e bem-estar",
] as const;

export const CATEGORIAS_PLANO_MODELO = [
  "Hipertrofia",
  "Hábitos",
  "Vegetariano",
  "Esportivo",
  "Clínico",
  "Rotina prática",
  "Outro",
] as const;

/** Refeição de um plano modelo: receita existente (só o id) ou livre. */
export const refeicaoModeloSchema = RefeicaoPlanoCreateSchema.omit({
  planoId: true,
}).superRefine((data, ctx) => {
  if (!data.refeicaoId && (!data.itens || data.itens.length === 0)) {
    ctx.addIssue({
      code: "custom",
      path: ["itens"],
      message: "Informe os itens da refeição ou escolha uma receita existente.",
    });
  }
});

export const planoModeloCreateSchema = z.object({
  nome: z.string().trim().min(1).max(255),
  descricao: z.string().trim().max(1000).nullable().optional(),
  objetivo: z.string().trim().max(120).nullable().optional(),
  categoria: z.string().trim().max(120).nullable().optional(),
  metaKcal: decimalSchema.nullable().optional(),
  publicado: z.boolean().optional(),
  restricoes: z.array(z.string().trim().min(1).max(120)).optional(),
  refeicoes: z.array(refeicaoModeloSchema).min(1, "O modelo precisa de ao menos uma refeição."),
});

export const planoModeloUpdateSchema = z
  .object({
    nome: z.string().trim().min(1).max(255).optional(),
    descricao: z.string().trim().max(1000).nullable().optional(),
    objetivo: z.string().trim().max(120).nullable().optional(),
    categoria: z.string().trim().max(120).nullable().optional(),
    metaKcal: decimalSchema.nullable().optional(),
    publicado: z.boolean().optional(),
    restricoes: z.array(z.string().trim().min(1).max(120)).optional(),
    refeicoes: z.array(refeicaoModeloSchema).min(1).optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: "Informe ao menos um campo para atualizar.",
  });

export const planoModeloIdSchema = uuidSchema;

export const aplicarModeloSchema = z.object({
  pacienteId: uuidSchema,
  /**
   * Refeições do modelo a aplicar (ids das refeições do modelo). Sem
   * o campo, aplicam-se todas; com a lista, só as selecionadas.
   */
  refeicaoIds: z.array(uuidSchema).optional(),
});

export const planoModeloFiltersSchema = z.object({
  q: z.string().trim().max(120).optional(),
  objetivo: z.string().trim().max(120).optional(),
  categoria: z.string().trim().max(120).optional(),
  publicado: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});
