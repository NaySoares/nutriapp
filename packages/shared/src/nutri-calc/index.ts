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
export {
  ajustarDistribuicaoMacros,
  calculateMacronutrients,
  compararSubstituto,
  DISTRIBUICAO_MACROS_PADRAO,
  listarDadosAusentes,
  metasMacros,
  nutrientesParaGramas,
  somarNutrientes,
  TOLERANCIA_COMPATIBILIDADE_SUBSTITUTO_PCT,
} from "./macronutrients.js";
export type {
  CampoComparacaoSubstituto,
  CampoDistribuicaoMacros,
  ComparacaoMacroSubstituto,
  ComparacaoSubstituto,
  DadoAusente,
  NutrientesPorcao,
} from "./macronutrients.js";
export type {
  Circunferencias,
  ClassificacaoImc,
  DistribuicaoMacros,
  DobrasCutaneas,
  FormulaGordura,
  GetInput,
  NutriCalcInput,
  NutritionalMetrics,
  TmbFormula,
} from "./types.js";
