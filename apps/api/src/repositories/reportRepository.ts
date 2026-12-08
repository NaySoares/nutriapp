import type { PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "agendamento" | "paciente">;

export type ReportRepository = ReturnType<typeof createReportRepository>;

/** Última consulta concluída e próximo agendamento de um paciente. */
export type PatientActivity = {
  pacienteId: string;
  ultimaConcluida: string | null; // AAAA-MM-DD
  proximoAgendamento: string | null; // AAAA-MM-DD
};

export type ActivePatientBasic = {
  id: string;
  nome: string;
  contato: string;
};

const paraData = (data: Date): string => data.toISOString().slice(0, 10);

export function createReportRepository(db: Db) {
  return {
    /**
     * Pacientes com ao menos uma consulta concluída antes de `inicio`
     * (para distinguir "novos pacientes" no período).
     */
    findCompletedPatientIdsBefore: async (
      nutritionistId: string,
      inicio: string,
    ): Promise<Set<string>> => {
      const rows = await db.agendamento.findMany({
        where: {
          nutricionistaId: nutritionistId,
          status: "concluida",
          data: { lt: new Date(`${inicio}T00:00:00.000Z`) },
          pacienteId: { not: null },
        },
        distinct: ["pacienteId"],
        select: { pacienteId: true },
      });
      return new Set(
        rows
          .map((row) => row.pacienteId)
          .filter((id): id is string => id !== null),
      );
    },

    /** Pacientes ativos (não arquivados) com dados básicos. */
    listActivePatients: async (
      nutritionistId: string,
    ): Promise<ActivePatientBasic[]> =>
      db.paciente.findMany({
        where: { nutricionistaId: nutritionistId, arquivadoEm: null },
        orderBy: { nome: "asc" },
        select: { id: true, nome: true, contato: true },
      }),

    /**
     * Atividade de cada paciente: última consulta concluída e próximo
     * agendamento (confirmado ou aguardando confirmação, a partir de hoje).
     * Pacientes sem agendamento relevante não aparecem no mapa.
     */
    findPatientActivity: async (
      nutritionistId: string,
      hoje: string,
    ): Promise<Map<string, PatientActivity>> => {
      const rows = await db.agendamento.findMany({
        where: {
          nutricionistaId: nutritionistId,
          pacienteId: { not: null },
          status: { in: ["concluida", "confirmada", "aguardando_confirmacao"] },
        },
        orderBy: [{ data: "asc" }, { horario: "asc" }],
        select: { pacienteId: true, data: true, status: true },
      });

      const activity = new Map<string, PatientActivity>();
      for (const row of rows) {
        if (!row.pacienteId) continue;
        const data = paraData(row.data);
        const current = activity.get(row.pacienteId) ?? {
          pacienteId: row.pacienteId,
          ultimaConcluida: null,
          proximoAgendamento: null,
        };
        if (row.status === "concluida") {
          // Ordenado por data crescente: a última concluída é a maior.
          current.ultimaConcluida = data;
        } else if (
          data >= hoje &&
          current.proximoAgendamento === null
        ) {
          // Ordenado por data crescente: o primeiro futuro é o próximo.
          current.proximoAgendamento = data;
        }
        activity.set(row.pacienteId, current);
      }
      return activity;
    },
  };
}
