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
};

export type NutritionalMetrics = {
  tmbKcal: number;
  getKcal: number;
  imc: number;
  formulaUsada: TmbFormula;
  fatorUsado: number;
  /** Relação cintura/quadril. null sem cintura e quadril. */
  rcq: number | null;
  /** % de gordura (Jackson & Pollock 4 dobras + Siri). null sem as 4 dobras. */
  percentualGordura: number | null;
  massaMagraKg: number | null;
  massaGordaKg: number | null;
};

/** Classificação do IMC (OMS): < 18,5 baixo peso; < 25 eutrófico; < 30 sobrepeso; >= 30 obesidade. */
export type ClassificacaoImc = "baixo_peso" | "eutrofico" | "sobrepeso" | "obesidade";
