import type { Prisma, PrismaClient } from "@prisma/client";
import type { AppointmentCreate, AppointmentRecord, AppointmentStatus, AppointmentUpdate } from "@nutriapp/shared";

type Db = Pick<PrismaClient, "agendamento">;

export type AppointmentFilters = {
  from?: string; // YYYY-MM-DD, inclusivo
  to?: string; // YYYY-MM-DD, inclusivo
  status?: AppointmentStatus;
};

type AppointmentSlot = Pick<AppointmentCreate, "data" | "horario" | "duracao">;
type AppointmentRow = Prisma.AgendamentoGetPayload<{ select: typeof appointmentSelect }>;

export type AppointmentRepository = ReturnType<typeof createAppointmentRepository>;

const appointmentSelect = {
  id: true,
  nutricionistaId: true,
  pacienteId: true,
  pacienteNome: true,
  data: true,
  horario: true,
  duracao: true,
  atendimento: true,
  tipoConsulta: true,
  local: true,
  observacao: true,
  status: true,
  criadoEm: true,
  atualizadoEm: true,
} satisfies Prisma.AgendamentoSelect;

const INITIAL_STATUS: AppointmentStatus = "aguardando_confirmacao";

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const toRecord = (appointment: AppointmentRow): AppointmentRecord => ({
  id: appointment.id,
  nutricionistaId: appointment.nutricionistaId,
  pacienteId: appointment.pacienteId,
  pacienteNome: appointment.pacienteNome,
  data: appointment.data.toISOString().slice(0, 10),
  horario: appointment.horario,
  duracao: appointment.duracao,
  atendimento: appointment.atendimento,
  tipoConsulta: appointment.tipoConsulta,
  local: appointment.local,
  note: appointment.observacao,
  status: appointment.status,
  criadoEm: appointment.criadoEm,
  atualizadoEm: appointment.atualizadoEm,
});

export function createAppointmentRepository(db: Db) {

  const findAppointment = async (nutritionistId: string, appointmentId: string) =>
    db.agendamento.findFirst({
      where: { id: appointmentId, nutricionistaId: nutritionistId },
      select: appointmentSelect,
    }).then((appointment) => appointment ? toRecord(appointment) : null);

  return {
    createAppointment: (nutritionistId: string, patientId: string | null, data: AppointmentCreate) =>
      db.agendamento.create({
        data: {
          pacienteNome: data.pacienteNome,
          contato: data.contato,
          data: new Date(`${data.data}T00:00:00.000Z`),
          horario: data.horario,
          duracao: data.duracao,
          atendimento: data.atendimento,
          tipoConsulta: data.tipoConsulta,
          local: data.local,
          observacao: data.note,
          nutricionista: {
            connect: { id: nutritionistId },
          },
          ...(patientId
            ? {
                paciente: {
                  connect: { id: patientId },
                },
              }
            : {}),
          status: INITIAL_STATUS,
        },
        select: appointmentSelect,
      }).then(toRecord),

    // todo: adicionar uma quantidade padrão de agendamentos por página e paginação
    listAppointments: async (nutritionistId: string, filters: AppointmentFilters = {}) =>
      db.agendamento.findMany({
        where: {
          nutricionistaId: nutritionistId,
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.from || filters.to
            ? { data: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } }
            : {}),
        },
        orderBy: [{ data: "asc" }, { horario: "asc" }],
        select: appointmentSelect,
      }).then((appointments) => appointments.map(toRecord)),

    findAppointment,

    updateAppointment: async (nutritionistId: string, appointmentId: string, data: Partial<AppointmentUpdate>) => {
      const { note, data: appointmentDate, ...rest } = data;
      const result = await db.agendamento.updateMany({
        where: { id: appointmentId, nutricionistaId: nutritionistId },
        data: {
          ...rest,
          ...(appointmentDate ? { data: new Date(`${appointmentDate}T00:00:00.000Z`) } : {}),
          ...(note !== undefined ? { observacao: note } : {}),
        },
      });
      return result.count === 1 ? findAppointment(nutritionistId, appointmentId) : null;
    },

    deleteAppointment: async (nutritionistId: string, appointmentId: string) =>
      (
        await db.agendamento.deleteMany({
          where: { id: appointmentId, nutricionistaId: nutritionistId },
        })
      ).count === 1,

    findConflicts: async (nutritionistId: string, slot: AppointmentSlot, excludeAppointmentId?: string) => {
      const sameDay = await db.agendamento.findMany({
        where: {
          nutricionistaId: nutritionistId,
          data: new Date(`${slot.data}T00:00:00.000Z`),
          status: { not: "cancelada" },
          ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
        },
        orderBy: [{ horario: "asc" }],
        select: appointmentSelect,
      });

      const start = toMinutes(slot.horario);
      const end = start + slot.duracao;

      return sameDay.filter((other) => {
        const otherStart = toMinutes(other.horario);
        const otherEnd = otherStart + other.duracao;
        return start < otherEnd && otherStart < end;
      });
    },
  };
}