import { describe, expect, it } from "vitest";
import type { PlanoModeloCreateInput } from "@salgaapp/shared";
import {
  resolverRefeicoesParaSnapshot,
  type RefeicaoSnapshotFonte,
} from "./mealSnapshotResolver.js";

const RECIPE_ID = "123e4567-e89b-12d3-a456-426614174002";
const FOOD_ID = "123e4567-e89b-12d3-a456-426614174003";

/** Receita composta com 1 item: arroz 200 g (100 g = 130 kcal). */
function receitaComposta(overrides: Record<string, unknown> = {}) {
  return {
    id: RECIPE_ID,
    nome: "Arroz com feijão",
    descricao: "Arroz branco com feijão carioca",
    tipo: "composta" as const,
    energiaKcal: null,
    proteinaG: null,
    lipidiosG: null,
    carboidratoG: null,
    fibraG: null,
    sodioMg: null,
    porcaoGramas: null,
    arquivadoEm: null,
    itens: [
      {
        alimentoId: FOOD_ID,
        gramas: 200,
        medidaId: null,
        quantidadeMedida: null,
        ordem: 0,
        alimento: {
          id: FOOD_ID,
          nome: "Arroz branco",
          porcaoReferencia: 100,
          energiaKcal: 130,
          proteinaG: 2.7,
          lipidiosG: 0.3,
          carboidratoG: 28,
          fibraG: 0.4,
          sodioMg: 1,
        },
      },
    ],
    ...overrides,
  };
}

/** Receita preparada: usa os macros gravados, sem recalcular dos itens. */
function receitaPreparada(overrides: Record<string, unknown> = {}) {
  return {
    id: RECIPE_ID,
    nome: "Iogurte natural",
    descricao: "Pote de iogurte",
    tipo: "preparada" as const,
    energiaKcal: 61,
    proteinaG: 3.5,
    lipidiosG: 3.3,
    carboidratoG: 4.7,
    fibraG: 0,
    sodioMg: 52,
    porcaoGramas: 170,
    arquivadoEm: null,
    itens: [
      {
        alimentoId: FOOD_ID,
        gramas: 170,
        medidaId: null,
        quantidadeMedida: null,
        ordem: 0,
        alimento: {
          id: FOOD_ID,
          nome: "Iogurte natural integral",
          porcaoReferencia: 100,
          energiaKcal: 61,
          proteinaG: 3.5,
          lipidiosG: 3.3,
          carboidratoG: 4.7,
          fibraG: 0,
          sodioMg: 52,
        },
      },
    ],
    ...overrides,
  };
}

function alimentoSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    id: FOOD_ID,
    nome: "Arroz branco",
    porcaoReferencia: 100,
    energiaKcal: 130,
    proteinaG: 2.7,
    lipidiosG: 0.3,
    carboidratoG: 28,
    fibraG: 0.4,
    sodioMg: 1,
    arquivadoEm: null,
    ...overrides,
  };
}

function fonteMock(
  overrides: Partial<RefeicaoSnapshotFonte> = {},
): RefeicaoSnapshotFonte {
  return {
    findRecipeForSnapshot: async () => null,
    findFoodsForSnapshot: async () => [],
    ...overrides,
  };
}

type RefeicaoEntrada = PlanoModeloCreateInput["refeicoes"][number];

function refeicaoDeReceita(overrides: Partial<RefeicaoEntrada> = {}): RefeicaoEntrada {
  return {
    refeicaoId: RECIPE_ID,
    nome: "Almoço",
    descricao: null,
    tipo: "composta",
    categoria: "almoco",
    horario: "12:30",
    ordem: 0,
    ...overrides,
  };
}

function refeicaoLivre(overrides: Partial<RefeicaoEntrada> = {}): RefeicaoEntrada {
  return {
    refeicaoId: null,
    nome: "Lanche",
    descricao: null,
    tipo: "composta",
    categoria: "lanche",
    horario: null,
    ordem: 0,
    porcaoGramas: null,
    itens: [
      {
        alimentoId: FOOD_ID,
        alimentoNome: "Arroz branco",
        gramas: 100,
        medidaId: null,
        medidaDescricao: null,
        quantidadeMedida: null,
        ordem: 0,
        energiaKcal: null,
        proteinaG: null,
        lipidiosG: null,
        carboidratoG: null,
        fibraG: null,
        sodioMg: null,
      },
    ],
    ...overrides,
  };
}

describe("resolverRefeicoesParaSnapshot", () => {
  it("faz snapshot da receita composta recalculando os macros dos itens", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita()],
      fonteMock({
        findRecipeForSnapshot: async () => receitaComposta() as never,
      }),
      "modelo",
    );

    expect("snapshots" in result && result.snapshots).toHaveLength(1);
    if (!("snapshots" in result)) return;
    const snapshot = result.snapshots[0]!;
    expect(snapshot.refeicaoId).toBe(RECIPE_ID);
    expect(snapshot.nome).toBe("Arroz com feijão");
    // 200 g de arroz (130 kcal / 100 g) = 260 kcal.
    expect(snapshot.energiaKcal).toBe(260);
    expect(snapshot.porcaoGramas).toBe(200);
    expect(snapshot.itens).toHaveLength(1);
    expect(snapshot.itens[0]?.alimentoNome).toBe("Arroz branco");
    expect(snapshot.itens[0]?.energiaKcal).toBe(260);
  });

  it("usa os macros gravados na receita preparada", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita()],
      fonteMock({
        findRecipeForSnapshot: async () => receitaPreparada() as never,
      }),
      "plano",
    );

    expect("snapshots" in result && result.snapshots).toHaveLength(1);
    if (!("snapshots" in result)) return;
    const snapshot = result.snapshots[0]!;
    expect(snapshot.energiaKcal).toBe(61);
    expect(snapshot.porcaoGramas).toBe(170);
  });

  it("resolve refeição livre calculando os valores por gramas dos alimentos", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoLivre()],
      fonteMock({
        findFoodsForSnapshot: async () => [alimentoSnapshot() as never],
      }),
      "modelo",
    );

    expect("snapshots" in result && result.snapshots).toHaveLength(1);
    if (!("snapshots" in result)) return;
    const snapshot = result.snapshots[0]!;
    expect(snapshot.refeicaoId).toBeNull();
    expect(snapshot.energiaKcal).toBe(130);
    expect(snapshot.itens[0]?.energiaKcal).toBe(130);
  });

  it("recusa receita inexistente", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita()],
      fonteMock(),
      "modelo",
    );

    expect(result).toEqual({ erro: "Receita não encontrada (refeição 1)." });
  });

  it("recusa receita arquivada com o destino no texto do erro", async () => {
    const modelo = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita()],
      fonteMock({
        findRecipeForSnapshot: async () =>
          receitaComposta({ arquivadoEm: new Date() }) as never,
      }),
      "modelo",
    );
    const plano = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita()],
      fonteMock({
        findRecipeForSnapshot: async () =>
          receitaComposta({ arquivadoEm: new Date() }) as never,
      }),
      "plano",
    );

    expect(modelo).toEqual({
      erro: "A receita “Arroz com feijão” está arquivada e não pode entrar em um modelo novo.",
    });
    expect(plano).toEqual({
      erro: "A receita “Arroz com feijão” está arquivada e não pode entrar em um plano novo.",
    });
  });

  it("recusa alimento arquivado em refeição livre", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoLivre()],
      fonteMock({
        findFoodsForSnapshot: async () =>
          [alimentoSnapshot({ arquivadoEm: new Date() }) as never],
      }),
      "plano",
    );

    expect(result).toEqual({
      erro: "O alimento “Arroz branco” está arquivado e não pode entrar em um plano novo.",
    });
  });

  it("recusa alimento não encontrado em refeição livre", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoLivre()],
      fonteMock(),
      "modelo",
    );

    expect(result).toEqual({ erro: "Alimento não encontrado (refeição 1)." });
  });

  it("carrega os substitutos do item livre e não os soma nos totais da refeição", async () => {
    const substituto = {
      alimentoId: "123e4567-e89b-12d3-a456-426614174004",
      alimentoNome: "Batata doce",
      gramas: 100,
      energiaKcal: 77,
      proteinaG: 1.3,
      lipidiosG: 0.1,
      carboidratoG: 18.4,
      fibraG: 2.1,
      sodioMg: 7,
    };
    const result = await resolverRefeicoesParaSnapshot(
      [
        refeicaoLivre({
          itens: [
            {
              alimentoId: FOOD_ID,
              alimentoNome: "Arroz branco",
              gramas: 100,
              medidaId: null,
              medidaDescricao: null,
              quantidadeMedida: null,
              ordem: 0,
              energiaKcal: null,
              proteinaG: null,
              lipidiosG: null,
              carboidratoG: null,
              fibraG: null,
              sodioMg: null,
              substitutos: [substituto],
            },
          ],
        }),
      ],
      fonteMock({
        findFoodsForSnapshot: async () => [alimentoSnapshot() as never],
      }),
      "plano",
    );

    expect("snapshots" in result && result.snapshots).toHaveLength(1);
    if (!("snapshots" in result)) return;
    const snapshot = result.snapshots[0]!;
    expect(snapshot.itens[0]?.substitutos).toEqual([substituto]);
    // Totais da refeição: só o arroz (130 kcal); a batata (77 kcal) não soma.
    expect(snapshot.energiaKcal).toBe(130);
  });

  it("observação digitada prevalece sobre a descrição da receita", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita({ descricao: "Montar o prato com metade de salada." })],
      fonteMock({
        findRecipeForSnapshot: async () => receitaComposta() as never,
      }),
      "plano",
    );

    if (!("snapshots" in result)) throw new Error("esperava snapshots");
    expect(result.snapshots[0]?.descricao).toBe(
      "Montar o prato com metade de salada.",
    );
  });

  it("observação limpa (null) não volta para a descrição da receita", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita({ descricao: null })],
      fonteMock({
        findRecipeForSnapshot: async () => receitaComposta() as never,
      }),
      "plano",
    );

    if (!("snapshots" in result)) throw new Error("esperava snapshots");
    expect(result.snapshots[0]?.descricao).toBeNull();
  });

  it("sem o campo na entrada, a descrição da receita vira a anotação", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita({ descricao: undefined })],
      fonteMock({
        findRecipeForSnapshot: async () => receitaComposta() as never,
      }),
      "modelo",
    );

    if (!("snapshots" in result)) throw new Error("esperava snapshots");
    expect(result.snapshots[0]?.descricao).toBe(
      "Arroz branco com feijão carioca",
    );
  });

  it("observação da refeição livre é gravada como veio", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoLivre({ descricao: "Comer devagar, sem celular." })],
      fonteMock({
        findFoodsForSnapshot: async () => [alimentoSnapshot() as never],
      }),
      "plano",
    );

    if (!("snapshots" in result)) throw new Error("esperava snapshots");
    expect(result.snapshots[0]?.descricao).toBe("Comer devagar, sem celular.");
  });

  it("anotação do alimento especial é gravada como veio (texto e null)", async () => {
    // A anotação do especial é editável na tela do plano: o texto novo
    // prevalece e `null` apaga a anotação — o servidor não pode
    // restaurar a descrição da receita por cima da edição/remoção.
    for (const descricao of ["Preparar sem sal.", null]) {
      const result = await resolverRefeicoesParaSnapshot(
        [
          refeicaoLivre({
            itens: [
              {
                alimentoNome: "Omelete com queijo",
                gramas: 150,
                ordem: 0,
                refeicaoEspecial: {
                  refeicaoId: RECIPE_ID,
                  nome: "Omelete com queijo",
                  descricao,
                  tipo: "composta",
                  itens: [],
                },
              },
            ],
          }),
        ],
        fonteMock(),
        "plano",
      );

      if (!("snapshots" in result)) throw new Error("esperava snapshots");
      expect(
        result.snapshots[0]?.itens[0]?.refeicaoEspecial?.descricao,
      ).toBe(descricao);
    }
  });

  it("itens de receita nascem sem substitutos", async () => {
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita()],
      fonteMock({
        findRecipeForSnapshot: async () => receitaComposta() as never,
      }),
      "plano",
    );

    expect("snapshots" in result && result.snapshots).toHaveLength(1);
    if (!("snapshots" in result)) return;
    expect(result.snapshots[0]?.itens[0]?.substitutos).toEqual([]);
  });

  it("leva a medida caseira da receita para o snapshot do plano (descrição + quantidade + gramas)", async () => {
    const receita = receitaComposta();
    receita.itens = [
      {
        ...receita.itens[0]!,
        gramas: 50,
        medidaId: "123e4567-e89b-12d3-a456-426614174010",
        medidaDescricao: "colher de sopa cheia",
        quantidadeMedida: 2,
        medida: { descricao: "colher de sopa rasa" },
      },
    ] as never;
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita()],
      fonteMock({ findRecipeForSnapshot: async () => receita as never }),
      "plano",
    );
    if (!("snapshots" in result)) throw new Error("esperava snapshots");
    const item = result.snapshots[0]?.itens[0];
    // Snapshot da receita manda: renomear a medida não reescreve o plano.
    expect(item?.medidaDescricao).toBe("colher de sopa cheia");
    expect(item?.quantidadeMedida).toBe(2);
    expect(item?.gramas).toBe(50);
  });

  it("item de receita antigo, sem snapshot, recupera a descrição da medida pelo vínculo", async () => {
    const receita = receitaComposta();
    receita.itens = [
      {
        ...receita.itens[0]!,
        medidaId: "123e4567-e89b-12d3-a456-426614174010",
        medidaDescricao: null,
        quantidadeMedida: 4,
        medida: { descricao: "colher de servir" },
      },
    ] as never;
    const result = await resolverRefeicoesParaSnapshot(
      [refeicaoDeReceita()],
      fonteMock({ findRecipeForSnapshot: async () => receita as never }),
      "plano",
    );
    if (!("snapshots" in result)) throw new Error("esperava snapshots");
    expect(result.snapshots[0]?.itens[0]?.medidaDescricao).toBe(
      "colher de servir",
    );
  });
});
