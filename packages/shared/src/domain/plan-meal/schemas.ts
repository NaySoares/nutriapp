import { z } from "zod";
import { CATEGORIA_REFEICAO, TIPO_REFEICAO } from "./constants.js";

const uuidSchema = z.string().uuid();
const decimalSchema = z.number().finite().nonnegative();
const porcaoGramasSchema = z.number().finite().positive();

export const ItemRefeicaoPlanoCreateSchema = z.object({
  alimentoId: uuidSchema.nullable().optional(),
  alimentoNome: z.string().trim().min(1).max(255),
  gramas: porcaoGramasSchema,
  medidaId: uuidSchema.nullable().optional(),
  medidaDescricao: z.string().trim().max(255).nullable().optional(),
  quantidadeMedida: decimalSchema.nullable().optional(),
  ordem: z.number().int().nonnegative(),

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
