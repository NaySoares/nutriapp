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

type MacronutrientInput = Pick<
  MealListData["itens"][number],
  "gramas" | "alimento"
>;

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