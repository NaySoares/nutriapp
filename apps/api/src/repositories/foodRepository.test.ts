import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { createFoodRepository } from "./foodRepository.js";

// O repositório importa `Prisma` em tempo de execução (`Prisma.DbNull` no
// `toJson`), mas o client só é gerado no `prebuild` (o passo de teste do CI
// roda antes do build) — mesmo padrão do mock em `foodService.test.ts`.
vi.mock("@prisma/client", () => ({
  Prisma: { DbNull: "DbNull" },
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

type AlimentoStub = {
  findMany: (args: Prisma.AlimentoFindManyArgs) => Promise<never[]>;
  count: (args: Prisma.AlimentoCountArgs) => Promise<number>;
  groupBy: (
    args: Prisma.AlimentoGroupByArgs,
  ) => Promise<{ grupo: string | null }[]>;
};

function repositoryWithAlimento(alimento: Partial<AlimentoStub>) {
  const db = {
    alimento: {
      findMany: async () => [],
      count: async () => 0,
      groupBy: async () => [],
      ...alimento,
    },
  } as unknown as Parameters<typeof createFoodRepository>[0];
  return createFoodRepository(db);
}

describe("foodRepository.list", () => {
  it("normaliza a busca com acento para casar com nomeBusca (sem acento)", async () => {
    let query: Prisma.AlimentoFindManyArgs | undefined;
    const repository = repositoryWithAlimento({
      findMany: async (args) => {
        query = args;
        return [];
      },
    });

    await repository.list({ q: "AÇAÍ" });

    expect(query?.where?.nomeBusca).toEqual({
      contains: "acai",
      mode: "insensitive",
    });
  });

  it("não filtra por nome quando a busca só tem espaços", async () => {
    let query: Prisma.AlimentoFindManyArgs | undefined;
    const repository = repositoryWithAlimento({
      findMany: async (args) => {
        query = args;
        return [];
      },
    });

    await repository.list({ q: "   " });

    expect(query?.where).not.toHaveProperty("nomeBusca");
  });

  it("repassa o grupo exato para o where", async () => {
    let query: Prisma.AlimentoFindManyArgs | undefined;
    const repository = repositoryWithAlimento({
      findMany: async (args) => {
        query = args;
        return [];
      },
    });

    await repository.list({ grupo: "Frutas e derivados" });

    expect(query?.where?.grupo).toBe("Frutas e derivados");
  });
});

describe("foodRepository.listGrupos", () => {
  it("devolve os grupos distintos dos alimentos ativos, sem nulos e ordenados", async () => {
    let query: Prisma.AlimentoGroupByArgs | undefined;
    const repository = repositoryWithAlimento({
      groupBy: async (args) => {
        query = args;
        return [
          { grupo: "Frutas e derivados" },
          { grupo: null },
          { grupo: "Cereais e derivados" },
          { grupo: "Frutas e derivados" },
          { grupo: "  Leites e derivados  " },
        ];
      },
    });

    const grupos = await repository.listGrupos();

    expect(query?.where).toEqual({
      arquivadoEm: null,
      grupo: { not: null },
    });
    expect(grupos).toEqual([
      "Cereais e derivados",
      "Frutas e derivados",
      "Leites e derivados",
    ]);
  });
});
