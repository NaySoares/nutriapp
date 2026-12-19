import {
  ATENDIMENTOS_LABELS,
  LOCAIS_LABELS,
  TIPOS_CONSULTA_LABELS,
  type ProximaConsultaPaciente,
} from "@salgaapp/shared";
import { textosInicio } from "./textos";

/**
 * Formatação para as telas do paciente: datas em pt-BR e os rótulos da
 * próxima consulta a partir dos códigos da API (rótulos do shared, com
 * o próprio código como reserva — nunca texto inventado).
 */

/** "2026-12-19" → "19/12/2026". */
export function formatarDataCurta(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return dia && mes && ano ? `${dia}/${mes}/${ano}` : data;
}

/** "2026-12-19" → "sábado, 19 de dezembro" (data civil, sem fuso). */
export function formatarDataExtenso(data: string): string {
  const [ano, mes, dia] = data.split("-").map(Number);
  if (!ano || !mes || !dia) return data;
  const texto = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(ano, mes - 1, dia)));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** ISO com hora → "18/12/2026" no aparelho do paciente. */
export function formatarDataHoraCurta(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return data.toLocaleDateString("pt-BR");
}

function rotulo(
  mapa: Record<string, string>,
  codigo: string,
): string {
  return mapa[codigo] ?? codigo;
}

/** "Consulta de retorno · Consultório · Confirmada" */
export function descreverConsulta(consulta: ProximaConsultaPaciente): string {
  const status =
    consulta.status === "confirmada"
      ? textosInicio.resumo.consultaConfirmada
      : textosInicio.resumo.consultaAguardando;
  return [
    rotulo(TIPOS_CONSULTA_LABELS, consulta.tipoConsulta),
    rotulo(LOCAIS_LABELS, consulta.local),
    rotulo(ATENDIMENTOS_LABELS, consulta.atendimento),
    status,
  ].join(" · ");
}
