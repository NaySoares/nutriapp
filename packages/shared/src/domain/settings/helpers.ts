import type { Settings } from "./types.js";

export type Expediente = Pick<
  Settings,
  "horaInicioExpediente" | "horaFimExpediente" | "diasAtendimento"
>;

function paraMinutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function diaDaSemana(dataISO: string): number {
  const [ano, mes, dia] = dataISO.split("-").map(Number);
  return new Date(ano!, mes! - 1, dia!).getDay();
}

/**
 * Verifica se um agendamento cai fora do expediente configurado. Não bloqueia
 * nada por si só — o cliente usa o resultado para pedir confirmação.
 */
export function isForaDoExpediente(
  dataISO: string,
  horario: string,
  duracaoMin: number,
  expediente: Expediente,
): { fora: boolean; motivo?: string } {
  if (!expediente.diasAtendimento.includes(diaDaSemana(dataISO))) {
    return { fora: true, motivo: "fora dos dias de atendimento" };
  }

  const inicio = paraMinutos(horario);
  const fim = inicio + duracaoMin;
  if (
    inicio < paraMinutos(expediente.horaInicioExpediente) ||
    fim > paraMinutos(expediente.horaFimExpediente)
  ) {
    return { fora: true, motivo: "fora do horário de expediente" };
  }

  return { fora: false };
}

/** Horas (fracionárias) entre agora e a data/hora da consulta. Negativo = já passou. */
export function horasAteConsulta(
  dataISO: string,
  horario: string,
  agora: Date = new Date(),
): number {
  const [ano, mes, dia] = dataISO.split("-").map(Number);
  const [hora, minuto] = horario.split(":").map(Number);
  const consulta = new Date(ano!, mes! - 1, dia!, hora ?? 0, minuto ?? 0);
  return (consulta.getTime() - agora.getTime()) / 3_600_000;
}

/**
 * Texto curto com o total de horas do expediente, ex.: "8 horas de
 * expediente". Devolve `valido: false` quando o fim não é depois do início.
 */
export function formatarExpediente(
  inicio: string,
  fim: string,
): { valido: boolean; texto: string } {
  const totalMin = paraMinutos(fim) - paraMinutos(inicio);
  if (totalMin <= 0) {
    return {
      valido: false,
      texto: "Horário inválido: o fim precisa ser depois do início.",
    };
  }
  const horas = Math.floor(totalMin / 60);
  const minutos = totalMin % 60;
  const partes: string[] = [];
  if (horas > 0) partes.push(`${horas} ${horas === 1 ? "hora" : "horas"}`);
  if (minutos > 0)
    partes.push(`${minutos} ${minutos === 1 ? "minuto" : "minutos"}`);
  return { valido: true, texto: `${partes.join(" e ")} de expediente` };
}
