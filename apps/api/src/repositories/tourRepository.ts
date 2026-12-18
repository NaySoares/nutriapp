import type { PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "nutricionista">;

export type TourRepository = ReturnType<typeof createTourRepository>;

/**
 * Tour de boas-vindas (onboarding, ver docs/decisoes.md): o "já vi"
 * mora em `nutricionistas.tour_visto_em` (migração
 * 20261218160000_tour_onboarding), por usuário — não é preferência
 * de navegador, então trocar de aparelho não repete o passeio.
 */
export function createTourRepository(db: Db) {
  return {
    /** Papel + estado do tour do dono; null se a conta não existe. */
    findEstadoTour: (nutricionistaId: string) =>
      db.nutricionista.findUnique({
        where: { id: nutricionistaId },
        select: { papel: true, tourVistoEm: true, deletadoEm: true },
      }),

    /**
     * Grava que viu, só na primeira vez: pular/concluir de novo (ex.:
     * rever em Configurações) não move a data original.
     */
    marcarTourVisto: async (nutricionistaId: string) => {
      await db.nutricionista.updateMany({
        where: { id: nutricionistaId, tourVistoEm: null },
        data: { tourVistoEm: new Date() },
      });
    },
  };
}
