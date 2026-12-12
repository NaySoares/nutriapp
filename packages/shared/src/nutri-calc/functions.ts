import { LIMITS } from "./constants.js";
import type {
  Circunferencias,
  ClassificacaoImc,
  DobrasCutaneas,
  FormulaGordura,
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

export const FORMULA_GORDURA_LABELS: Record<FormulaGordura, string> = {
  jackson_pollock_4: "Jackson & Pollock — 4 dobras",
  jackson_pollock_7: "Jackson & Pollock — 7 dobras",
  faulkner: "Faulkner — 4 dobras",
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
 * % de gordura corporal a partir das dobras cutâneas, pela fórmula
 * escolhida (padrão: Jackson & Pollock, 4 dobras).
 *
 * - Jackson & Pollock (4 ou 7 dobras): densidade corporal pela equação
 *   generalizada de Jackson & Pollock (1978), com a soma das dobras do
 *   protocolo, e conversão para % de gordura pela equação de Siri.
 *   A equação é a mesma forma nos dois protocolos; muda a soma.
 * - Faulkner (1968): direto da soma das mesmas 4 dobras, sem densidade
 *   e sem idade/sexo: %G = 0,153 × Σ + 5,783.
 *
 * Exige as dobras do protocolo; sem alguma delas, devolve null em vez
 * de estimar com dado incompleto.
 */
export function calculatePercentualGordura(input: {
  dobrasCutaneas: DobrasCutaneas;
  idade: number;
  sexo: NutriCalcInput["sexo"];
  formulaGordura?: FormulaGordura;
}): number | null {
  const formula = input.formulaGordura ?? "jackson_pollock_4";
  const { tricipital, subescapular, supraIliaca, abdominal } =
    input.dobrasCutaneas;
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

  if (formula === "faulkner") {
    const soma = tricipital + subescapular + supraIliaca + abdominal;
    return 0.153 * soma + 5.783;
  }

  validateRange("idade", input.idade, LIMITS.idade.min, LIMITS.idade.max);
  if (input.sexo !== "M" && input.sexo !== "F") {
    throw new RangeError("Sexo deve ser M ou F.");
  }

  let soma = tricipital + subescapular + supraIliaca + abdominal;
  if (formula === "jackson_pollock_7") {
    const { peitoral, axilarMedia, coxa } = input.dobrasCutaneas;
    if (
      peitoral === undefined
      || axilarMedia === undefined
      || coxa === undefined
    ) {
      return null;
    }
    validateDobra("peitoral", peitoral);
    validateDobra("axilarMedia", axilarMedia);
    validateDobra("coxa", coxa);
    soma += peitoral + axilarMedia + coxa;
  }

  const densidade = input.sexo === "M"
    ? 1.112 - 0.00043499 * soma + 0.00000055 * soma * soma - 0.00028826 * input.idade
    : 1.097 - 0.00046971 * soma + 0.00000056 * soma * soma - 0.00012828 * input.idade;
  if (!(densidade > 0)) {
    throw new RangeError("Não foi possível estimar o percentual de gordura com esses valores.");
  }
  return 495 / densidade - 450;
}

/**
 * Progresso da meta de peso: do peso inicial (primeira medição) até a
 * meta, com o peso atual no meio. Funciona para perder e para ganhar
 * peso. Devolve o progresso em % (0–100), o quanto falta em kg e se a
 * meta foi atingida. A comparação usa os valores exatos, sem
 * arredondar: a meta só é atingida com o peso atual exatamente na
 * meta — passar dela na direção certa NÃO conta como atingida
 * (67,9 kg com meta de 68 kg não bateu a meta, nem perdendo nem
 * ganhando; ultrapassar é passar do ponto, não chegar nele). A
 * direção da meta (perder/ganhar, pelo peso inicial) vale para o
 * progresso e o restante, não para o "atingida". Sem peso inicial
 * ou sem meta, o progresso é null.
 */
export function calcularProgressoMeta(
  pesoInicialKg: number | null | undefined,
  pesoAtualKg: number | null | undefined,
  metaPesoKg: number | null | undefined,
): {
  progressoPct: number;
  restanteKg: number;
  atingida: boolean;
} | null {
  if (
    pesoInicialKg === null
    || pesoInicialKg === undefined
    || pesoAtualKg === null
    || pesoAtualKg === undefined
    || metaPesoKg === null
    || metaPesoKg === undefined
  ) {
    return null;
  }
  const total = metaPesoKg - pesoInicialKg;
  // Só o peso exato da meta conta como atingida: sem arredondar e sem
  // tratar "passou da meta" como "chegou na meta".
  const atingida = pesoAtualKg === metaPesoKg;
  if (total === 0) {
    return {
      progressoPct: atingida ? 100 : 0,
      restanteKg: atingida ? 0 : Math.abs(metaPesoKg - pesoAtualKg),
      atingida,
    };
  }
  const avancado = pesoAtualKg - pesoInicialKg;
  const progresso = (avancado / total) * 100;
  return {
    progressoPct: Math.min(100, Math.max(0, progresso)),
    restanteKg: atingida ? 0 : Math.abs(metaPesoKg - pesoAtualKg),
    atingida,
  };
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
  const formulaGordura = input.formulaGordura ?? "jackson_pollock_4";
  const percentualGordura = calculatePercentualGordura({
    dobrasCutaneas: input.dobrasCutaneas ?? {},
    idade: input.idade,
    sexo: input.sexo,
    formulaGordura,
  });
  return {
    tmbKcal: calculateTmb(input, input.formula),
    getKcal: calculateGet(input),
    imc: calculateImc(input),
    formulaUsada: input.formula,
    fatorUsado: input.fatorAtividade,
    formulaGordura,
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
