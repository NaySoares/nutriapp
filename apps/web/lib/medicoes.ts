import {
  CLASSIFICACAO_IMC_LABELS,
  type ClassificacaoImc,
  type MeasurementCreateInput,
  type MeasurementRecord,
  type MeasurementUpdateInput,
} from "@salgaapp/shared";
import { apiRequest } from "./api";

export type { MeasurementCreateInput, MeasurementRecord, MeasurementUpdateInput };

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
  const response = await apiRequest<{ medicao: MeasurementRecord }>(
    `/measurements/${medicaoId}`,
    { method: "PATCH", data: input },
  );
  return response.medicao;
}

export async function excluirMedicao(medicaoId: string): Promise<void> {
  await apiRequest(`/measurements/${medicaoId}`, { method: "DELETE" });
}
