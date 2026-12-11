import { z } from "zod";
import { CATEGORIA_REFEICAO, TIPO_REFEICAO } from "./constants.js";

const uuidSchema = z.string().uuid();
const decimalSchema = z.number().finite().nonnegative();
const porcaoGramasSchema = z.number().finite().positive();

/**
 * Alimento substituto de um item do plano. É um snapshot como o item:
 * os valores nutricionais correspondem à quantidade em `gramas` no
 * momento em que o substituto entrou no plano. O substituto é salvo no
 * plano (e aparece no prontuário), mas NUNCA soma nos macros do plano:
 * os totais somam só os itens normais da refeição.
 */
export const substitutoPlanoSchema = z.object({
  alimentoId: uuidSchema.nullable().optional(),
  alimentoNome: z.string().trim().min(1).max(255),
  gramas: porcaoGramasSchema,
  energiaKcal: decimalSchema.nullable().optional(),
  proteinaG: decimalSchema.nullable().optional(),
  lipidiosG: decimalSchema.nullable().optional(),
  carboidratoG: decimalSchema.nullable().optional(),
  fibraG: decimalSchema.nullable().optional(),
  sodioMg: decimalSchema.nullable().optional(),
});

export const ItemRefeicaoPlanoCreateSchema = z.object({
  alimentoId: uuidSchema.nullable().optional(),
  alimentoNome: z.string().trim().min(1).max(255),
  gramas: porcaoGramasSchema,
  medidaId: uuidSchema.nullable().optional(),
  medidaDescricao: z.string().trim().max(255).nullable().optional(),
  quantidadeMedida: decimalSchema.nullable().optional(),
  ordem: z.number().int().nonnegative(),
  substitutos: z.array(substitutoPlanoSchema).optional(),

  energiaKcal: decimalSchema.nullable().optional(),
  proteinaG: decimalSchema.nullable().optional(),
  lipidiosG: decimalSchema.nullable().optional(),
  carboidratoG: decimalSchema.nullable().optional(),
  fibraG: decimalSchema.nullable().optional(),
  sodioMg: decimalSchema.nullable().optional(),
});

export const ItemRefeicaoPlanoUpdateSchema =
  ItemRefeicaoPlanoCreateSchema.partial().extend({
    id: uuidSchema,
  });

const RefeicaoPlanoBaseSchema = z.object({
  planoId: uuidSchema,
  refeicaoId: uuidSchema.nullable().optional(),

  nome: z.string().trim().min(1).max(255),
  descricao: z.string().trim().max(255).nullable().optional(),
  tipo: z.enum(TIPO_REFEICAO),
  categoria: z.enum(CATEGORIA_REFEICAO),
  horario: z.string().trim().max(10).nullable().optional(),
  ordem: z.number().int().nonnegative().default(0),

  porcaoGramas: porcaoGramasSchema.nullable().optional(),

  energiaKcal: decimalSchema.nullable().optional(),
  proteinaG: decimalSchema.nullable().optional(),
  lipidiosG: decimalSchema.nullable().optional(),
  carboidratoG: decimalSchema.nullable().optional(),
  fibraG: decimalSchema.nullable().optional(),
  sodioMg: decimalSchema.nullable().optional(),
});

export const RefeicaoPlanoCreateSchema = RefeicaoPlanoBaseSchema.extend({
  itens: z.array(ItemRefeicaoPlanoCreateSchema).optional(),
});

export const RefeicaoPlanoUpdateSchema = RefeicaoPlanoBaseSchema
  .omit({ planoId: true })
  .partial()
  .extend({
    id: uuidSchema,
    itens: z.array(ItemRefeicaoPlanoCreateSchema).optional(),
  })
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 1) {
      ctx.addIssue({
        code: "custom",
        message: "Informe pelo menos um campo para atualização.",
      });
    }
  });
