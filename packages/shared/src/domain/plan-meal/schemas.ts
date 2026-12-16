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
  /**
   * Medida caseira da porção, como no item normal: id do vínculo,
   * descrição em snapshot ("colher de sopa cheia") e quantidade
   * ("2 × colher de sopa (30 g)"). Opcionais — substitutos e alimentos
   * de especial gravados antes desta PR não têm os campos e continuam
   * aparecendo só em gramas. As gramas seguem sendo a verdade dos
   * macros; a medida é a forma de prescrever/mostrar a porção.
   */
  medidaId: uuidSchema.nullable().optional(),
  medidaDescricao: z.string().trim().max(255).nullable().optional(),
  quantidadeMedida: decimalSchema.nullable().optional(),
  energiaKcal: decimalSchema.nullable().optional(),
  proteinaG: decimalSchema.nullable().optional(),
  lipidiosG: decimalSchema.nullable().optional(),
  carboidratoG: decimalSchema.nullable().optional(),
  fibraG: decimalSchema.nullable().optional(),
  sodioMg: decimalSchema.nullable().optional(),
});

/**
 * Refeição cadastrada (receita) dentro de um item do plano: o "alimento
 * especial" da ficha. Os alimentos da receita são um snapshot (mesmo
 * formato do substituto): nome, gramas e nutrientes da porção no momento
 * em que a receita entrou no plano. Receita preparada não tem alimentos —
 * `itens` vem vazio e os macros do item são os gravados na receita.
 */
export const refeicaoEspecialPlanoSchema = z.object({
  refeicaoId: uuidSchema,
  nome: z.string().trim().min(1).max(255),
  descricao: z.string().trim().max(255).nullable().optional(),
  tipo: z.enum(TIPO_REFEICAO),
  itens: z.array(substitutoPlanoSchema),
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

  /**
   * Refeição cadastrada (receita) que entrou no plano como UM item de uma
   * refeição do dia — um "alimento especial": os alimentos da receita
   * vivem dentro dele, com quantidade ajustável, e ele NÃO cria uma nova
   * refeição do dia. É um snapshot como o item: os valores nutricionais
   * do item correspondem à soma dos alimentos da receita na porção
   * informada, e mudar a receita depois não altera este plano.
   */
  refeicaoEspecial: refeicaoEspecialPlanoSchema.nullable().optional(),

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
