import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { createMedidaCaseiraRepository } from "./medidaCaseiraRepository.js";

// Mesmo padrão de foodRepository.test.ts: o client Prisma só é gerado
// no prebuild e o passo de teste do CI roda antes do build.
vi.mock("@prisma/client", () => ({
  Prisma: { DbNull: "DbNull" },
}));

function repositoryWithMedida(medidaCaseira: Record<string, unknown>) {
  const db = {
    medidaCaseira: {
      findMany: async () => [],
      findUnique: async () => null,
      ...medidaCaseira,
    },
    alimento: { findUnique: async () => null },
  } as unknown as Parameters<typeof createMedidaCaseiraRepository>[0];
  return createMedidaCaseiraRepository(db);
}

describe("medidaCaseiraRepository.listVisiveis", () => {
  it("filtra padrão do sistema + pessoais da dona, sem arquivadas", async () => {
    let query: Prisma.MedidaCaseiraFindManyArgs | undefined;
    const repository = repositoryWithMedida({
      findMany: async (args: Prisma.MedidaCaseiraFindManyArgs) => {
        query = args;
        return [];
      },
    });

    await repository.listVisiveis("alimento-id", "ana-id");

    expect(query?.where).toEqual({
      alimentoId: "alimento-id",
      arquivadoEm: null,
      OR: [{ criadoPor: null }, { criadoPor: "ana-id" }],
    });
  });

  it("mapeia criadoPor nulo para padrao=true e gramas Decimal para número", async () => {
    const repository = repositoryWithMedida({
      findMany: async () => [
        {
          id: "m1",
          alimentoId: "alimento-id",
          descricao: "colher de servir",
          gramas: { toNumber: () => 45 },
          criadoPor: null,
          arquivadoEm: null,
          criadoEm: new Date(),
          atualizadoEm: new Date(),
          alimento: { nome: "Arroz" },
          nutricionista: null,
        },
      ],
    });

    const [item] = await repository.listVisiveis("alimento-id", "ana-id");
    expect(item?.padrao).toBe(true);
    expect(item?.gramas).toBe(45);
    expect(item?.alimentoNome).toBe("Arroz");
  });
});

describe("medidaCaseiraRepository.listTodas", () => {
  it("curadoria sem filtro de dona; arquivadas só quando pedidas", async () => {
    const queries: Prisma.MedidaCaseiraFindManyArgs[] = [];
    const repository = repositoryWithMedida({
      findMany: async (args: Prisma.MedidaCaseiraFindManyArgs) => {
        queries.push(args);
        return [];
      },
    });

    await repository.listTodas(false);
    await repository.listTodas(true);

    expect(queries[0]?.where).toEqual({ arquivadoEm: null });
    expect(queries[1]?.where).toEqual({});
  });
});
