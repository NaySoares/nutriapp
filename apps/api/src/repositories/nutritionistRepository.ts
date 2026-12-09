
import { DEFAULT_ACTIVITY_FACTORS, NutritionistCreate, NutritionistUpdate } from "@salgaapp/shared";
import type { PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "nutricionista">;

const profileSelect = {
  id: true,
  email: true,
  nome: true,
  crn: true,
  logoPath: true,
  papel: true,
} as const;

const createSelect = {
  id: true,
  nome: true,
  email: true,
} as const

export type NutritionistRepository = ReturnType<typeof createNutritionistRepository>;

export function createNutritionistRepository(db: Db) {
  return {
    async create(data: NutritionistCreate) {
      const row = db.nutricionista.create({
        data: {
          nome: data.nome,
          email: data.email,
          senhaHash: data.senhaHash,
          crn: data.crn,
          configuracaoNutricionista: {
            create: {
              timezone: "America/Sao_Paulo",
              formulaPadrao: "mifflin",
              fatoresAtividade: DEFAULT_ACTIVITY_FACTORS,
            },
          },
        },
        select: createSelect,
      })

      return row;
    },

    findNutritionistByEmail: async (email: string) =>
      db.nutricionista.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          nome: true,
          senhaHash: true,
          papel: true,
        },
      }),

    /** Hash da senha (só para verificação na troca de senha; nunca vai para a API). */
    findSenhaHash: async (id: string) =>
      db.nutricionista.findUnique({
        where: { id },
        select: { id: true, senhaHash: true },
      }),

    updatePassword: async (id: string, senhaHash: string) =>
      db.nutricionista.update({
        where: { id },
        data: { senhaHash },
      }),

    findProfile: async (id: string) =>
      db.nutricionista.findUnique({
        where: { id },
        select: profileSelect,
      }),

    updateProfile: async (id: string, data: NutritionistUpdate) => {
      const row = db.nutricionista.update({
        where: { id },
        data,
        select: profileSelect,
      })

      return row;
    },

    /** Grava a chave da logo no S3 (null remove a logo). */
    updateLogoPath: async (id: string, logoPath: string | null) =>
      db.nutricionista.update({
        where: { id },
        data: { logoPath },
        select: profileSelect,
      }),
  };
}
