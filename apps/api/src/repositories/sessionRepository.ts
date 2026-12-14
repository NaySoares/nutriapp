import type { PrismaClient } from "@prisma/client";
import { sessionCreatedAfter } from "../sessionPolicy.js";

type Db = Pick<
  PrismaClient,
  "sessao" | "sessaoRefreshTokenAnterior" | "$transaction"
>;

export type SessionRepository = {
  createSession: (data: {
    nutricionistaId: string;
    refreshTokenHash: string;
    expiraEm: Date;
  }) => Promise<{ id: string; nutricionistaId: string }>;
  findValidSession: (
    refreshTokenHash: string,
  ) => Promise<{ id: string; nutricionistaId: string; criadoEm: Date } | null>;
  findSessionOwner: (sessionId: string) => Promise<string | null>;
  rotateSession: (
    id: string,
    refreshTokenHash: string,
    newRefreshTokenHash: string,
    expiraEm: Date,
  ) => Promise<number>;
  revokeSession: (where: Record<string, unknown>) => Promise<number>;
  /**
   * Revoga as sessões do usuário. Com `exceptSessionId`, mantém essa
   * sessão viva ("encerrar outras sessões" e troca de senha).
   */
  revokeSessions: (
    nutricionistaId: string,
    exceptSessionId?: string,
  ) => Promise<number>;
};

/**
 * O que só o fluxo de autenticação usa (segurança item 5 — M1):
 * detectar reuso de refresh token já rotacionado. Os demais serviços
 * seguem com o `SessionRepository` básico (só resolvem o dono).
 */
export type AuthSessionRepository = SessionRepository & {
  findRotatedRefreshToken: (
    refreshTokenHash: string,
  ) => Promise<{ sessaoId: string; nutricionistaId: string } | null>;
};

export function createSessionRepository(prisma: Db): AuthSessionRepository {
  return {
    createSession: (data) => prisma.sessao.create({ data }),

    // Validade absoluta (sessionPolicy): além de `expiraEm`, a sessão
    // precisa ter sido criada dentro do teto — sessões antigas, de
    // antes do teto, podem ter `expiraEm` estendido além dele.
    findValidSession: (refreshTokenHash) =>
      prisma.sessao.findFirst({
        where: {
          refreshTokenHash,
          revogadaEm: null,
          expiraEm: { gt: new Date() },
          criadoEm: { gt: sessionCreatedAfter() },
        },
        select: { id: true, nutricionistaId: true, criadoEm: true },
      }),

    findSessionOwner: (sessionId) =>
      prisma.sessao
        .findUnique({
          where: {
            id: sessionId,
            revogadaEm: null,
            expiraEm: { gt: new Date() },
            criadoEm: { gt: sessionCreatedAfter() },
          },
          select: { nutricionistaId: true },
        })
        .then((session) => session?.nutricionistaId ?? null),

    // Rotação atômica com registro do hash antigo: se o update não
    // casar (token já rotacionado, sessão revogada ou fora da
    // validade absoluta), nada é gravado. O hash antigo vai para
    // `sessoes_refresh_tokens_anteriores` na mesma transação, para o
    // reuso dele ser detectado depois (M1).
    rotateSession: (id, refreshTokenHash, newRefreshTokenHash, expiraEm) =>
      prisma.$transaction(async (tx) => {
        const now = new Date();
        const updated = await tx.sessao.updateMany({
          where: {
            id,
            refreshTokenHash,
            revogadaEm: null,
            expiraEm: { gt: now },
            criadoEm: { gt: sessionCreatedAfter(now) },
          },
          data: { refreshTokenHash: newRefreshTokenHash, expiraEm },
        });
        if (updated.count !== 1) return 0;
        await tx.sessaoRefreshTokenAnterior.create({
          data: { sessaoId: id, tokenHash: refreshTokenHash },
        });
        return 1;
      }),

    findRotatedRefreshToken: (refreshTokenHash) =>
      prisma.sessaoRefreshTokenAnterior
        .findUnique({
          where: { tokenHash: refreshTokenHash },
          select: {
            sessaoId: true,
            sessao: { select: { nutricionistaId: true } },
          },
        })
        .then((anterior) =>
          anterior
            ? {
                sessaoId: anterior.sessaoId,
                nutricionistaId: anterior.sessao.nutricionistaId,
              }
            : null,
        ),

    revokeSession: (where) =>
      prisma.sessao
        .updateMany({
          where: { ...where, revogadaEm: null },
          data: { revogadaEm: new Date() },
        })
        .then((result) => result.count),

    revokeSessions: (nutricionistaId, exceptSessionId) =>
      prisma.sessao
        .updateMany({
          where: {
            nutricionistaId,
            revogadaEm: null,
            ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
          },
          data: { revogadaEm: new Date() },
        })
        .then((result) => result.count),
  };
}
