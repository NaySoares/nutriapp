import type { Prisma, PrismaClient } from "@prisma/client";
import type { ProntuarioUpsertInput } from "@salgaapp/shared";
import type { ProntuarioRow, ProntuarioSelect } from "../types/prontuario.js";

type Db = Pick<PrismaClient, "prontuario">;
export type ProntuarioRepository = ReturnType<typeof createProntuarioRepository>;

const prontuarioSelect: ProntuarioSelect = {
  id: true,
  pacienteId: true,
  nivelAtividade: true,
  esporte: true,
  frequenciaSemanal: true,
  duracaoMediaMin: true,
  tempoSentado: true,
  sonoHoras: true,
  aguaLitros: true,
  alergias: true,
  medicamentos: true,
  precaucoes: true,
  anamnese: true,
  criadoEm: true,
  atualizadoEm: true,
};

/**
 * Converte o upsert da API para o `create`/`update` do Prisma. Campos
 * ausentes (undefined) mantêm o valor atual no `update` e viram null no
 * `create`; string vazia vira null (campo limpo na tela).
 */
function toPrismaData(
  input: ProntuarioUpsertInput,
): Omit<Prisma.ProntuarioUncheckedCreateInput, "pacienteId"> {
  return {
    nivelAtividade: input.nivelAtividade ?? null,
    esporte: input.esporte ?? null,
    frequenciaSemanal: input.frequenciaSemanal ?? null,
    duracaoMediaMin: input.duracaoMediaMin ?? null,
    tempoSentado: vazioParaNull(input.tempoSentado),
    sonoHoras: input.sonoHoras ?? null,
    aguaLitros: input.aguaLitros ?? null,
    alergias: input.alergias ?? undefined,
    medicamentos: vazioParaNull(input.medicamentos),
    precaucoes: vazioParaNull(input.precaucoes),
    anamnese: vazioParaNull(input.anamnese),
  };
}

function vazioParaNull(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return value.trim() === "" ? null : value;
}

export function createProntuarioRepository(db: Db) {
  return {
    findByPacienteId: async (
      pacienteId: string,
    ): Promise<ProntuarioRow | null> =>
      db.prontuario.findUnique({
        where: { pacienteId },
        select: prontuarioSelect,
      }),

    upsertByPacienteId: async (
      pacienteId: string,
      input: ProntuarioUpsertInput,
    ): Promise<ProntuarioRow> => {
      const data = toPrismaData(input);
      // No `update`, undefined mantém o valor atual; no `create`, vira
      // null (o Prisma exige valor ou ausência — undefined é ausência).
      const { alergias, ...rest } = data;
      return db.prontuario.upsert({
        where: { pacienteId },
        create: { ...rest, alergias: alergias ?? [], pacienteId },
        update: { ...rest, ...(alergias !== undefined ? { alergias } : {}) },
        select: prontuarioSelect,
      });
    },
  };
}
