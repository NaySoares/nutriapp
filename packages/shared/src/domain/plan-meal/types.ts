import type { z } from "zod";
import type {
  ItemRefeicaoPlanoCreateSchema,
  ItemRefeicaoPlanoUpdateSchema,
  RefeicaoPlanoCreateSchema,
  RefeicaoPlanoUpdateSchema,
  refeicaoEspecialPlanoSchema,
  substitutoPlanoSchema,
} from "./schemas.js";

export type RefeicaoPlanoCreate = z.infer<typeof RefeicaoPlanoCreateSchema>;
export type RefeicaoPlanoUpdate = z.infer<typeof RefeicaoPlanoUpdateSchema>;

export type ItemRefeicaoPlanoCreate = z.infer<
  typeof ItemRefeicaoPlanoCreateSchema
>;

export type ItemRefeicaoPlanoUpdate = z.infer<
  typeof ItemRefeicaoPlanoUpdateSchema
>;

/** Alimento substituto de um item do plano (snapshot da porção). */
export type SubstitutoPlano = z.infer<typeof substitutoPlanoSchema>;

/**
 * Refeição cadastrada dentro de um item do plano — o "alimento especial"
 * da ficha (snapshot da receita no momento em que entrou no plano).
 */
export type RefeicaoEspecialPlano = z.infer<
  typeof refeicaoEspecialPlanoSchema
>;

/**
 * Item de uma refeição de plano, como devolvido pela API. Os valores
 * nutricionais são um SNAPSHOT no momento em que o item entrou no plano:
 * editar o alimento depois não muda o plano que já existe.
 */
export type ItemRefeicaoPlanoRecord = {
  id: string;
  alimentoId: string | null;
  alimentoNome: string;
  gramas: number;
  medidaId: string | null;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  ordem: number;
  energiaKcal: number | null;
  proteinaG: number | null;
  lipidiosG: number | null;
  carboidratoG: number | null;
  fibraG: number | null;
  sodioMg: number | null;
  /**
   * Alimentos substitutos deste item, salvos no plano. Não somam nos
   * macros do plano: os totais consideram só os itens normais.
   */
  substitutos: SubstitutoPlano[];
  /**
   * Refeição cadastrada (receita) que entrou como UM item desta refeição
   * do dia — o "alimento especial" da ficha, com os alimentos da receita
   * dentro. Null nos itens normais. Os macros do item já são a soma dos
   * alimentos da receita na porção, então os totais não mudam.
   */
  refeicaoEspecial: RefeicaoEspecialPlano | null;
};

/**
 * Refeição de um plano, como devolvida pela API. Nome, descrição, tipo e
 * valores nutricionais são um SNAPSHOT do conteúdo da receita no momento
 * em que ela entrou no plano: editar ou apagar a receita depois não muda
 * o plano que já existe. `refeicaoId` guarda só a origem (para "ver a
 * receita"); quando a receita é apagada, vira null e o snapshot permanece.
 */
export type RefeicaoPlanoRecord = {
  id: string;
  refeicaoId: string | null;
  nome: string;
  descricao: string | null;
  tipo: string;
  categoria: string;
  horario: string | null;
  ordem: number;
  porcaoGramas: number | null;
  energiaKcal: number | null;
  proteinaG: number | null;
  lipidiosG: number | null;
  carboidratoG: number | null;
  fibraG: number | null;
  sodioMg: number | null;
  itens: ItemRefeicaoPlanoRecord[];
};
