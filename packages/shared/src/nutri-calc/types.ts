type Sex = "M" | "F";

export type TmbFormula = "mifflin" | "harris_benedict";

export type NutriCalcInput = {
  pesoKg: number;
  alturaCm: number;
  idade: number;
  sexo: Sex;
};

export type GetInput = NutriCalcInput & {
  fatorAtividade: number;
  formula: TmbFormula;
};

export type NutritionalMetrics = {
  tmbKcal: number;
  getKcal: number;
  imc: number;
  formulaUsada: TmbFormula;
  fatorUsado: number;
};
