import type { PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "configuracaoSistema">;

/** Id fixo da linha única de `configuracoes_sistema` (ver docs/decisoes.md). */
export const SISTEMA_CONFIG_ID = "sistema";

export type SystemSettingsRepository = {
  /** Senha padrão atual do reset do admin, ou null sem nenhuma definida. */
  getSenhaPadrao: () => Promise<string | null>;
  /** Grava a senha padrão (cria a linha única se ainda não existir). */
  updateSenhaPadrao: (senhaPadrao: string, atualizadoPorId: string) => Promise<string>;
};

export function createSystemSettingsRepository(db: Db): SystemSettingsRepository {
  return {
    getSenhaPadrao: async () => {
      const row = await db.configuracaoSistema.findUnique({
        where: { id: SISTEMA_CONFIG_ID },
        select: { senhaPadrao: true },
      });
      return row?.senhaPadrao ?? null;
    },

    updateSenhaPadrao: async (senhaPadrao, atualizadoPorId) => {
      const row = await db.configuracaoSistema.upsert({
        where: { id: SISTEMA_CONFIG_ID },
        create: { id: SISTEMA_CONFIG_ID, senhaPadrao, atualizadoPorId },
        update: { senhaPadrao, atualizadoPorId },
        select: { senhaPadrao: true },
      });
      return row.senhaPadrao as string;
    },
  };
}
