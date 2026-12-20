import { z } from "zod";
import {
  ATENDIMENTOS,
  LOCAIS,
  STATUS_AGENDAMENTO,
  TIPOS_CONSULTA,
} from "./constants.js";
import { conclusaoFinanceiraSchema } from "../finance/schemas.js";

export const sexSchema = z.enum(["M", "F"]);

export const atendimentosSchema = z.enum([
  ATENDIMENTOS.PARTICULAR,
  ATENDIMENTOS.HOSPITALAR,
]);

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
  // Obrigatório e não vazio: sem paciente selecionado, o agendamento
  // cadastra o paciente com estes dados, e o cadastro exige contato
  // (patientCreateSchema). O formulário já exigia o campo.
  contato: z.string().trim().min(1, "Informe o contato.").max(120)
});

const appointmentUpdateBase = appointmentCreateSchema.partial().extend({
  status: z.enum(STATUS_AGENDAMENTO).optional(),
  /**
   * Dados do lançamento financeiro criado ao concluir a consulta. Só é
   * considerado quando o status final é "concluida" e o atendimento é
   * particular; nos demais casos é ignorado.
   */
  financeiro: conclusaoFinanceiraSchema.optional(),
});

export const appointmentUpdateSchema = appointmentUpdateBase.refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  { message: "Informe ao menos um campo para atualizar." }
);

export const appointmentIdSchema = z.string().uuid();
