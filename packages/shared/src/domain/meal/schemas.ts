import { z } from "zod";
import { TYPE_MEAL } from "./constants.js";

const uuidSchema = z.string().uuid();
const decimalSchema = z.number().finite().nonnegative();
const porcaoGramasSchema = z.number().finite().positive();

export const typeMeal = z.enum(["preparada", "composta"]);

const nutrientesSchema = {
  energiaKcal: decimalSchema.nullable().optional(),
  proteinaG: decimalSchema.nullable().optional(),
  lipidiosG: decimalSchema.nullable().optional(),
  carboidratoG: decimalSchema.nullable().optional(),
  fibraG: decimalSchema.nullable().optional(),
  sodioMg: decimalSchema.nullable().optional(),
};

const nutrientesObrigatoriosSchema = {
  energiaKcal: decimalSchema,
  proteinaG: decimalSchema,
  lipidiosG: decimalSchema,
  carboidratoG: decimalSchema,
  fibraG: decimalSchema,
  sodioMg: decimalSchema,
};

const ItemMealBaseSchema = z.object({
  alimentoId: uuidSchema,
  gramas: porcaoGramasSchema,
  nome: z.string(),
  medidaId: uuidSchema.nullable().optional(),
  medidaDescricao: z.string().trim().max(255).nullable().optional(),
  quantidadeMedida: decimalSchema.nullable().optional(),
  ordem: z.number().int().nonnegative(),
});

export const ItemMealCreateSchema = ItemMealBaseSchema.superRefine(
  (data, ctx) => {
    if (data.quantidadeMedida != null && !data.medidaId) {
      ctx.addIssue({
        code: "custom",
        path: ["medidaId"],
        message: "Informe a medida caseira quando houver quantidade de medida.",
      });
    }
  },
);

export const ItemMealUpdateSchema = ItemMealBaseSchema.partial()
  .extend({
    id: uuidSchema,
  })
  .superRefine((data, ctx) => {
    if (data.quantidadeMedida != null && !data.medidaId) {
      ctx.addIssue({
        code: "custom",
        path: ["medidaId"],
        message: "Informe a medida caseira quando houver quantidade de medida.",
      });
    }
  });

const MealBaseSchema = z.object({
  nome: z.string().trim().min(1).max(255),
  descricao: z.string().trim().max(255).nullable().optional(),
  tipo: typeMeal,
  porcaoGramas: porcaoGramasSchema.nullable().optional(),
  ...nutrientesSchema,
});

export const MealCreateSchema = MealBaseSchema.extend({
  itens: z.array(ItemMealCreateSchema).optional(),
}).superRefine((data, ctx) => {
  if (data.tipo === TYPE_MEAL.PREPARED) {
    if (data.itens?.length) {
      ctx.addIssue({
        code: "custom",
        path: ["itens"],
        message: "Refeições preparadas não podem possuir itens.",
      });
    }

    for (const campo of Object.keys(nutrientesObrigatoriosSchema) as Array<
      keyof typeof nutrientesObrigatoriosSchema
    >) {
      if (data[campo] == null) {
        ctx.addIssue({
          code: "custom",
          path: [campo],
          message: "Este campo é obrigatório para refeições preparadas.",
        });
      }
    }

    if (data.porcaoGramas == null) {
      ctx.addIssue({
        code: "custom",
        path: ["porcaoGramas"],
        message: "Informe a porção em gramas.",
      });
    }
  }

  if (data.tipo === TYPE_MEAL.COMPOSED && (!data.itens || data.itens.length === 0)) {
    ctx.addIssue({
      code: "custom",
      path: ["itens"],
      message: "Refeições compostas precisam possuir pelo menos um item.",
    });
  }
});

export const MealUpdateSchema = MealBaseSchema.partial()
  .extend({
    itens: z.array(ItemMealCreateSchema).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.tipo === TYPE_MEAL.PREPARED && data.itens?.length) {
      ctx.addIssue({
        code: "custom",
        path: ["itens"],
        message: "Refeições preparadas não podem possuir itens.",
      });
    }

    if (data.tipo === TYPE_MEAL.COMPOSED && data.itens?.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["itens"],
        message: "Refeições compostas precisam possuir pelo menos um item.",
      });
    }

    if (Object.keys(data).length === 1) {
      ctx.addIssue({
        code: "custom",
        message: "Informe pelo menos um campo para atualização.",
      });
    }
  });

export const mealIdSchema = z.string().uuid();
