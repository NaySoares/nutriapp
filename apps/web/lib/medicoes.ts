import {
  CLASSIFICACAO_IMC_LABELS,
  FORMULA_GORDURA_LABELS,
  type ClassificacaoImc,
  type FormulaGordura,
  type MeasurementCreateInput,
  type MeasurementRecord,
  type MeasurementUpdateInput,
  type PatientRecord,
} from "@salgaapp/shared";
import { apiRequest } from "./api";
import { confirmarAcaoEmPersona } from "./persona";

/** Erro de confirmação recusada: a mutação não foi nem tentada. */
export class PersonaConfirmacaoRecusada extends Error {
  constructor() {
    super("Alteração cancelada.");
    this.name = "PersonaConfirmacaoRecusada";
  }
}

/** Confirmação dupla em modo persona; fora dele, não faz nada. */
async function confirmar(acao: string): Promise<void> {
  if (!(await confirmarAcaoEmPersona(acao))) {
    throw new PersonaConfirmacaoRecusada();
  }
}

export type {
  FormulaGordura,
  MeasurementCreateInput,
  MeasurementRecord,
  MeasurementUpdateInput,
  PatientRecord,
};

export const FORMULAS_GORDURA = (
  Object.entries(FORMULA_GORDURA_LABELS) as [FormulaGordura, string][]
).map(([valor, rotulo]) => ({ valor, rotulo }));

export const NIVEIS_ATIVIDADE = [
  ["sedentario", "Sedentário"],
  ["leve", "Leve"],
  ["moderado", "Moderado"],
  ["ativo", "Ativo"],
  ["muito_ativo", "Muito ativo"],
] as const;

export type NivelAtividade = (typeof NIVEIS_ATIVIDADE)[number][0];

export const NIVEL_ATIVIDADE_LABELS: Record<NivelAtividade, string> =
  Object.fromEntries(NIVEIS_ATIVIDADE) as Record<NivelAtividade, string>;

export function rotuloClassificacaoImc(
  classificacao: ClassificacaoImc,
): string {
  return CLASSIFICACAO_IMC_LABELS[classificacao];
}

/** "2026-12-08" -> "08/12/2026" (sem passar por Date, sem fuso). */
export function formatarDataBr(data: string): string {
  const [ano, mes, dia] = data.split("-");
  if (!ano || !mes || !dia) return data;
  return `${dia}/${mes}/${ano}`;
}

/** Hoje no fuso local, em AAAA-MM-DD (para o valor inicial do formulário). */
export function hojeLocal(): string {
  return new Date().toLocaleDateString("en-CA");
}

export async function listarMedicoes(
  pacienteId: string,
): Promise<MeasurementRecord[]> {
  const response = await apiRequest<{ medicoes: MeasurementRecord[] }>(
    `/patients/${pacienteId}/measurements`,
  );
  return response.medicoes;
}

export async function criarMedicao(
  pacienteId: string,
  input: MeasurementCreateInput,
): Promise<MeasurementRecord> {
  await confirmar("Esta medição altera os dados desse nutricionista");
  const response = await apiRequest<{ medicao: MeasurementRecord }>(
    `/patients/${pacienteId}/measurements`,
    { method: "POST", data: input },
  );
  return response.medicao;
}

export async function atualizarMedicao(
  medicaoId: string,
  input: MeasurementUpdateInput,
): Promise<MeasurementRecord> {
  await confirmar("Esta alteração muda os dados desse nutricionista");
  const response = await apiRequest<{ medicao: MeasurementRecord }>(
    `/measurements/${medicaoId}`,
    { method: "PATCH", data: input },
  );
  return response.medicao;
}

export async function excluirMedicao(medicaoId: string): Promise<void> {
  await confirmar("Esta exclusão altera os dados desse nutricionista");
  await apiRequest(`/measurements/${medicaoId}`, { method: "DELETE" });
}

export async function buscarPaciente(
  pacienteId: string,
): Promise<PatientRecord> {
  const response = await apiRequest<{ paciente: PatientRecord }>(
    `/patients/${pacienteId}`,
  );
  return response.paciente;
}

/** Atualiza só a meta de peso do paciente (peso-alvo e data-alvo). */
export async function atualizarMetaPeso(
  pacienteId: string,
  meta: { metaPesoKg: number; metaPesoData?: string },
): Promise<PatientRecord> {
  await confirmar("Esta alteração muda os dados desse nutricionista");
  const response = await apiRequest<{ paciente: PatientRecord }>(
    `/patients/${pacienteId}`,
    { method: "PATCH", data: meta },
  );
  return response.paciente;
}
