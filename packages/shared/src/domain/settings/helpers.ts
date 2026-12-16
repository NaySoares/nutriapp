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

/** Um horário livre sugerido para um novo agendamento. */
export type HorarioSugerido = {
  /** AAAA-MM-DD */
  data: string;
  /** HH:mm */
  horario: string;
};

/** Agendamento existente, na forma mínima para checar sobreposição. */
export type AgendamentoExistente = {
  data: string;
  horario: string;
  duracao: number;
  status?: string;
};

/** Grade dos inícios sugeridos: sempre em múltiplos de 15 minutos. */
const GRADE_SUGESTAO_MIN = 15;

function arredondarParaGrade(minutos: number): number {
  return Math.ceil(minutos / GRADE_SUGESTAO_MIN) * GRADE_SUGESTAO_MIN;
}

function formatarHorario(minutos: number): string {
  const hora = Math.floor(minutos / 60);
  const minuto = minutos % 60;
  return `${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`;
}

function somarDias(dataISO: string, dias: number): string {
  const [ano, mes, dia] = dataISO.split("-").map(Number);
  const data = new Date(Date.UTC(ano!, mes! - 1, dia! + dias));
  return data.toISOString().slice(0, 10);
}

/**
 * Próximos horários livres para um novo agendamento (sugestões do modal).
 *
 * Critério:
 * - a busca parte de `aPartirDe` (data + horário inclusivos; quem chama
 *   passa "agora" no fuso das Configurações, ou o início do expediente
 *   da data escolhida no formulário, quando ela é futura);
 * - só dias de atendimento e dentro do expediente das Configurações
 *   (`diasAtendimento`, `horaInicioExpediente`, `horaFimExpediente`), com
 *   a consulta terminando até o fim do expediente;
 * - inícios em grade de 15 minutos; depois de um horário sugerido, o
 *   próximo candidato é o fim dele + `intervaloEntreConsultasMin`,
 *   arredondado para a grade;
 * - um candidato é descartado se sobrepõe um agendamento existente
 *   (qualquer status, menos "cancelada" — mesmo critério da checagem de
 *   conflito da API) ou se invade o intervalo entre consultas antes ou
 *   depois dele; nesse caso a busca pula para o fim desse agendamento
 *   + intervalo, arredondado para a grade;
 * - a duração considerada é a do formulário (`duracaoMin`), que nasce
 *   com `duracaoConsultaPadraoMin` das Configurações;
 * - o horizonte é de `horizonteDias` dias a partir da data inicial
 *   (padrão 30): se houver menos horários livres que `quantidade`
 *   (padrão 3) nesse período, devolve só os que existem (pode ser
 *   nenhum) — quem chama avisa e o preenchimento manual continua livre.
 */
export function proximosHorariosLivres(opcoes: {
  aPartirDe: HorarioSugerido;
  duracaoMin: number;
  expediente: Expediente & Pick<Settings, "intervaloEntreConsultasMin">;
  agendamentos: readonly AgendamentoExistente[];
  quantidade?: number;
  horizonteDias?: number;
}): HorarioSugerido[] {
  const quantidade = opcoes.quantidade ?? 3;
  const horizonteDias = opcoes.horizonteDias ?? 30;
  const inicioExpediente = paraMinutos(opcoes.expediente.horaInicioExpediente);
  const fimExpediente = paraMinutos(opcoes.expediente.horaFimExpediente);
  const intervalo = opcoes.expediente.intervaloEntreConsultasMin;
  const duracao = opcoes.duracaoMin;

  if (
    quantidade <= 0 ||
    duracao <= 0 ||
    fimExpediente - inicioExpediente < duracao ||
    opcoes.expediente.diasAtendimento.length === 0
  ) {
    return [];
  }

  const ocupadosPorData = new Map<string, { inicio: number; fim: number }[]>();
  for (const agendamento of opcoes.agendamentos) {
    if (agendamento.status === "cancelada") continue;
    const inicio = paraMinutos(agendamento.horario);
    const lista = ocupadosPorData.get(agendamento.data) ?? [];
    lista.push({ inicio, fim: inicio + agendamento.duracao });
    ocupadosPorData.set(agendamento.data, lista);
  }
  for (const lista of ocupadosPorData.values()) {
    lista.sort((a, b) => a.inicio - b.inicio);
  }

  const sugeridos: HorarioSugerido[] = [];
  for (
    let deslocamento = 0;
    deslocamento < horizonteDias && sugeridos.length < quantidade;
    deslocamento++
  ) {
    const data = somarDias(opcoes.aPartirDe.data, deslocamento);
    if (!opcoes.expediente.diasAtendimento.includes(diaDaSemana(data))) {
      continue;
    }

    let candidato =
      deslocamento === 0
        ? Math.max(
            inicioExpediente,
            arredondarParaGrade(paraMinutos(opcoes.aPartirDe.horario)),
          )
        : inicioExpediente;
    // O início do expediente pode não cair na grade (ex.: 08:10): o
    // primeiro candidato do dia também respeita a grade de 15 minutos.
    candidato = arredondarParaGrade(candidato);

    const ocupados = ocupadosPorData.get(data) ?? [];
    while (
      candidato + duracao <= fimExpediente &&
      sugeridos.length < quantidade
    ) {
      const fimCandidato = candidato + duracao;
      const conflito = ocupados.find(
        (ocupado) =>
          candidato < ocupado.fim + intervalo &&
          ocupado.inicio < fimCandidato + intervalo,
      );
      if (conflito) {
        candidato = arredondarParaGrade(conflito.fim + intervalo);
        continue;
      }
      sugeridos.push({ data, horario: formatarHorario(candidato) });
      candidato = arredondarParaGrade(fimCandidato + intervalo);
    }
  }

  return sugeridos;
}
