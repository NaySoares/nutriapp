import { z } from "zod";
import {
  LOCAIS,
  STATUS_AGENDAMENTO,
  TIPOS_CONSULTA,
} from "../appointments/constants.js";
import {
  ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS,
  ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS,
  HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS,
  HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS,
} from "../settings/constants.js";
import type { Expediente } from "../settings/helpers.js";
import type { Settings } from "../settings/types.js";

/**
 * Consultas do paciente no aplicativo (pacote 8 — ver
 * docs/decisoes.md): histórico, marcar nova nos horários livres do
 * expediente da nutricionista vinculada, remarcar e cancelar com
 * prazo. Reaproveita o agendamento existente (`agendamentos`): a
 * consulta marcada pelo aplicativo nasce `aguardando_confirmacao` e
 * aparece na agenda dela como qualquer outra — sem tabela nova.
 *
 * Regras (as mesmas na API e no aplicativo, daqui):
 * - Marcar/remarcar só em dia e horário de atendimento
 *   (Configurações dela), em inícios de grade de 15 minutos, sem
 *   sobrepor outra consulta nem invadir o intervalo entre consultas.
 * - Antecedência mínima e horizonte para marcar/remarcar vêm das
 *   Configurações dela (`antecedenciaMarcacaoPacienteHoras`, de 0 a
 *   72h, padrão 2h; `horizonteMarcacaoPacienteDias`, de 7 a 180 dias,
 *   padrão 60) — fechamento do aplicativo, 2026-12-19. Remarcar
 *   confere os dois no horário novo; cancelar não usa nenhum dos
 *   dois, só o prazo abaixo.
 * - Cancelar/remarcar até `avisoCancelamentoHoras` antes da consulta
 *   (Configurações dela; 0 desativa o prazo, vale até o início).
 *   Perto demais, o aplicativo orienta falar com a nutricionista —
 *   na agenda dela o mesmo limite só pede confirmação, porque quem
 *   decide ali é ela.
 * - Atendimento pausado (somente-leitura dela após a carência) pausa
 *   marcar nova e remarcar; consultas já marcadas ficam, histórico
 *   fica e cancelar continua permitido (decisão de 2026-12-19).
 * - Lembrete: a antecedência configurada nas Configurações dela vai
 *   na resposta (`lembreteAntecedenciaHoras`) e a tela destaca a
 *   próxima consulta.
 */

/** Grade dos inícios oferecidos ao paciente (minutos). */
export const GRADE_HORARIOS_PACIENTE_MIN = 15;

/**
 * Tipos que o paciente pode escolher ao marcar. `primeira_consulta`
 * só entra para quem ainda não teve consulta realizada (a API monta
 * `tiposDisponiveis` e confere na criação).
 */
export const TIPOS_CONSULTA_PACIENTE = TIPOS_CONSULTA;
export type TipoConsultaPaciente = (typeof TIPOS_CONSULTA)[number];

/**
 * Locais que o paciente pode escolher. Hospital fica de fora: o
 * atendimento hospitalar é institucional e quem agenda é a
 * nutricionista.
 */
export const LOCAIS_CONSULTA_PACIENTE = ["consultorio", "online"] as const;
export type LocalConsultaPaciente =
  (typeof LOCAIS_CONSULTA_PACIENTE)[number];
// Garante que os locais do paciente continuam sendo locais da agenda.
const _locaisValidos: readonly (typeof LOCAIS)[number][] =
  LOCAIS_CONSULTA_PACIENTE;
void _locaisValidos;

const dataSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use o formato AAAA-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "Data inválida.");

const horarioSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato HH:mm.");

export const consultaPacienteIdSchema = z.string().uuid();

/** Marcar consulta nova (`POST /paciente/consultas`). */
export const marcarConsultaPacienteInputSchema = z.object({
  data: dataSchema,
  horario: horarioSchema,
  tipoConsulta: z.enum(TIPOS_CONSULTA_PACIENTE),
  local: z.enum(LOCAIS_CONSULTA_PACIENTE),
  /** Recado opcional para a nutricionista (vai na observação). */
  observacao: z.string().trim().max(500).nullable().optional(),
});
export type MarcarConsultaPacienteInput = z.infer<
  typeof marcarConsultaPacienteInputSchema
>;

/** Remarcar (`POST /paciente/consultas/:id/remarcar`). */
export const remarcarConsultaPacienteInputSchema = z.object({
  data: dataSchema,
  horario: horarioSchema,
});
export type RemarcarConsultaPacienteInput = z.infer<
  typeof remarcarConsultaPacienteInputSchema
>;

/** Horários livres de um dia (`GET /paciente/consultas/horarios`). */
export const horariosConsultaPacienteQuerySchema = z.object({
  data: dataSchema,
  /** Ao remarcar, a própria consulta não bloqueia os horários. */
  remarcandoId: consultaPacienteIdSchema.optional(),
});
export type HorariosConsultaPacienteQuery = z.infer<
  typeof horariosConsultaPacienteQuerySchema
>;

/**
 * Uma consulta como o paciente vê: sem nome/contato (são dele), sem a
 * observação interna da agenda. `podeCancelar`/`podeRemarcar` já vêm
 * derivados do status e do prazo; remarcar ainda depende do
 * atendimento ativo (perfil) e a API confere tudo de novo.
 */
export const consultaPacienteSchema = z.object({
  id: z.string().uuid(),
  data: dataSchema,
  horario: horarioSchema,
  duracaoMin: z.number().int().positive(),
  tipoConsulta: z.enum(TIPOS_CONSULTA),
  local: z.enum(LOCAIS),
  status: z.enum(STATUS_AGENDAMENTO),
  podeCancelar: z.boolean(),
  podeRemarcar: z.boolean(),
});
export type ConsultaPaciente = z.infer<typeof consultaPacienteSchema>;

/** Regras da agenda dela que a tela mostra e a API aplica. */
export const regrasConsultaPacienteSchema = z.object({
  /** Prazo para cancelar/remarcar (horas antes; 0 = até o início). */
  avisoCancelamentoHoras: z.number().int().min(0),
  antecedenciaMinimaHoras: z
    .number()
    .int()
    .min(ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS)
    .max(ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS),
  horizonteDias: z
    .number()
    .int()
    .min(HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS)
    .max(HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS),
  duracaoMin: z.number().int().positive(),
  diasAtendimento: z.array(z.number().int().min(0).max(6)),
  horaInicioExpediente: horarioSchema,
  horaFimExpediente: horarioSchema,
  /**
   * Antecedência do lembrete de consulta configurada por ela, ou
   * null com o lembrete desligado. Gancho do pacote 10 (push).
   */
  lembreteAntecedenciaHoras: z.number().int().min(0).nullable(),
  tiposDisponiveis: z.array(z.enum(TIPOS_CONSULTA_PACIENTE)),
  locaisDisponiveis: z.array(z.enum(LOCAIS_CONSULTA_PACIENTE)),
});
export type RegrasConsultaPaciente = z.infer<
  typeof regrasConsultaPacienteSchema
>;

/** `GET /paciente/consultas`: próximas (asc) e histórico (desc). */
export const consultasPacienteResponseSchema = z.object({
  proximas: z.array(consultaPacienteSchema),
  historico: z.array(consultaPacienteSchema),
  regras: regrasConsultaPacienteSchema,
});
export type ConsultasPacienteResponse = z.infer<
  typeof consultasPacienteResponseSchema
>;

/** `GET /paciente/consultas/horarios?data=AAAA-MM-DD`. */
export const horariosConsultaPacienteResponseSchema = z.object({
  data: dataSchema,
  /** False quando o dia não é dia de atendimento dela. */
  diaAtendimento: z.boolean(),
  duracaoMin: z.number().int().positive(),
  /** Inícios livres (HH:mm), em ordem. */
  horarios: z.array(horarioSchema),
});
export type HorariosConsultaPacienteResponse = z.infer<
  typeof horariosConsultaPacienteResponseSchema
>;

/** Resposta de marcar/remarcar/cancelar: a consulta como ficou. */
export const consultaPacienteResponseSchema = z.object({
  consulta: consultaPacienteSchema,
});
export type ConsultaPacienteResponse = z.infer<
  typeof consultaPacienteResponseSchema
>;

// --- Horários livres do dia ---

function paraMinutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function formatarHorario(minutos: number): string {
  const hora = Math.floor(minutos / 60);
  const minuto = minutos % 60;
  return `${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`;
}

function diaDaSemana(dataISO: string): number {
  const [ano, mes, dia] = dataISO.split("-").map(Number);
  return new Date(Date.UTC(ano!, mes! - 1, dia!)).getUTCDay();
}

/**
 * Todos os inícios livres de um dia para o paciente marcar.
 *
 * Mesmo critério das sugestões da agenda
 * (`proximosHorariosLivres`), enumerando o dia inteiro em vez de
 * sugerir poucos: só dia de atendimento, dentro do expediente com a
 * consulta terminando até o fim, grade de 15 minutos, sem sobrepor
 * agendamento existente (menos canceladas) nem invadir o intervalo
 * entre consultas antes ou depois dele. `aPartirDeHorario` é o
 * início mínimo do dia (quem chama aplica a antecedência mínima
 * quando o dia é hoje).
 */
export function horariosLivresDoDia(opcoes: {
  data: string;
  duracaoMin: number;
  expediente: Expediente & Pick<Settings, "intervaloEntreConsultasMin">;
  agendamentos: readonly {
    horario: string;
    duracao: number;
    status?: string;
  }[];
  aPartirDeHorario?: string;
}): { diaAtendimento: boolean; horarios: string[] } {
  const { expediente, duracaoMin } = opcoes;
  if (!expediente.diasAtendimento.includes(diaDaSemana(opcoes.data))) {
    return { diaAtendimento: false, horarios: [] };
  }
  const inicioExpediente = paraMinutos(expediente.horaInicioExpediente);
  const fimExpediente = paraMinutos(expediente.horaFimExpediente);
  const intervalo = expediente.intervaloEntreConsultasMin;
  if (duracaoMin <= 0 || fimExpediente - inicioExpediente < duracaoMin) {
    return { diaAtendimento: true, horarios: [] };
  }

  const ocupados = opcoes.agendamentos
    .filter((agendamento) => agendamento.status !== "cancelada")
    .map((agendamento) => {
      const inicio = paraMinutos(agendamento.horario);
      return { inicio, fim: inicio + agendamento.duracao };
    });

  const minimo = Math.max(
    inicioExpediente,
    opcoes.aPartirDeHorario ? paraMinutos(opcoes.aPartirDeHorario) : 0,
  );
  const primeiro =
    Math.ceil(minimo / GRADE_HORARIOS_PACIENTE_MIN) *
    GRADE_HORARIOS_PACIENTE_MIN;

  const horarios: string[] = [];
  for (
    let candidato = primeiro;
    candidato + duracaoMin <= fimExpediente;
    candidato += GRADE_HORARIOS_PACIENTE_MIN
  ) {
    const fimCandidato = candidato + duracaoMin;
    const conflito = ocupados.some(
      (ocupado) =>
        candidato < ocupado.fim + intervalo &&
        ocupado.inicio < fimCandidato + intervalo,
    );
    if (!conflito) horarios.push(formatarHorario(candidato));
  }
  return { diaAtendimento: true, horarios };
}
