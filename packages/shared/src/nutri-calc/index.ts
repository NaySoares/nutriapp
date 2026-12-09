export { DEFAULT_ACTIVITY_FACTORS } from "./constants.js";
export {
  calculateAge,
  calculateGet,
  calculateImc,
  calculateNutritionalMetrics,
  calculatePercentualGordura,
  calculateRcq,
  calculateTmb,
  calcularProgressoMeta,
  classificarImc,
  CLASSIFICACAO_IMC_LABELS,
  FORMULA_GORDURA_LABELS,
} from "./functions.js";
export { calculateMacronutrients, nutrientesParaGramas, somarNutrientes } from "./macronutrients.js";
export type { NutrientesPorcao } from "./macronutrients.js";
export type {
  Circunferencias,
  ClassificacaoImc,
  DobrasCutaneas,
  FormulaGordura,
  GetInput,
  NutriCalcInput,
  NutritionalMetrics,
  TmbFormula,
} from "./types.js";
