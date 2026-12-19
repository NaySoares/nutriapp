import type { Prisma, PrismaClient } from "@prisma/client";
import type { AppointmentCreate, AppointmentRecord, AppointmentStatus, AppointmentUpdate } from "@salgaapp/shared";
import { UPCOMING_STATUSES, PAST_STATUSES } from "@salgaapp/shared";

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

export type PatientAppointmentSummary = {
  proximo: AppointmentRecord | null;
  ultimo: AppointmentRecord | null;
};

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
    })
  .then((appointment) => appointment ? toRecord(appointment) : null);

  const findSummaryByPatientIds = async (
    patientIds: string[],
    referenceDate: string,
    referenceTime: string
  ): Promise<Map<string, PatientAppointmentSummary>> => {
    const summaries = new Map<string, PatientAppointmentSummary>();

    if (patientIds.length === 0) return summaries;

    const [upcoming, past] = await Promise.all([
      db.agendamento.findMany({
        where: {
          pacienteId: { in: patientIds },
          status: { in: [...UPCOMING_STATUSES] },
          OR: [
            { data: { gt: new Date(`${referenceDate}T00:00:00.000Z`) } },
            {
              data: new Date(`${referenceDate}T00:00:00.000Z`),
              horario: { gt: referenceTime },
            },
          ],
        },
        distinct: ["pacienteId"],
        orderBy: [
          { pacienteId: "asc" },
          { data: "asc" },
          { horario: "asc" },
        ],
        select: appointmentSelect,
      }),

      db.agendamento.findMany({
        where: {
          pacienteId: { in: patientIds },
          status: { in: [...PAST_STATUSES] },
          OR: [
            { data: { lt: new Date(`${referenceDate}T00:00:00.000Z`) } },
            {
              data: new Date(`${referenceDate}T00:00:00.000Z`),
              horario: { lt: referenceTime },
            },
          ],
        },
        distinct: ["pacienteId"],
        orderBy: [
          { pacienteId: "asc" },
          { data: "desc" },
          { horario: "desc" },
        ],
        select: appointmentSelect,
      }),
    ]);

    for (const patientId of patientIds) {
      summaries.set(patientId, {
        proximo: null,
        ultimo: null,
      });
    }

    for (const appointment of upcoming) {
      if (appointment.pacienteId) {
        summaries.get(appointment.pacienteId)!.proximo = toRecord(appointment);
      }
    }

    for (const appointment of past) {
      if (appointment.pacienteId) {
        summaries.get(appointment.pacienteId)!.ultimo = toRecord(appointment);
      }
    }

    return summaries;
  };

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
            ? {
                data: {
                  ...(filters.from
                    ? { gte: new Date(`${filters.from}T00:00:00.000Z`) }
                    : {}),
                  ...(filters.to
                    ? { lte: new Date(`${filters.to}T00:00:00.000Z`) }
                    : {}),
                },
              }
            : {}),
        },
        orderBy: [{ data: "asc" }, { horario: "asc" }],
        select: appointmentSelect,
      }).then((appointments) => appointments.map(toRecord)),

    findAppointment,

    // Todas as consultas de um paciente na agenda da nutricionista
    // vinculada (aplicativo do paciente, pacote 8): próximas e
    // histórico saem daqui, classificados no serviço. O filtro é
    // sempre nutricionista + paciente — consulta de outro paciente
    // nunca entra.
    listByPatient: async (nutritionistId: string, patientId: string) =>
      db.agendamento.findMany({
        where: { nutricionistaId: nutritionistId, pacienteId: patientId },
        orderBy: [{ data: "asc" }, { horario: "asc" }],
        select: appointmentSelect,
      }).then((appointments) => appointments.map(toRecord)),

    // Cancela as consultas futuras do paciente (confirmadas ou aguardando
    // confirmação, em data/hora posterior à referência): usado pelo
    // arquivamento de paciente, que cancela tudo junto com o arquivamento
    // em vez de deixar consultas órfãs na agenda. Consultas passadas,
    // concluídas, com falta ou já canceladas não são tocadas.
    cancelUpcomingByPatient: async (
      nutritionistId: string,
      patientId: string,
      referenceDate: string,
      referenceTime: string
    ): Promise<number> =>
      (
        await db.agendamento.updateMany({
          where: {
            nutricionistaId: nutritionistId,
            pacienteId: patientId,
            status: { in: [...UPCOMING_STATUSES] },
            OR: [
              { data: { gt: new Date(`${referenceDate}T00:00:00.000Z`) } },
              {
                data: new Date(`${referenceDate}T00:00:00.000Z`),
                horario: { gt: referenceTime },
              },
            ],
          },
          data: { status: "cancelada" },
        })
      ).count,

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

    // Próxima consulta futura válida de um paciente: confirmada ou
    // aguardando confirmação, em data posterior à referência, ou hoje em
    // horário posterior. Canceladas, concluídas e faltas nunca voltam —
    // é o mesmo critério de "futuro" de findSummaryByPatientIds e
    // cancelUpcomingByPatient. Devolve só a mais próxima (o aviso de
    // agendamento duplicado mostra uma).
    findUpcomingByPatient: async (
      nutritionistId: string,
      patientId: string,
      referenceDate: string,
      referenceTime: string
    ): Promise<AppointmentRecord | null> => {
      const [next] = await db.agendamento.findMany({
        where: {
          nutricionistaId: nutritionistId,
          pacienteId: patientId,
          status: { in: [...UPCOMING_STATUSES] },
          OR: [
            { data: { gt: new Date(`${referenceDate}T00:00:00.000Z`) } },
            {
              data: new Date(`${referenceDate}T00:00:00.000Z`),
              horario: { gt: referenceTime },
            },
          ],
        },
        orderBy: [{ data: "asc" }, { horario: "asc" }],
        take: 1,
        select: appointmentSelect,
      });
      return next ? toRecord(next) : null;
    },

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

    findSummaryByPatientIds,

  };
}