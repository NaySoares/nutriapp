import type { Prisma, PrismaClient } from "@prisma/client";
import type { MeasurementRecord, MeasurementSelect } from "../types/measurement.js";

type Db = Pick<PrismaClient, "paciente" | "medicao">;
export type MeasurementRepository = ReturnType<typeof createMeasurementRepository>;

const measurementSelect: MeasurementSelect = {
  id: true,
  pacienteId: true,
  data: true,
  pesoKg: true,
  alturaCm: true,
  circunferencias: true,
  dobrasCutaneas: true,
  nivelAtividade: true,
  tmbKcal: true,
  getKcal: true,
  imc: true,
  rcq: true,
  percentualGordura: true,
  massaMagraKg: true,
  massaGordaKg: true,
  formulaUsada: true,
  fatorUsado: true,
  formulaGordura: true,
  aguaCorporalPct: true,
  gorduraVisceral: true,
  massaMuscularKg: true,
  observacao: true,
  consultaId: true,
  registradoPorId: true,
  criadoEm: true,
  atualizadoEm: true,
};

const ownerSelect = {
  id: true,
  dataNascimento: true,
  sexo: true,
} as const;

async function findOwnedMeasurement(
  prisma: Db,
  nutritionistId: string,
  measurementId: string,
): Promise<MeasurementRecord | null> {
  const measurement = await prisma.medicao.findFirst({
    where: { id: measurementId },
    select: measurementSelect,
  });

  if (!measurement) return null;

  const owner = await prisma.paciente.findFirst({
    where: {
      id: measurement.pacienteId,
      nutricionistaId: nutritionistId,
    },
    select: ownerSelect,
  });

  return owner ? measurement : null;
}

export function createMeasurementRepository(db: Db) {
  const findPatientOwner = async (
    nutritionistId: string,
    patientId: string,
  ) =>
    db.paciente.findFirst({
      where: {
        id: patientId,
        nutricionistaId: nutritionistId,
      },
      select: ownerSelect,
    });

  return {
    findPatientOwner,

    createMeasurement: async (
      patientId: string,
      data: Omit<Prisma.MedicaoUncheckedCreateInput, "pacienteId">,
    ): Promise<MeasurementRecord> =>
      db.medicao.create({
        data: { ...data, pacienteId: patientId },
        select: measurementSelect,
      }),

    listMeasurements: async (
      nutritionistId: string,
      patientId: string,
    ): Promise<MeasurementRecord[]> => {
      const owner = await findPatientOwner(nutritionistId, patientId);

      return owner
        ? db.medicao.findMany({
            where: { pacienteId: patientId },
            orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
            select: measurementSelect,
          })
        : [];
    },

    findMeasurement: (
      nutritionistId: string,
      measurementId: string,
    ): Promise<MeasurementRecord | null> =>
      findOwnedMeasurement(db, nutritionistId, measurementId),

    /** Se o paciente tem ao menos uma medição (só a existência importa). */
    hasMeasurements: async (
      nutritionistId: string,
      patientId: string,
    ): Promise<boolean> => {
      const owner = await findPatientOwner(nutritionistId, patientId);
      if (!owner) return false;
      const row = await db.medicao.findFirst({
        where: { pacienteId: patientId },
        select: { id: true },
      });
      return row !== null;
    },

    updateMeasurement: async (
      nutritionistId: string,
      measurementId: string,
      data: Prisma.MedicaoUncheckedUpdateInput,
    ): Promise<MeasurementRecord | null> => {
      const owned = await findOwnedMeasurement(
        db,
        nutritionistId,
        measurementId,
      );

      return owned
        ? db.medicao.update({
            where: { id: measurementId },
            data,
            select: measurementSelect,
          })
        : null;
    },

    deleteMeasurement: async (
      nutritionistId: string,
      measurementId: string,
    ): Promise<boolean> => {
      const owned = await findOwnedMeasurement(
        db,
        nutritionistId,
        measurementId,
      );

      if (!owned) return false;

      await db.medicao.delete({
        where: { id: measurementId },
      });

      return true;
    },
  };
}
