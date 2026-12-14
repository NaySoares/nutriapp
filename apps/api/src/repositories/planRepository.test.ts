import { describe, expect, it, vi } from "vitest";
import { createPlanRepository } from "./planRepository.js";

// Mesmo padrão do mock em `foodRepository.test.ts`: o client só é gerado no
// `prebuild`, e o passo de teste do CI roda antes do build.
vi.mock("@prisma/client", () => ({
  Prisma: { DbNull: "DbNull" },
}));

const dec = (value: number | null) =>
  value === null ? null : { toNumber: () => value };

function linhaModelo() {
  return {
    id: "modelo-1",
    nome: "Emagrecimento — rotina prática",
    descricao: "Modelo para perda de peso.",
    objetivo: "Emagrecimento",
    categoria: "Rotina prática",
    metaKcal: dec(1800),
    publicado: true,
    restricoes: [],
    criadoPor: "nutri-1",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    refeicaoPlanos: [
      {
        id: "ref-m1",
        refeicaoId: null,
        nome: "Café da manhã",
        descricao: null,
        tipo: "composta",
        categoria: "cafe_da_manha",
        horario: "07:00",
        ordem: 0,
        porcaoGramas: dec(200),
        energiaKcal: dec(350),
        proteinaG: dec(15),
        lipidiosG: dec(8),
        carboidratoG: dec(45),
        fibraG: dec(4),
        sodioMg: dec(200),
        itens: [
          {
            id: "item-m1",
            alimentoId: "food-1",
            alimentoNome: "Arroz branco",
            gramas: dec(200),
            medidaId: null,
            medidaDescricao: null,
            quantidadeMedida: null,
            ordem: 0,
            energiaKcal: dec(260),
            proteinaG: dec(5.4),
            lipidiosG: dec(0.6),
            carboidratoG: dec(56),
            fibraG: null,
            sodioMg: dec(2),
          },
        ],
      },
      {
        id: "ref-m2",
        refeicaoId: null,
        nome: "Almoço",
        descricao: null,
        tipo: "composta",
        categoria: "almoco",
        horario: "12:30",
        ordem: 1,
        porcaoGramas: dec(100),
        energiaKcal: dec(76),
        proteinaG: dec(4.8),
        lipidiosG: dec(0.5),
        carboidratoG: dec(13.6),
        fibraG: dec(2),
        sodioMg: dec(1),
        itens: [
          {
            id: "item-m2",
            alimentoId: "food-2",
            alimentoNome: "Feijão cozido",
            gramas: dec(100),
            medidaId: null,
            medidaDescricao: null,
            quantidadeMedida: null,
            ordem: 0,
            energiaKcal: dec(76),
            proteinaG: dec(4.8),
            lipidiosG: dec(0.5),
            carboidratoG: dec(13.6),
            fibraG: dec(2),
            sodioMg: dec(1),
          },
        ],
      },
      {
        id: "ref-m3",
        refeicaoId: null,
        nome: "Lanche da tarde",
        descricao: null,
        tipo: "composta",
        categoria: "lanche",
        horario: "16:00",
        ordem: 2,
        porcaoGramas: dec(150),
        energiaKcal: dec(180),
        proteinaG: dec(6),
        lipidiosG: dec(5),
        carboidratoG: dec(22),
        fibraG: dec(3),
        sodioMg: dec(50),
        itens: [
          {
            id: "item-m3",
            alimentoId: "food-3",
            alimentoNome: "Iogurte natural",
            gramas: dec(150),
            medidaId: null,
            medidaDescricao: null,
            quantidadeMedida: null,
            ordem: 0,
            energiaKcal: dec(90),
            proteinaG: dec(5),
            lipidiosG: dec(3),
            carboidratoG: dec(7),
            fibraG: null,
            sodioMg: dec(60),
          },
        ],
      },
    ],
    _count: { versoes: 3 },
  };
}

describe("planRepository.aplicarTemplate", () => {
  it("copia cada refeição para a categoria correspondente, como snapshot", async () => {
    const modelo = linhaModelo();
    type PlanoCreateArgs = {
      data: {
        modelo: boolean;
        pacienteId: string;
        versaoDe: string;
        nome: string;
        metaKcal: number | null;
        criadoPor: string;
        refeicaoPlanos: {
          create: {
            categoria: string;
            nome: string;
            horario: string | null;
            itens: {
              create: {
                alimentoId: string | null;
                alimentoNome: string;
                gramas: number;
                energiaKcal: number | null;
              }[];
            };
          }[];
        };
      };
    };
    let createArgs: PlanoCreateArgs | undefined;
    const db = {
      $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
      plano: {
        findUnique: async () => modelo,
        create: async (args: PlanoCreateArgs) => {
          createArgs = args;
          return { id: "plan-3", nome: modelo.nome };
        },
      },
      refeicaoPlano: {},
      itemRefeicaoPlano: {},
      refeicao: {},
      itemRefeicao: {},
      alimento: {},
    } as unknown as Parameters<typeof createPlanRepository>[0];
    const repository = createPlanRepository(db);

    const resultado = await repository.aplicarTemplate(
      "modelo-1",
      "paciente-1",
      "nutri-1",
    );

    expect(resultado).toEqual({ planoId: "plan-3", nome: modelo.nome });
    expect(createArgs!.data).toMatchObject({
      modelo: false,
      pacienteId: "paciente-1",
      versaoDe: "modelo-1",
      nome: "Emagrecimento — rotina prática",
      metaKcal: 1800,
      criadoPor: "nutri-1",
    });

    const refeicoesCriadas = createArgs!.data.refeicaoPlanos.create;
    expect(refeicoesCriadas).toHaveLength(3);
    // Café da manhã → café da manhã, almoço → almoço, lanche → lanche.
    expect(
      refeicoesCriadas.map((refeicao) => [
        refeicao.categoria,
        refeicao.nome,
        refeicao.horario,
      ]),
    ).toEqual([
      ["cafe_da_manha", "Café da manhã", "07:00"],
      ["almoco", "Almoço", "12:30"],
      ["lanche", "Lanche da tarde", "16:00"],
    ]);
    // Itens copiados com nome, gramas e valores nutricionais.
    expect(refeicoesCriadas[0]!.itens.create).toEqual([
      expect.objectContaining({
        alimentoId: "food-1",
        alimentoNome: "Arroz branco",
        gramas: 200,
        energiaKcal: 260,
      }),
    ]);
    expect(refeicoesCriadas[1]!.itens.create).toEqual([
      expect.objectContaining({
        alimentoId: "food-2",
        alimentoNome: "Feijão cozido",
        gramas: 100,
        energiaKcal: 76,
      }),
    ]);
    expect(refeicoesCriadas[2]!.itens.create).toEqual([
      expect.objectContaining({
        alimentoId: "food-3",
        alimentoNome: "Iogurte natural",
        gramas: 150,
        energiaKcal: 90,
      }),
    ]);

    // Snapshot, não referência: o plano criado não aponta para os objetos
    // do modelo — editar o modelo depois não altera o plano já criado.
    expect(refeicoesCriadas[0]).not.toBe(modelo.refeicaoPlanos[0]);
    expect(refeicoesCriadas[0]!.itens.create[0]).not.toBe(
      modelo.refeicaoPlanos[0]!.itens[0],
    );
    expect(refeicoesCriadas[0]!.itens.create[0]).toEqual(
      expect.objectContaining({
        alimentoNome: "Arroz branco",
        gramas: 200,
      }),
    );
  });

  it("aplica só as refeições selecionadas quando recebe refeicaoIds", async () => {
    const modelo = linhaModelo();
    let createArgs: { data: { refeicaoPlanos: { create: { nome: string }[] } } } | undefined;
    const db = {
      $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
      plano: {
        findUnique: async () => modelo,
        create: async (args: typeof createArgs) => {
          createArgs = args;
          return { id: "plan-3", nome: modelo.nome };
        },
      },
      refeicaoPlano: {},
      itemRefeicaoPlano: {},
      refeicao: {},
      itemRefeicao: {},
      alimento: {},
    } as unknown as Parameters<typeof createPlanRepository>[0];
    const repository = createPlanRepository(db);

    const resultado = await repository.aplicarTemplate(
      "modelo-1",
      "paciente-1",
      "nutri-1",
      ["ref-m2"],
    );

    expect(resultado).toEqual({ planoId: "plan-3", nome: modelo.nome });
    expect(createArgs!.data.refeicaoPlanos.create).toHaveLength(1);
    expect(createArgs!.data.refeicaoPlanos.create[0]?.nome).toBe("Almoço");
  });

  it("retorna null quando o modelo não existe", async () => {
    const db = {
      $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
      plano: {
        findUnique: async () => null,
        create: async () => {
          throw new Error("não deveria criar plano sem modelo");
        },
      },
      refeicaoPlano: {},
      itemRefeicaoPlano: {},
      refeicao: {},
      itemRefeicao: {},
      alimento: {},
    } as unknown as Parameters<typeof createPlanRepository>[0];
    const repository = createPlanRepository(db);

    await expect(
      repository.aplicarTemplate("modelo-inexistente", "paciente-1", "nutri-1"),
    ).resolves.toBeNull();
  });
});

describe("planRepository.listTemplates — visibilidade de rascunhos (M5)", () => {
  function repoComCaptura() {
    const wheres: unknown[] = [];
    const db = {
      plano: {
        findMany: async (args: { where: unknown }) => {
          wheres.push(args.where);
          return [];
        },
        count: async (args: { where: unknown }) => {
          wheres.push(args.where);
          return 0;
        },
      },
    } as unknown as Parameters<typeof createPlanRepository>[0];
    return { repository: createPlanRepository(db), wheres };
  }

  it("não-admin: só publicado ou próprio, mesmo filtrando publicado=false e buscando texto", async () => {
    const { repository, wheres } = repoComCaptura();

    await repository.listTemplates(
      { publicado: false, q: "emagrecimento" },
      { ownerId: "nutri-1", isAdmin: false }
    );

    const esperado = {
      modelo: true,
      AND: [
        { OR: [{ publicado: true }, { criadoPor: "nutri-1" }] },
        {
          OR: [
            { nome: { contains: "emagrecimento", mode: "insensitive" } },
            { descricao: { contains: "emagrecimento", mode: "insensitive" } },
            { objetivo: { contains: "emagrecimento", mode: "insensitive" } },
          ],
        },
      ],
      publicado: false,
    };
    expect(wheres).toEqual([esperado, esperado]);
  });

  it("admin: sem restrição de visibilidade", async () => {
    const { repository, wheres } = repoComCaptura();

    await repository.listTemplates({}, { ownerId: "admin-1", isAdmin: true });

    expect(wheres).toEqual([{ modelo: true }, { modelo: true }]);
  });
});
