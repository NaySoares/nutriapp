import type { PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "resetSenha" | "$transaction">;

export type PasswordResetRepository = {
  createPasswordReset: (data: {
    nutricionistaId: string;
    tokenHash: string;
    expiraEm: Date;
  }) => Promise<unknown>;
  findValidPasswordReset: (
    tokenHash: string,
  ) => Promise<{ id: string; nutricionistaId: string } | null>;
  claimPasswordReset: (
    id: string,
    tokenHash: string,
    usadoEm: Date,
  ) => Promise<number>;
};

export function createPasswordResetRepository(
  prisma: Db,
): PasswordResetRepository {
  return {
    // Pedir um novo reset invalida os pendentes anteriores (segurança
    // item 5 — M6): só o link mais recente vale. A invalidação e a
    // criação vão na mesma transação, para dois pedidos simultâneos
    // não deixarem dois tokens válidos. Os antigos são marcados como
    // usados (não apagados), como um token já consumido.
    createPasswordReset: (data) =>
      prisma.$transaction(async (tx) => {
        await tx.resetSenha.updateMany({
          where: { nutricionistaId: data.nutricionistaId, usadoEm: null },
          data: { usadoEm: new Date() },
        });
        return tx.resetSenha.create({ data });
      }),

    findValidPasswordReset: (tokenHash) =>
      prisma.resetSenha.findFirst({
        where: { tokenHash, usadoEm: null, expiraEm: { gt: new Date() } },
        select: { id: true, nutricionistaId: true },
      }),

    // Claim atômico revalidando a expiração no momento do uso (M6):
    // entre a leitura (`findValidPasswordReset`) e o claim, o token
    // pode ter vencido — o `expiraEm: { gt: usadoEm }` fecha essa
    // janela de corrida.
    claimPasswordReset: (id, tokenHash, usadoEm) =>
      prisma.resetSenha
        .updateMany({
          where: { id, tokenHash, usadoEm: null, expiraEm: { gt: usadoEm } },
          data: { usadoEm },
        })
        .then((result) => result.count),
  };
}
