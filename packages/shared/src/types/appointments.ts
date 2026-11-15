import { z } from "zod";

// duplicado por causa da circular dependency entre appointments.ts e index.ts
export const sexSchema = z.enum(["M", "F"]);
export const ATENDIMENTOS = {
  PARTICULAR: "particular",
  HOSPITALAR: "hospitalar",
} as const;

export const ATENDIMENTOS_LABELS = {
  particular: "Particular",
  hospitalar: "Hospitalar",
} as const;

export const atendimentosSchema = z.enum([
  ATENDIMENTOS.PARTICULAR,
  ATENDIMENTOS.HOSPITALAR,
]);
export type Atendimentos = z.infer<typeof atendimentosSchema>;

export const TIPOS_CONSULTA = [
  "consulta_de_retorno",
  "avaliacao_nutricional",
  "acompanhamento",
  "revisao_de_plano",
  "primeira_consulta",
] as const;

export const LOCAIS = [
  "consultorio",
  "online",
  "hospital",
] as const;

export const UPCOMING_STATUSES = [
  "confirmada",
  "aguardando_confirmacao",
] as const;

export const PAST_STATUSES = [
  "concluida",
  "falta",
] as const;

export const STATUS_AGENDAMENTO = [
  "confirmada",
  "aguardando_confirmacao",
  "concluida",
  "falta",
  "cancelada",
] as const;

export const TIPOS_CONSULTA_LABELS = {
  consulta_de_retorno: "Consulta de retorno",
  avaliacao_nutricional: "Avaliação nutricional",
  acompanhamento: "Acompanhamento",
  revisao_de_plano: "Revisão do plano",
  primeira_consulta: "Primeira consulta",
} as const;

export const LOCAIS_LABELS = {
  consultorio: "Consultório",
  online: "Online",
  hospital: "Hospital",
} as const;

export const STATUS_AGENDAMENTO_LABELS = {
  confirmada: "Confirmada",
  aguardando_confirmacao: "Aguardando confirmação",
  concluida: "Concluída",
  falta: "Falta",
  cancelada: "Cancelada",
} as const;

export const DURATION_APPOINTMENT = [
  30, 45, 50, 60, 90
] as const;

export const DURATION_APPOINTMENT_LABELS = {
  30: "30 minutos",
  45: "45 minutos",
  50: "50 minutos",
  60: "1 hora",
  90: "1 hora e meia"
} as const;

export type AppointmentStatus = (typeof STATUS_AGENDAMENTO)[number];

export type AppointmentRecord = {
  id: string;
  nutricionistaId: string;
  pacienteId: string | null;
  pacienteNome: string;
  data: string; // YYYY-MM-DD
  horario: string; // HH:mm
  duracao: number; // minutos
  atendimento: AppointmentCreate["atendimento"];
  tipoConsulta: AppointmentCreate["tipoConsulta"];
  local: AppointmentCreate["local"];
  note: string | null;
  status: AppointmentStatus;
  criadoEm: Date;
  atualizadoEm: Date;
};

// ---------- Campos ----------
const dataSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use o formato AAAA-MM-DD.")
  .refine((value) => {
    // rejeita datas que casam o formato mas não existem (ex.: 2026-02-31)
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "Data inválida.");

const horarioSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato HH:mm.");

// ---------- Create ----------

export const appointmentCreateSchema = z.object({
  pacienteId: z.string().uuid().optional(),
  pacienteNome: z.string().trim().min(1, "Informe o paciente.").max(120),
  data: dataSchema,
  horario: horarioSchema,
  duracao: z.number().int().positive(),
  atendimento: atendimentosSchema,
  tipoConsulta: z.enum(TIPOS_CONSULTA),
  local: z.enum(LOCAIS),
  note: z.string().trim().max(500).nullable().optional(),
  contato: z.string().trim().max(120)
});

export type AppointmentCreate = z.infer<typeof appointmentCreateSchema>;

export const AppointmentCreateInput = z.object({
  pacienteId: z.string().uuid().optional(),
  paciente: z.string().trim().min(1, "Informe o paciente.").max(120),
  data: dataSchema,
  dataNascimento: dataSchema,
  sexo: sexSchema,
  horario: horarioSchema,
  duracao: z.number().int().positive(),
  atendimento: atendimentosSchema,
  tipoConsulta: z.enum(TIPOS_CONSULTA),
  local: z.enum(LOCAIS),
  note: z.string().trim().max(500).nullable().optional(),
  contato: z.string().trim().max(120)
})

// ---------- Update ----------
const appointmentUpdateBase = appointmentCreateSchema.partial().extend({
  status: z.enum(STATUS_AGENDAMENTO).optional(),
});

export type AppointmentUpdate = z.infer<typeof appointmentUpdateBase>;

export const appointmentUpdateSchema: z.ZodType<AppointmentUpdate> =
  appointmentUpdateBase.refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    { message: "Informe ao menos um campo para atualizar." }
  );

export const appointmentIdSchema = z.string().uuid();


export type AppointmentCreateInput = z.infer<typeof AppointmentCreateInput>;
export type AppointmentUpdateInput = z.infer<typeof appointmentUpdateSchema>;


export type CreateAppointmentResult =
  | { success: true; data: AppointmentRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "SCHEDULE_CONFLICT" }
  | { success: false; reason: "PATIENT_NOT_FOUND" };

export type ListAppointmentsResult =
  | { success: true; data: AppointmentRecord[] }
  | { success: false; reason: "UNAUTHORIZED" }

export type UpdateAppointmentResult =
  | { success: true; data: AppointmentRecord }
  | { success: false; reason: "UNAUTHORIZED"}
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }

export type DeleteAppointmentResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED"}
  | { success: false; reason: "NOT_FOUND" }