import type { PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "verificacaoEmail">;

export type EmailVerificationRepository = {
  createEmailVerification: (data: {
    nutricionistaId: string;
    tokenHash: string;
    expiraEm: Date;
  }) => Promise<unknown>;
  findValidEmailVerification: (tokenHash: string) => Promise<{ id: string; nutricionistaId: string } | null>;
  claimEmailVerification: (id: string, tokenHash: string, usadoEm: Date) => Promise<number>;
};

export function createEmailVerificationRepository(prisma: Db): EmailVerificationRepository {
  return {
    createEmailVerification: (data) => prisma.verificacaoEmail.create({ data }),

    findValidEmailVerification: (tokenHash) =>
      prisma.verificacaoEmail.findFirst({
        where: { tokenHash, usadoEm: null, expiraEm: { gt: new Date() } },
        select: { id: true, nutricionistaId: true },
      }),

    claimEmailVerification: (id, tokenHash, usadoEm) =>
      prisma.verificacaoEmail
        .updateMany({
          where: { id, tokenHash, usadoEm: null },
          data: { usadoEm },
        })
        .then((result) => result.count),
  };
}
