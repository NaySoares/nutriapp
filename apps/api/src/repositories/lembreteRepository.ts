import type { PrismaClient } from "@prisma/client";
import type { LembreteCreateInput, LembreteUpdateInput } from "@salgaapp/shared";
import type { LembreteRow, LembreteSelect } from "../types/lembrete.js";

type Db = Pick<PrismaClient, "lembrete">;
export type LembreteRepository = ReturnType<typeof createLembreteRepository>;

const lembreteSelect: LembreteSelect = {
  id: true,
  pacienteId: true,
  nutricionistaId: true,
  titulo: true,
  descricao: true,
  data: true,
  concluido: true,
  criadoEm: true,
  atualizadoEm: true,
};

export function createLembreteRepository(db: Db) {
  return {
    /** Pendentes primeiro (data mais próxima antes), concluídos por último. */
    listByPacienteId: async (pacienteId: string): Promise<LembreteRow[]> =>
      db.lembrete.findMany({
        where: { pacienteId },
        orderBy: [{ concluido: "asc" }, { data: "asc" }, { criadoEm: "desc" }],
        select: lembreteSelect,
      }),

    createLembrete: async (
      pacienteId: string,
      nutricionistaId: string,
      input: LembreteCreateInput,
    ): Promise<LembreteRow> =>
      db.lembrete.create({
        data: {
          pacienteId,
          nutricionistaId,
          titulo: input.titulo,
          descricao: input.descricao ?? null,
          data: input.data ? new Date(`${input.data}T00:00:00.000Z`) : null,
        },
        select: lembreteSelect,
      }),

    /** A posse é direta: o lembrete guarda o nutricionista que o criou. */
    findOwned: async (
      nutricionistaId: string,
      lembreteId: string,
    ): Promise<LembreteRow | null> =>
      db.lembrete.findFirst({
        where: { id: lembreteId, nutricionistaId },
        select: lembreteSelect,
      }),

    updateLembrete: async (
      lembreteId: string,
      input: LembreteUpdateInput,
    ): Promise<LembreteRow> =>
      db.lembrete.update({
        where: { id: lembreteId },
        data: { concluido: input.concluido },
        select: lembreteSelect,
      }),

    deleteLembrete: async (lembreteId: string): Promise<void> => {
      await db.lembrete.delete({ where: { id: lembreteId } });
    },
  };
}
