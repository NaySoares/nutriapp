import type { PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "trocaEmail">;

export type EmailChangeRepository = {
  createEmailChange: (data: {
    nutricionistaId: string;
    novoEmail: string;
    tokenHash: string;
    expiraEm: Date;
  }) => Promise<unknown>;
  findValidEmailChange: (tokenHash: string) => Promise<{ id: string; nutricionistaId: string; novoEmail: string } | null>;
  claimEmailChange: (id: string, tokenHash: string, usadoEm: Date) => Promise<number>;
  /** Invalida os pedidos ainda pendentes do nutricionista (um pendente por vez). */
  revokePendingEmailChanges: (nutricionistaId: string) => Promise<number>;
};

export function createEmailChangeRepository(prisma: Db): EmailChangeRepository {
  return {
    createEmailChange: (data) => prisma.trocaEmail.create({ data }),

    findValidEmailChange: (tokenHash) =>
      prisma.trocaEmail.findFirst({
        where: { tokenHash, usadoEm: null, expiraEm: { gt: new Date() } },
        select: { id: true, nutricionistaId: true, novoEmail: true },
      }),

    claimEmailChange: (id, tokenHash, usadoEm) =>
      prisma.trocaEmail
        .updateMany({
          where: { id, tokenHash, usadoEm: null },
          data: { usadoEm },
        })
        .then((result) => result.count),

    revokePendingEmailChanges: (nutricionistaId) =>
      prisma.trocaEmail
        .updateMany({
          where: { nutricionistaId, usadoEm: null, expiraEm: { gt: new Date() } },
          data: { usadoEm: new Date() },
        })
        .then((result) => result.count),
  };
}
