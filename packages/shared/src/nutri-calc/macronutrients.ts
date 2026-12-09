import type { MealListData, MealRecord } from "../domain/meal/index.js";

type Macronutrients = Pick<
  MealRecord,
  | "energiaKcal"
  | "proteinaG"
  | "carboidratoG"
  | "lipidiosG"
  | "fibraG"
  | "sodioMg"
>;

export type NutrientesPorcao = Macronutrients;

const arredondar2 = (valor: number) => Math.round(valor * 100) / 100;

/**
 * Distribuição de macros padrão (50% carboidrato, 30% proteína, 20%
 * gordura), usada como alvo quando o plano não define a sua própria.
 * É só um padrão de exibição — nunca é gravado como dado do plano.
 */
export const DISTRIBUICAO_MACROS_PADRAO = {
  carboidratoPct: 50,
  proteinaPct: 30,
  gorduraPct: 20,
} as const;

/**
 * Metas de macros em gramas para um alvo energético, dada a distribuição
 * do plano (carboidrato e proteína: 4 kcal/g; gordura: 9 kcal/g).
 */
export function metasMacros(
  alvoKcal: number,
  distribuicao: { carboidratoPct: number; proteinaPct: number; gorduraPct: number },
): { proteinaG: number; carboidratoG: number; lipidiosG: number } {
  return {
    proteinaG: arredondar2((alvoKcal * distribuicao.proteinaPct) / 100 / 4),
    carboidratoG: arredondar2((alvoKcal * distribuicao.carboidratoPct) / 100 / 4),
    lipidiosG: arredondar2((alvoKcal * distribuicao.gorduraPct) / 100 / 9),
  };
}

/**
 * Valores nutricionais de `gramas` de um alimento cujos valores são dados
 * por `porcaoReferencia` gramas. Nutriente ausente (null) continua null —
 * nunca vira zero, para o plano saber que o dado não existe.
 */
export function nutrientesParaGramas(
  valores: NutrientesPorcao,
  porcaoReferencia: number,
  gramas: number,
): NutrientesPorcao {
  const fator = gramas / porcaoReferencia;
  const converter = (valor: number | null) =>
    valor === null ? null : arredondar2(valor * fator);
  return {
    energiaKcal: converter(valores.energiaKcal),
    proteinaG: converter(valores.proteinaG),
    carboidratoG: converter(valores.carboidratoG),
    lipidiosG: converter(valores.lipidiosG),
    fibraG: converter(valores.fibraG),
    sodioMg: converter(valores.sodioMg),
  };
}

/** Soma os nutrientes de uma lista (null soma como 0, como em calculateMacronutrients). */
export function somarNutrientes(valores: NutrientesPorcao[]): {
  energiaKcal: number;
  proteinaG: number;
  carboidratoG: number;
  lipidiosG: number;
  fibraG: number;
  sodioMg: number;
} {
  const total = {
    energiaKcal: 0,
    proteinaG: 0,
    carboidratoG: 0,
    lipidiosG: 0,
    fibraG: 0,
    sodioMg: 0,
  };
  for (const item of valores) {
    total.energiaKcal = arredondar2(total.energiaKcal + (item.energiaKcal ?? 0));
    total.proteinaG = arredondar2(total.proteinaG + (item.proteinaG ?? 0));
    total.carboidratoG = arredondar2(total.carboidratoG + (item.carboidratoG ?? 0));
    total.lipidiosG = arredondar2(total.lipidiosG + (item.lipidiosG ?? 0));
    total.fibraG = arredondar2(total.fibraG + (item.fibraG ?? 0));
    total.sodioMg = arredondar2(total.sodioMg + (item.sodioMg ?? 0));
  }
  return total;
}

type MacronutrientInput = Pick<
  MealListData["itens"][number],
  "gramas" | "alimento"
>;

/** Nutriente sem valor (null) num item de plano, para o resumo de dados ausentes. */
export type DadoAusente = {
  alimento: string;
  nutriente: string;
};

const NUTRIENTE_LABELS = {
  energiaKcal: "Energia",
  proteinaG: "Proteína",
  lipidiosG: "Lipídios",
  carboidratoG: "Carboidrato",
  fibraG: "Fibra",
  sodioMg: "Sódio",
} as const;

/**
 * Lista os nutrientes ausentes (null) dos itens de um plano: um item por
 * nutriente sem valor. Nunca inventa zero — o resumo mostra o que falta.
 */
export function listarDadosAusentes(
  itens: ({ alimentoNome: string } & NutrientesPorcao)[],
): DadoAusente[] {
  const ausentes: DadoAusente[] = [];
  for (const item of itens) {
    (Object.keys(NUTRIENTE_LABELS) as (keyof typeof NUTRIENTE_LABELS)[]).forEach(
      (campo) => {
        if (item[campo] === null) {
          ausentes.push({
            alimento: item.alimentoNome,
            nutriente: NUTRIENTE_LABELS[campo],
          });
        }
      },
    );
  }
  return ausentes;
}

export function calculateMacronutrients(
  items: MacronutrientInput[]
): Macronutrients {
  const total = items.reduce(
    (total, item) => {
      const factor = item.gramas / item.alimento.porcaoReferencia;
      const food = item.alimento;

      total.energiaKcal += (food.energiaKcal ?? 0) * factor;
      total.proteinaG += (food.proteinaG ?? 0) * factor;
      total.carboidratoG += (food.carboidratoG ?? 0) * factor;
      total.lipidiosG += (food.lipidiosG ?? 0) * factor;
      total.fibraG += (food.fibraG ?? 0) * factor;
      total.sodioMg += (food.sodioMg ?? 0) * factor;

      return total;
    },
    {
      energiaKcal: 0,
      proteinaG: 0,
      carboidratoG: 0,
      lipidiosG: 0,
      fibraG: 0,
      sodioMg: 0,
    }
  );

  return {
    energiaKcal: Math.round(total.energiaKcal),
    proteinaG: Number(total.proteinaG.toFixed(2)),
    carboidratoG: Number(total.carboidratoG.toFixed(2)),
    lipidiosG: Number(total.lipidiosG.toFixed(2)),
    fibraG: Number(total.fibraG.toFixed(2)),
    sodioMg: Number(total.sodioMg.toFixed(2)),
  };
}