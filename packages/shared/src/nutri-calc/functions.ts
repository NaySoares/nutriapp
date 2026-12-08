import { LIMITS } from "./constants.js";
import type {
  Circunferencias,
  ClassificacaoImc,
  DobrasCutaneas,
  GetInput,
  NutriCalcInput,
  NutritionalMetrics,
  TmbFormula,
} from "./types.js";

export const CLASSIFICACAO_IMC_LABELS: Record<ClassificacaoImc, string> = {
  baixo_peso: "Baixo peso",
  eutrofico: "Faixa de referência",
  sobrepeso: "Sobrepeso",
  obesidade: "Obesidade",
};

export function calculateTmb(input: NutriCalcInput, formula: TmbFormula): number {
  validateBodyInput(input);

  if (formula === "mifflin") {
    return 10 * input.pesoKg
      + 6.25 * input.alturaCm
      - 5 * input.idade
      + (input.sexo === "M" ? 5 : -161);
  }

  if (formula === "harris_benedict") {
    return input.sexo === "M"
      ? 88.362 + 13.397 * input.pesoKg + 4.799 * input.alturaCm - 5.677 * input.idade
      : 447.593 + 9.247 * input.pesoKg + 3.098 * input.alturaCm - 4.33 * input.idade;
  }

  throw new RangeError(`Fórmula não suportada: ${formula}`);
}

export function calculateGet(input: GetInput): number {
  validateFactor(input.fatorAtividade);
  return calculateTmb(input, input.formula) * input.fatorAtividade;
}

export function calculateImc(input: NutriCalcInput): number {
  validateBodyInput(input);
  const alturaMetros = input.alturaCm / 100;
  return input.pesoKg / (alturaMetros * alturaMetros);
}

export function classificarImc(imc: number): ClassificacaoImc {
  if (!Number.isFinite(imc)) throw new RangeError("IMC deve ser um número finito.");
  if (imc < 18.5) return "baixo_peso";
  if (imc < 25) return "eutrofico";
  if (imc < 30) return "sobrepeso";
  return "obesidade";
}

/** Relação cintura/quadril. Exige as duas medidas. */
export function calculateRcq(circunferencias: Circunferencias): number | null {
  const { cintura, quadril } = circunferencias;
  if (cintura === undefined || quadril === undefined) return null;
  validateCircunferencia("cintura", cintura);
  validateCircunferencia("quadril", quadril);
  return cintura / quadril;
}

/**
 * % de gordura corporal pela equação de Jackson & Pollock (4 dobras:
 * tricipital, subescapular, supra-ilíaca e abdominal) com a equação de
 * Siri para converter densidade em % de gordura. Exige as 4 dobras;
 * sem alguma delas, devolve null em vez de estimar com dado incompleto.
 */
export function calculatePercentualGordura(input: {
  dobrasCutaneas: DobrasCutaneas;
  idade: number;
  sexo: NutriCalcInput["sexo"];
}): number | null {
  const { tricipital, subescapular, supraIliaca, abdominal } = input.dobrasCutaneas;
  if (
    tricipital === undefined
    || subescapular === undefined
    || supraIliaca === undefined
    || abdominal === undefined
  ) {
    return null;
  }
  validateDobra("tricipital", tricipital);
  validateDobra("subescapular", subescapular);
  validateDobra("supraIliaca", supraIliaca);
  validateDobra("abdominal", abdominal);
  validateRange("idade", input.idade, LIMITS.idade.min, LIMITS.idade.max);
  if (input.sexo !== "M" && input.sexo !== "F") {
    throw new RangeError("Sexo deve ser M ou F.");
  }

  const soma = tricipital + subescapular + supraIliaca + abdominal;
  const densidade = input.sexo === "M"
    ? 1.112 - 0.00043499 * soma + 0.00000055 * soma * soma - 0.00028826 * input.idade
    : 1.097 - 0.00046971 * soma + 0.00000056 * soma * soma - 0.00012828 * input.idade;
  if (!(densidade > 0)) {
    throw new RangeError("Não foi possível estimar o percentual de gordura com esses valores.");
  }
  return 495 / densidade - 450;
}

/** Idade em anos completos na data de referência (AAAA-MM-DD). */
export function calculateAge(dataNascimento: string, dataReferencia: string): number {
  const nascimento = new Date(`${dataNascimento}T00:00:00.000Z`);
  const referencia = new Date(`${dataReferencia}T00:00:00.000Z`);
  if (Number.isNaN(nascimento.getTime()) || Number.isNaN(referencia.getTime())) {
    throw new RangeError("Datas inválidas para calcular a idade.");
  }
  let idade = referencia.getUTCFullYear() - nascimento.getUTCFullYear();
  const antesDoAniversario = referencia.getUTCMonth() < nascimento.getUTCMonth()
    || (referencia.getUTCMonth() === nascimento.getUTCMonth()
      && referencia.getUTCDate() < nascimento.getUTCDate());
  if (antesDoAniversario) idade -= 1;
  return idade;
}

export function calculateNutritionalMetrics(input: GetInput): NutritionalMetrics {
  const percentualGordura = calculatePercentualGordura({
    dobrasCutaneas: input.dobrasCutaneas ?? {},
    idade: input.idade,
    sexo: input.sexo,
  });
  return {
    tmbKcal: calculateTmb(input, input.formula),
    getKcal: calculateGet(input),
    imc: calculateImc(input),
    formulaUsada: input.formula,
    fatorUsado: input.fatorAtividade,
    rcq: calculateRcq(input.circunferencias ?? {}),
    percentualGordura,
    massaMagraKg: percentualGordura === null
      ? null
      : input.pesoKg * (1 - percentualGordura / 100),
    massaGordaKg: percentualGordura === null
      ? null
      : input.pesoKg * (percentualGordura / 100),
  };
}

function validateBodyInput(input: NutriCalcInput): void {
  validateFinite("pesoKg", input.pesoKg);
  validateFinite("alturaCm", input.alturaCm);
  validateFinite("idade", input.idade);

  validateRange("pesoKg", input.pesoKg, LIMITS.pesoKg.min, LIMITS.pesoKg.max);
  validateRange("alturaCm", input.alturaCm, LIMITS.alturaCm.min, LIMITS.alturaCm.max);
  validateRange("idade", input.idade, LIMITS.idade.min, LIMITS.idade.max);

  if (input.sexo !== "M" && input.sexo !== "F") {
    throw new RangeError("Sexo deve ser M ou F.");
  }
}

function validateFactor(factor: number): void {
  validateFinite("fatorAtividade", factor);
  if (factor <= 0) throw new RangeError("Fator de atividade deve ser maior que zero.");
}

function validateCircunferencia(name: string, value: number): void {
  validateFinite(name, value);
  validateRange(name, value, 1, 300);
}

function validateDobra(name: string, value: number): void {
  validateFinite(name, value);
  validateRange(name, value, 1, 100);
}

function validateFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} deve ser um número finito.`);
}

function validateRange(name: string, value: number, min: number, max: number): void {
  if (value < min || value > max) {
    throw new RangeError(`${name} deve estar entre ${min} e ${max}.`);
  }
}
