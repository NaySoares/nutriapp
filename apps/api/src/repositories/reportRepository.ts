import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "agendamento" | "paciente" | "medicao">;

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

const measurementSelect = {
  pacienteId: true,
  data: true,
  pesoKg: true,
  alturaCm: true,
  imc: true,
  tmbKcal: true,
  getKcal: true,
  circunferencias: true,
  rcq: true,
  percentualGordura: true,
  massaMagraKg: true,
  massaGordaKg: true,
  formulaGordura: true,
  aguaCorporalPct: true,
  gorduraVisceral: true,
  massaMuscularKg: true,
} satisfies Prisma.MedicaoSelect;

type MeasurementRow = Prisma.MedicaoGetPayload<{
  select: typeof measurementSelect;
}>;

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

    /**
     * Último IMC registrado de cada paciente ativo (uma linha por
     * paciente, a medição mais recente). Pacientes sem medição não
     * aparecem — o chamador conta a diferença como "sem medição".
     */
    findLatestImcByPatient: async (
      nutritionistId: string,
    ): Promise<{ pacienteId: string; imc: number }[]> => {
      const rows = await db.medicao.findMany({
        where: {
          paciente: { nutricionistaId: nutritionistId, arquivadoEm: null },
        },
        orderBy: [{ pacienteId: "asc" }, { data: "desc" }],
        distinct: ["pacienteId"],
        select: { pacienteId: true, imc: true },
      });
      return rows.map((row) => ({
        pacienteId: row.pacienteId,
        imc: row.imc.toNumber(),
      }));
    },

    /**
     * Medições do período, lidas direto da tabela `medicoes`. O contexto
     * de medições (CRUD) está desativado, mas a tabela existe desde a
     * migração inicial e segue legível para relatórios — nenhuma medição
     * nova é criada por aqui. Só pacientes ativos do nutricionista.
     */
    findMeasurementsInPeriod: async (
      nutritionistId: string,
      filtros: { inicio: string; fim: string; pacienteId?: string },
    ): Promise<MeasurementRow[]> =>
      db.medicao.findMany({
        where: {
          data: {
            gte: new Date(`${filtros.inicio}T00:00:00.000Z`),
            lte: new Date(`${filtros.fim}T00:00:00.000Z`),
          },
          ...(filtros.pacienteId
            ? { pacienteId: filtros.pacienteId }
            : {}),
          paciente: { nutricionistaId: nutritionistId, arquivadoEm: null },
        },
        orderBy: [{ pacienteId: "asc" }, { data: "asc" }],
        select: measurementSelect,
      }),
  };
}
