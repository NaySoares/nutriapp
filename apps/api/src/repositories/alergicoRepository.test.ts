import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { createAlergicoRepository } from "./alergicoRepository.js";

// O repositório importa `Prisma` só como tipo, mas o client só é gerado
// no `prebuild` (o passo de teste do CI roda antes do build) — mesmo
// padrão do mock em `foodRepository.test.ts`.
vi.mock("@prisma/client", () => ({
  Prisma: {},
}));

type AlergicoStub = {
  findMany: (args: Prisma.AlergicoFindManyArgs) => Promise<never[]>;
  count: (args: Prisma.AlergicoCountArgs) => Promise<number>;
  findFirst: (args: Prisma.AlergicoFindFirstArgs) => Promise<null>;
  create: (args: Prisma.AlergicoCreateArgs) => Promise<never>;
};

function repositoryWithAlergico(alergico: Partial<AlergicoStub>) {
  const db = {
    alergico: {
      findMany: async () => [],
      count: async () => 0,
      findFirst: async () => null,
      create: async () => {
        throw new Error("não mockado");
      },
      ...alergico,
    },
  } as unknown as Parameters<typeof createAlergicoRepository>[0];
  return createAlergicoRepository(db);
}

describe("alergicoRepository.list", () => {
  it("normaliza a busca com acento para casar com nomeBusca (sem acento)", async () => {
    let query: Prisma.AlergicoFindManyArgs | undefined;
    const repository = repositoryWithAlergico({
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
    let query: Prisma.AlergicoFindManyArgs | undefined;
    const repository = repositoryWithAlergico({
      findMany: async (args) => {
        query = args;
        return [];
      },
    });

    await repository.list({ q: "   " });

    expect(query?.where?.nomeBusca).toBeUndefined();
  });

  it("só lista ativos (arquivados fora da busca da ficha)", async () => {
    let query: Prisma.AlergicoFindManyArgs | undefined;
    const repository = repositoryWithAlergico({
      findMany: async (args) => {
        query = args;
        return [];
      },
    });

    await repository.list({});

    expect(query?.where?.arquivadoEm).toBeNull();
  });

  it("ordena por nomeBusca e pagina", async () => {
    let query: Prisma.AlergicoFindManyArgs | undefined;
    const repository = repositoryWithAlergico({
      findMany: async (args) => {
        query = args;
        return [];
      },
    });

    await repository.list({ page: 2, pageSize: 20 });

    expect(query?.orderBy).toEqual([{ nomeBusca: "asc" }, { id: "asc" }]);
    expect(query?.skip).toBe(20);
    expect(query?.take).toBe(20);
  });
});

describe("alergicoRepository.findByNomeBusca", () => {
  it("só procura entre os ativos", async () => {
    let query: Prisma.AlergicoFindFirstArgs | undefined;
    const repository = repositoryWithAlergico({
      findFirst: async (args) => {
        query = args;
        return null;
      },
    });

    await repository.findByNomeBusca("amendoim");

    expect(query?.where).toEqual({
      nomeBusca: "amendoim",
      arquivadoEm: null,
    });
  });
});
