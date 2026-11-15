
import type { Prisma, PrismaClient } from "@prisma/client";
import { DEFAULT_ACTIVITY_FACTORS, SettingsUpdate } from "@nutriapp/shared";

type Db = Pick<PrismaClient, "configuracaoNutricionista">;

export type Formula = "mifflin" | "harris_benedict";

const settingsSelect = {
  formulaPadrao: true,
  fatoresAtividade: true,
  timezone: true,
} as const;

export type SettingsRepository = ReturnType<typeof createNutritionistSettingsRepository>;

export function createNutritionistSettingsRepository(
  db: Db
) {
  return {
    findNutritionistSettings: async (nutritionistId: string) => {
      const settings = await db.configuracaoNutricionista.findUnique({
        where: { nutricionistaId: nutritionistId },
        select: settingsSelect,
      });

      if (!settings) return null;

      return {
        formulaPadrao: settings.formulaPadrao,
        fatoresAtividade:
          settings.fatoresAtividade as Record<string, number>,
        timezone: settings.timezone
      };
    },

    findSettings: async (nutritionistId: string) => {
      const settings = await db.configuracaoNutricionista.findUnique({
        where: { nutricionistaId: nutritionistId },
        select: settingsSelect,
      });

      if (!settings) return null;

      return {
        formulaPadrao: settings.formulaPadrao,
        fatoresAtividade: {
          ...DEFAULT_ACTIVITY_FACTORS,
          ...(settings.fatoresAtividade as Record<string, number>),
        },
      };
    },

    updateSettings: async (nutritionistId: string, data: SettingsUpdate) => {
      const { fatoresAtividade, ...rest } = data;
      const updateData = {
        ...rest,
        ...(fatoresAtividade !== undefined
          ? { fatoresAtividade: fatoresAtividade as Prisma.InputJsonValue }
          : {}),
      } as Prisma.ConfiguracaoNutricionistaUpdateInput;

      const settings = await db.configuracaoNutricionista.update({
        where: { nutricionistaId: nutritionistId },
        data: updateData,
        select: settingsSelect,
      });

      return {
        formulaPadrao: settings.formulaPadrao,
        fatoresAtividade:
          settings.fatoresAtividade as Record<string, number>,
      };
    },
  };
}
