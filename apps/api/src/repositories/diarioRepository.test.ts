import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { createDiarioRepository } from "./diarioRepository.js";

// Mesmo padrão de medidaCaseiraRepository.test.ts: o client Prisma só
// é gerado no prebuild e o passo de teste do CI roda antes do build.
vi.mock("@prisma/client", () => ({
  Prisma: { DbNull: "DbNull" },
}));

function repositoryWith(db: Record<string, unknown>) {
  const completo = {
    registroDiario: {
      findMany: async () => [],
      findFirst: async () => null,
      create: async () => null,
      update: async () => null,
      delete: async () => null,
    },
    itemRegistroDiario: { deleteMany: async () => ({ count: 0 }) },
    alimento: { findMany: async () => [], findUnique: async () => null },
    medidaCaseira: { findMany: async () => [], findFirst: async () => null },
    plano: { findFirst: async () => null },
    itemRefeicaoPlano: { findFirst: async () => null },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(completo),
    ...db,
  };
  return createDiarioRepository(
    completo as unknown as Parameters<typeof createDiarioRepository>[0],
  );
}

describe("diarioRepository — posse e visibilidade", () => {
  it("dia e edição filtram sempre pelo paciente dono", async () => {
    let whereDia: unknown;
    let whereOwned: unknown;
    const repository = repositoryWith({
      registroDiario: {
        findMany: async (args: Prisma.RegistroDiarioFindManyArgs) => {
          whereDia = args.where;
          return [];
        },
        findFirst: async (args: Prisma.RegistroDiarioFindFirstArgs) => {
          whereOwned = args.where;
          return null;
        },
      },
    });

    await repository.listByPacienteData("paciente-a", "2026-12-19");
    await repository.findOwned("paciente-a", "registro-1");

    expect(whereDia).toMatchObject({ pacienteId: "paciente-a" });
    expect(whereOwned).toEqual({ id: "registro-1", pacienteId: "paciente-a" });
  });

  it("calendário cobre o mês inteiro, sem vazar para o mês seguinte", async () => {
    let where: { data?: { gte?: Date; lt?: Date } } | undefined;
    const repository = repositoryWith({
      registroDiario: {
        findMany: async (args: Prisma.RegistroDiarioFindManyArgs) => {
          where = args.where as typeof where;
          return [];
        },
      },
    });

    await repository.listByPacienteMes("paciente-a", "2026-12");

    expect(where?.data?.gte?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(where?.data?.lt?.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("busca livre só traz alimento ativo, com nome normalizado", async () => {
    let where: unknown;
    const repository = repositoryWith({
      alimento: {
        findMany: async (args: Prisma.AlimentoFindManyArgs) => {
          where = args.where;
          return [];
        },
      },
    });

    await repository.buscarAlimentos("Açaí", 20);

    expect(where).toEqual({
      arquivadoEm: null,
      nomeBusca: { contains: "acai", mode: "insensitive" },
    });
  });

  it("medidas visíveis: padrão do sistema + pessoais da vinculada", async () => {
    let where: unknown;
    const repository = repositoryWith({
      medidaCaseira: {
        findMany: async (args: Prisma.MedidaCaseiraFindManyArgs) => {
          where = args.where;
          return [];
        },
      },
    });

    await repository.listMedidasVisiveis(["alimento-1"], "nutri-a");

    expect(where).toEqual({
      alimentoId: { in: ["alimento-1"] },
      arquivadoEm: null,
      OR: [{ criadoPor: null }, { criadoPor: "nutri-a" }],
    });
  });

  it("atalho só resolve item de plano do próprio paciente (não modelo)", async () => {
    let where: unknown;
    const repository = repositoryWith({
      itemRefeicaoPlano: {
        findFirst: async (args: Prisma.ItemRefeicaoPlanoFindFirstArgs) => {
          where = args.where;
          return null;
        },
      },
    });

    await repository.findItemPlanoDoPaciente("paciente-a", "item-1");

    expect(where).toEqual({
      id: "item-1",
      refeicaoPlano: { plano: { pacienteId: "paciente-a", modelo: false } },
    });
  });

  it("plano vigente é o mais recentemente atualizado do paciente", async () => {
    let args: Prisma.PlanoFindFirstArgs | undefined;
    const repository = repositoryWith({
      plano: {
        findFirst: async (query: Prisma.PlanoFindFirstArgs) => {
          args = query;
          return null;
        },
      },
    });

    await repository.findPlanoVigenteAtalhos("paciente-a");

    expect(args?.where).toEqual({ pacienteId: "paciente-a", modelo: false });
    expect(args?.orderBy).toEqual([
      { atualizadoEm: "desc" },
      { id: "asc" },
    ]);
  });
});
