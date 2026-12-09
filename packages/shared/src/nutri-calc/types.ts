type Sex = "M" | "F";

export type TmbFormula = "mifflin" | "harris_benedict";

/**
 * Fórmula de % de gordura corporal a partir das dobras cutâneas.
 * - `jackson_pollock_4` (padrão): Jackson & Pollock, 4 dobras
 *   (tricipital, subescapular, supra-ilíaca, abdominal) + Siri.
 * - `jackson_pollock_7`: Jackson & Pollock, 7 dobras (as 4 + peitoral,
 *   axilar média e coxa) + Siri. A equação generalizada é a mesma forma
 *   da de 4 dobras; muda a soma das dobras.
 * - `faulkner`: Faulkner (1968), direto da soma das mesmas 4 dobras,
 *   sem densidade e sem idade/sexo: %G = 0,153 × Σ + 5,783.
 */
export type FormulaGordura =
  | "jackson_pollock_4"
  | "jackson_pollock_7"
  | "faulkner";

export type NutriCalcInput = {
  pesoKg: number;
  alturaCm: number;
  idade: number;
  sexo: Sex;
};

export type GetInput = NutriCalcInput & {
  fatorAtividade: number;
  formula: TmbFormula;
  /** Fórmula de % de gordura. Padrão: `jackson_pollock_4`. */
  formulaGordura?: FormulaGordura;
  /** Circunferências em cm. Só cintura + quadril entram no RCQ. */
  circunferencias?: Circunferencias;
  /** Dobras cutâneas em mm. As 4 são necessárias para o % de gordura. */
  dobrasCutaneas?: DobrasCutaneas;
};

export type Circunferencias = {
  cintura?: number;
  quadril?: number;
  braco?: number;
  coxa?: number;
};

export type DobrasCutaneas = {
  tricipital?: number;
  subescapular?: number;
  supraIliaca?: number;
  abdominal?: number;
  /** Só para Jackson & Pollock 7 dobras. */
  peitoral?: number;
  /** Só para Jackson & Pollock 7 dobras. */
  axilarMedia?: number;
  /** Só para Jackson & Pollock 7 dobras. */
  coxa?: number;
};

export type NutritionalMetrics = {
  tmbKcal: number;
  getKcal: number;
  imc: number;
  formulaUsada: TmbFormula;
  fatorUsado: number;
  /** Fórmula de % de gordura usada neste cálculo. */
  formulaGordura: FormulaGordura;
  /** Relação cintura/quadril. null sem cintura e quadril. */
  rcq: number | null;
  /** % de gordura. null sem as dobras exigidas pela fórmula escolhida. */
  percentualGordura: number | null;
  massaMagraKg: number | null;
  massaGordaKg: number | null;
};

/** Classificação do IMC (OMS): < 18,5 baixo peso; < 25 eutrófico; < 30 sobrepeso; >= 30 obesidade. */
export type ClassificacaoImc = "baixo_peso" | "eutrofico" | "sobrepeso" | "obesidade";

/**
 * Distribuição de macros de um plano, em % das calorias-alvo.
 * Carboidrato e proteína valem 4 kcal/g; gordura, 9 kcal/g. A soma dos
 * três percentuais é sempre 100 (validado pelo schema do plano).
 */
export type DistribuicaoMacros = {
  carboidratoPct: number;
  proteinaPct: number;
  gorduraPct: number;
};
