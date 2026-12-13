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
  /**
   * Marca o pedido como usado (uso único, atômico) e, na mesma escrita,
   * grava os dados da reversão do modelo 2 (ver docs/decisoes.md): o
   * e-mail antigo e o token de cancelamento, válido por 24h. Sem os
   * dados de reversão, o pedido é só marcado como usado.
   */
  claimEmailChange: (
    id: string,
    tokenHash: string,
    usadoEm: Date,
    reversao?: { emailAntigo: string; cancelTokenHash: string; cancelExpiraEm: Date },
  ) => Promise<number>;
  /** Invalida os pedidos ainda pendentes do nutricionista (um pendente por vez). */
  revokePendingEmailChanges: (nutricionistaId: string) => Promise<number>;
  /**
   * Pedido confirmado cuja reversão ainda vale: token de cancelamento
   * válido, não usado e dentro das 24h. Devolve também o e-mail antigo
   * (para onde voltar) e o e-mail novo (para conferir que nenhuma outra
   * troca aconteceu depois).
   */
  findValidCancelEmailChange: (cancelTokenHash: string) => Promise<{
    id: string;
    nutricionistaId: string;
    novoEmail: string;
    emailAntigo: string;
  } | null>;
  /** Marca a troca como cancelada (uso único, atômico). */
  claimCancelEmailChange: (id: string, cancelTokenHash: string, canceladoEm: Date) => Promise<number>;
};

export function createEmailChangeRepository(prisma: Db): EmailChangeRepository {
  return {
    createEmailChange: (data) => prisma.trocaEmail.create({ data }),

    findValidEmailChange: (tokenHash) =>
      prisma.trocaEmail.findFirst({
        where: { tokenHash, usadoEm: null, expiraEm: { gt: new Date() } },
        select: { id: true, nutricionistaId: true, novoEmail: true },
      }),

    claimEmailChange: (id, tokenHash, usadoEm, reversao) =>
      prisma.trocaEmail
        .updateMany({
          where: { id, tokenHash, usadoEm: null },
          data: {
            usadoEm,
            ...(reversao
              ? {
                  emailAntigo: reversao.emailAntigo,
                  cancelTokenHash: reversao.cancelTokenHash,
                  cancelExpiraEm: reversao.cancelExpiraEm,
                }
              : {}),
          },
        })
        .then((result) => result.count),

    revokePendingEmailChanges: (nutricionistaId) =>
      prisma.trocaEmail
        .updateMany({
          where: { nutricionistaId, usadoEm: null, expiraEm: { gt: new Date() } },
          data: { usadoEm: new Date() },
        })
        .then((result) => result.count),

    findValidCancelEmailChange: (cancelTokenHash) =>
      prisma.trocaEmail.findFirst({
        where: {
          cancelTokenHash,
          usadoEm: { not: null },
          canceladoEm: null,
          cancelExpiraEm: { gt: new Date() },
        },
        select: { id: true, nutricionistaId: true, novoEmail: true, emailAntigo: true },
      }).then((pedido) =>
        // emailAntigo é gravado junto com o claim da confirmação; se
        // estiver nulo, o pedido não tem reversão válida.
        pedido && pedido.emailAntigo
          ? { ...pedido, emailAntigo: pedido.emailAntigo }
          : null,
      ),

    claimCancelEmailChange: (id, cancelTokenHash, canceladoEm) =>
      prisma.trocaEmail
        .updateMany({
          where: { id, cancelTokenHash, canceladoEm: null },
          data: { canceladoEm },
        })
        .then((result) => result.count),
  };
}
