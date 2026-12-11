import type { z } from "zod";
import type {
  AppointmentCreateInput as AppointmentCreateInputSchema,
  appointmentCreateSchema,
  appointmentUpdateSchema,
  atendimentosSchema,
} from "./schemas.js";
import type { STATUS_AGENDAMENTO } from "./constants.js";
import type { LancamentoFinanceiroRecord } from "../finance/types.js";

export type Atendimentos = z.infer<typeof atendimentosSchema>;
export type AppointmentStatus = (typeof STATUS_AGENDAMENTO)[number];

export type AppointmentRecord = {
  id: string;
  nutricionistaId: string;
  pacienteId: string | null;
  pacienteNome: string;
  data: string;
  horario: string;
  duracao: number;
  atendimento: AppointmentCreate["atendimento"];
  tipoConsulta: AppointmentCreate["tipoConsulta"];
  local: AppointmentCreate["local"];
  note: string | null;
  status: AppointmentStatus;
  criadoEm: Date;
  atualizadoEm: Date;
};

export type AppointmentCreate = z.infer<typeof appointmentCreateSchema>;
export type AppointmentUpdate = z.infer<typeof appointmentUpdateSchema>;
export type AppointmentCreateInput = z.infer<typeof AppointmentCreateInputSchema>;
export type AppointmentUpdateInput = AppointmentUpdate;

export type CreateAppointmentResult =
  | { success: true; data: AppointmentRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "SCHEDULE_CONFLICT" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type ListAppointmentsResult =
  | { success: true; data: AppointmentRecord[] }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

/**
 * Próxima consulta futura válida de um paciente (status confirmado ou
 * aguardando confirmação, em data/hora posterior à referência): usada
 * pelo aviso de agendamento duplicado no formulário de agendamento.
 * `data` é null quando não há nenhuma.
 */
export type FindUpcomingAppointmentResult =
  | { success: true; data: AppointmentRecord | null }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdateAppointmentResult =
  | {
      success: true;
      data: AppointmentRecord;
      /** Lançamento criado ao concluir a consulta (só quando há financeiro). */
      lancamento?: LancamentoFinanceiroRecord | null;
    }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" }
  | { success: false; reason: "SCHEDULE_CONFLICT" };

export type DeleteAppointmentResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "NAO_CANCELADA" }
  | { success: false; reason: "PERSONA_INVALIDA" };
