import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Pick<
  PrismaClient,
  "paciente" | "agendamento" | "medicao" | "plano"
>;

/**
 * Leituras da plataforma (todos os nutricionistas) para as telas do
 * admin (financeiro e relatórios). Só agregação: nenhuma escrita e
 * nenhum dado de paciente individual além do necessário para contar
 * por nutricionista.
 */
export type PlataformaPacienteRow = {
  id: string;
  nutricionistaId: string;
  criadoEm: Date;
  arquivadoEm: Date | null;
};

export type PlataformaAgendamentoRow = {
  nutricionistaId: string;
  pacienteId: string | null;
  data: Date;
  status:
    | "confirmada"
    | "aguardando_confirmacao"
    | "concluida"
    | "falta"
    | "cancelada";
  tipoConsulta:
    | "consulta_de_retorno"
    | "avaliacao_nutricional"
    | "acompanhamento"
    | "revisao_de_plano"
    | "primeira_consulta";
};

export type PlataformaMedicaoRow = {
  pacienteId: string;
  nutricionistaId: string;
  data: Date;
};

export type PlataformaPlanoRow = {
  nutricionistaId: string | null;
  criadoEm: Date;
  modelo: boolean;
};

const pacienteSelect = {
  id: true,
  nutricionistaId: true,
  criadoEm: true,
  arquivadoEm: true,
} satisfies Prisma.PacienteSelect;

const agendamentoSelect = {
  nutricionistaId: true,
  pacienteId: true,
  data: true,
  status: true,
  tipoConsulta: true,
} satisfies Prisma.AgendamentoSelect;

const medicaoSelect = {
  pacienteId: true,
  data: true,
  paciente: { select: { nutricionistaId: true } },
} satisfies Prisma.MedicaoSelect;

const planoSelect = {
  criadoPor: true,
  criadoEm: true,
  modelo: true,
} satisfies Prisma.PlanoSelect;

export type AdminPlatformRepository = ReturnType<
  typeof createAdminPlatformRepository
>;

export function createAdminPlatformRepository(db: Db) {
  return {
    /** Todos os pacientes da plataforma (só contagem por nutricionista). */
    listPacientes: async (): Promise<PlataformaPacienteRow[]> =>
      db.paciente.findMany({ select: pacienteSelect }),

    /** Agendamentos no período (datas inclusivas, AAAA-MM-DD). */
    listAgendamentos: async (
      inicio: string,
      fim: string
    ): Promise<PlataformaAgendamentoRow[]> =>
      db.agendamento.findMany({
        where: {
          data: {
            gte: new Date(`${inicio}T00:00:00.000Z`),
            lte: new Date(`${fim}T00:00:00.000Z`),
          },
        },
        select: agendamentoSelect,
      }),

    /** Medições no período (datas inclusivas, AAAA-MM-DD). */
    listMedicoes: async (
      inicio: string,
      fim: string
    ): Promise<PlataformaMedicaoRow[]> => {
      const rows = await db.medicao.findMany({
        where: {
          data: {
            gte: new Date(`${inicio}T00:00:00.000Z`),
            lte: new Date(`${fim}T00:00:00.000Z`),
          },
        },
        select: medicaoSelect,
      });
      return rows.map((row) => ({
        pacienteId: row.pacienteId,
        nutricionistaId: row.paciente.nutricionistaId,
        data: row.data,
      }));
    },

    /** Todos os planos alimentares da plataforma (modelos + de paciente). */
    listPlanos: async (): Promise<PlataformaPlanoRow[]> => {
      const rows = await db.plano.findMany({ select: planoSelect });
      return rows.map((row) => ({
        nutricionistaId: row.criadoPor,
        criadoEm: row.criadoEm,
        modelo: row.modelo,
      }));
    },
  };
}
