import { PatientCreateInput, PatientUpdateInput, PatientRecord, PatientSelect, PatientRepositoryPage, PatientFilters, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE} from "@salgaapp/shared";
import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "paciente">;

export type PatientRepository = ReturnType<typeof createPatientRepository>;

const patientSelect: PatientSelect = {
  id: true,
  cpf: true,
  nutricionistaId: true,
  nome: true,
  dataNascimento: true,
  sexo: true,
  contato: true,
  email: true,
  telefone: true,
  profissao: true,
  objetivo: true,
  metaPesoKg: true,
  metaPesoData: true,
  arquivadoEm: true,
  status: true,
  criadoEm: true,
  atualizadoEm: true,
};

const ownerSelect = {
  id: true,
  nome: true,
  contato: true,
  dataNascimento: true,
  sexo: true,
  status: true,
} satisfies Prisma.PacienteSelect;

type Row = Prisma.PacienteGetPayload<{ select: typeof patientSelect }>;

const toRecord = (row: Row): PatientRecord => ({
  ...row,
  email: row.email ?? null,
  telefone: row.telefone ?? null,
  profissao: row.profissao ?? null,
  objetivo: row.objetivo ?? null,
  metaPesoKg: row.metaPesoKg?.toNumber() ?? null,
  metaPesoData: row.metaPesoData ?? null,
  arquivadoEm: row.arquivadoEm ?? null,
});

export function createPatientRepository(db: Db) {

  const findPatientOwner = async (
    nutritionistId: string,
    patientId: string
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

    createPatient: async (nutritionistId: string, data: PatientCreateInput): Promise<PatientRecord> => {
      const row = await db.paciente.create({
        data: { nutricionistaId: nutritionistId, ...data },
        select: patientSelect,
      });
      return toRecord(row);
    },

    async listPatients(nutritionistId: string, includeArchived = false, filters: PatientFilters): Promise<PatientRepositoryPage> {
      const pageSize = Math.min(Math.max(filters.pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
      const page = Math.max(filters.page ?? 1, 1);

      const where: Prisma.PacienteWhereInput = {
          nutricionistaId: nutritionistId,
          arquivadoEm: includeArchived ? undefined : null,
          ...(filters.q ? { nome: { contains: filters.q, mode: "insensitive" } } : {}),
      };

      const [rows, total] = await Promise.all([
        db.paciente.findMany({
          where,
          orderBy: [{ nome: "asc" }, {id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: patientSelect,
        }),
        db.paciente.count({ where }),
      ]);

      return { items: rows.map(toRecord), total, page, pageSize };
    },

    findPatient: async (nutritionistId: string, patientId: string): Promise<PatientRecord | null> => {
      const row = await db.paciente.findFirst({
        where: { id: patientId, nutricionistaId: nutritionistId },
        select: patientSelect,
      });
      return row ? toRecord(row) : null;
    },

    updatePatient: async (nutritionistId: string, patientId: string, data: Partial<PatientUpdateInput>) => {
      const patient = await db.paciente.update({
        where: { id: patientId, nutricionistaId: nutritionistId, arquivadoEm: null },
        data,
      });

      return toRecord(patient);
    },

    archivePatient: async (nutritionistId: string, patientId: string): Promise<boolean> =>
      (
        await db.paciente.updateMany({
          where: { id: patientId, nutricionistaId: nutritionistId, arquivadoEm: null },
          data: { arquivadoEm: new Date() },
        })
      ).count === 1,

    // Des-arquiva: só restaura quem está arquivado (arquivadoEm não
    // nulo). Devolve o registro atualizado, ou null quando o paciente
    // não existe, não pertence ao nutricionista ou já está ativo — o
    // service mapeia os três casos para NOT_FOUND, como no arquivamento.
    restorePatient: async (nutritionistId: string, patientId: string): Promise<PatientRecord | null> => {
      const restored = await db.paciente.updateMany({
        where: { id: patientId, nutricionistaId: nutritionistId, arquivadoEm: { not: null } },
        data: { arquivadoEm: null },
      });
      if (restored.count !== 1) return null;

      const row = await db.paciente.findFirst({
        where: { id: patientId, nutricionistaId: nutritionistId },
        select: patientSelect,
      });
      return row ? toRecord(row) : null;
    },
  };
}