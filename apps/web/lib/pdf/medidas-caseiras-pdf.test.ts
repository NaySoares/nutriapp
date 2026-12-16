import { describe, expect, it } from "vitest";
import {
  alimentosSemMedidaNoPdf,
  aplicarOpcaoMedidasCaseirasPdf,
} from "./medidas-caseiras-pdf";
import type {
  DadosPlanoAlimentarPdf,
  ItemPlanoPdf,
  SubstitutoPdf,
} from "./plano-alimentar";

const nutrientes = {
  energiaKcal: 100,
  proteinaG: 10,
  lipidiosG: 5,
  carboidratoG: 20,
  fibraG: null,
  sodioMg: 50,
};

function item(parcial: Partial<ItemPlanoPdf>): ItemPlanoPdf {
  return {
    nome: "Alimento",
    alimentoId: "alimento-1",
    gramas: 70,
    medidaDescricao: null,
    quantidadeMedida: null,
    nutrientes: { ...nutrientes },
    substitutos: [],
    composicao: null,
    descricaoEspecial: null,
    ...parcial,
  };
}

function dados(itens: ItemPlanoPdf[]): DadosPlanoAlimentarPdf {
  return {
    nome: "Plano",
    pacienteNome: "Maria Silva",
    criadoEm: null,
    metaKcal: null,
    objetivo: null,
    descricao: null,
    refeicoes: [
      {
        nome: "Almoço",
        horario: "12:00",
        categoria: "Almoço",
        descricao: null,
        itens,
        nutrientesSemItens: null,
        porcaoGramas: null,
      },
    ],
  };
}

function substituto(parcial: Partial<SubstitutoPdf> = {}): SubstitutoPdf {
  return {
    nome: "Substituto",
    alimentoId: "alimento-2",
    gramas: 70,
    medidaDescricao: null,
    quantidadeMedida: null,
    nutrientes: { ...nutrientes },
    ...parcial,
  };
}

const padroes = new Map([
  [
    "alimento-1",
    [
      { descricao: "colher de sopa", gramas: 15 },
      { descricao: "concha", gramas: 40 },
    ],
  ],
  ["alimento-2", [{ descricao: "colher de sopa", gramas: 15 }]],
]);

describe("aplicarOpcaoMedidasCaseirasPdf — incluindo", () => {
  it("item com medida na tela usa a medida da tela, sem mudar valores", () => {
    const original = dados([
      item({ medidaDescricao: "xícara cheia", quantidadeMedida: 1, gramas: 120 }),
    ]);
    const resultado = aplicarOpcaoMedidasCaseirasPdf(original, true, padroes);
    expect(resultado.refeicoes[0]?.itens[0]).toEqual(
      original.refeicoes[0]?.itens[0],
    );
  });

  it("item sem medida usa a padrão mais próxima, para cima, e os nutrientes acompanham", () => {
    // 70 g: colher 5 × 15 g = 75 g (+5) vence concha 2 × 40 g = 80 g.
    const resultado = aplicarOpcaoMedidasCaseirasPdf(
      dados([item({})]),
      true,
      padroes,
    );
    const ajustado = resultado.refeicoes[0]?.itens[0];
    expect(ajustado?.medidaDescricao).toBe("colher de sopa");
    expect(ajustado?.quantidadeMedida).toBe(5);
    expect(ajustado?.gramas).toBe(75);
    expect(ajustado?.nutrientes.energiaKcal).toBeCloseTo(100 * (75 / 70));
    expect(ajustado?.nutrientes.fibraG).toBeNull();
  });

  it("sem medida padrão cadastrada, o item sai só em gramas", () => {
    const resultado = aplicarOpcaoMedidasCaseirasPdf(
      dados([item({ alimentoId: "sem-padrao" }), item({ alimentoId: null })]),
      true,
      padroes,
    );
    for (const ajustado of resultado.refeicoes[0]?.itens ?? []) {
      expect(ajustado.medidaDescricao).toBeNull();
      expect(ajustado.quantidadeMedida).toBeNull();
      expect(ajustado.gramas).toBe(70);
    }
  });
});

describe("aplicarOpcaoMedidasCaseirasPdf — substitutos incluindo", () => {
  it("substituto com medida na tela mantém quantidade × medida (gramas)", () => {
    const resultado = aplicarOpcaoMedidasCaseirasPdf(
      dados([
        item({
          substitutos: [
            substituto({
              medidaDescricao: "filé médio",
              quantidadeMedida: 1,
              gramas: 120,
            }),
          ],
        }),
      ]),
      true,
      padroes,
    );
    const sub = resultado.refeicoes[0]?.itens[0]?.substitutos[0];
    expect(sub?.medidaDescricao).toBe("filé médio");
    expect(sub?.quantidadeMedida).toBe(1);
    expect(sub?.gramas).toBe(120);
    expect(sub?.nutrientes.energiaKcal).toBe(100);
  });

  it("substituto sem medida usa a padrão mais próxima, para cima, nutrientes acompanham", () => {
    // 70 g com colher de 15 g: 5 × 15 g = 75 g.
    const resultado = aplicarOpcaoMedidasCaseirasPdf(
      dados([item({ substitutos: [substituto()] })]),
      true,
      padroes,
    );
    const sub = resultado.refeicoes[0]?.itens[0]?.substitutos[0];
    expect(sub?.medidaDescricao).toBe("colher de sopa");
    expect(sub?.quantidadeMedida).toBe(5);
    expect(sub?.gramas).toBe(75);
    expect(sub?.nutrientes.energiaKcal).toBeCloseTo(100 * (75 / 70));
  });

  it("substituto sem medida e sem padrão cadastrada sai só em gramas", () => {
    const resultado = aplicarOpcaoMedidasCaseirasPdf(
      dados([
        item({
          substitutos: [
            substituto({ alimentoId: "sem-padrao" }),
            substituto({ alimentoId: null }),
          ],
        }),
      ]),
      true,
      padroes,
    );
    for (const sub of resultado.refeicoes[0]?.itens[0]?.substitutos ?? []) {
      expect(sub.medidaDescricao).toBeNull();
      expect(sub.quantidadeMedida).toBeNull();
      expect(sub.gramas).toBe(70);
    }
  });

  it("composição do especial segue a mesma regra do item", () => {
    const resultado = aplicarOpcaoMedidasCaseirasPdf(
      dados([
        item({
          alimentoId: null,
          composicao: [
            {
              nome: "Batata",
              alimentoId: "alimento-2",
              gramas: 70,
              medidaDescricao: null,
              quantidadeMedida: null,
            },
            {
              nome: "Cenoura",
              alimentoId: null,
              gramas: 100,
              medidaDescricao: "unidade média",
              quantidadeMedida: 2,
            },
          ],
        }),
      ]),
      true,
      padroes,
    );
    const composicao = resultado.refeicoes[0]?.itens[0]?.composicao;
    expect(composicao?.[0]).toMatchObject({
      medidaDescricao: "colher de sopa",
      quantidadeMedida: 5,
      gramas: 75,
    });
    expect(composicao?.[1]).toMatchObject({
      medidaDescricao: "unidade média",
      quantidadeMedida: 2,
      gramas: 100,
    });
  });
});

describe("aplicarOpcaoMedidasCaseirasPdf — não incluindo", () => {
  it("todos os itens saem só em gramas, valores intactos", () => {
    const resultado = aplicarOpcaoMedidasCaseirasPdf(
      dados([
        item({ medidaDescricao: "concha", quantidadeMedida: 2, gramas: 80 }),
        item({}),
      ]),
      false,
      padroes,
    );
    for (const ajustado of resultado.refeicoes[0]?.itens ?? []) {
      expect(ajustado.medidaDescricao).toBeNull();
      expect(ajustado.quantidadeMedida).toBeNull();
    }
    expect(resultado.refeicoes[0]?.itens[0]?.gramas).toBe(80);
    expect(resultado.refeicoes[0]?.itens[0]?.nutrientes.energiaKcal).toBe(100);
  });
});

describe("aplicarOpcaoMedidasCaseirasPdf — não incluindo substitutos", () => {
  it("substituto e composição também saem só em gramas, valores intactos", () => {
    const resultado = aplicarOpcaoMedidasCaseirasPdf(
      dados([
        item({
          medidaDescricao: "concha",
          quantidadeMedida: 2,
          gramas: 80,
          substitutos: [
            substituto({
              medidaDescricao: "filé médio",
              quantidadeMedida: 1,
              gramas: 120,
            }),
          ],
          composicao: [
            {
              nome: "Batata",
              alimentoId: "alimento-2",
              gramas: 150,
              medidaDescricao: "unidade média",
              quantidadeMedida: 2,
            },
          ],
        }),
      ]),
      false,
      padroes,
    );
    const ajustado = resultado.refeicoes[0]?.itens[0];
    expect(ajustado?.medidaDescricao).toBeNull();
    expect(ajustado?.substitutos[0]?.medidaDescricao).toBeNull();
    expect(ajustado?.substitutos[0]?.quantidadeMedida).toBeNull();
    expect(ajustado?.substitutos[0]?.gramas).toBe(120);
    expect(ajustado?.substitutos[0]?.nutrientes.energiaKcal).toBe(100);
    expect(ajustado?.composicao?.[0]?.medidaDescricao).toBeNull();
    expect(ajustado?.composicao?.[0]?.quantidadeMedida).toBeNull();
    expect(ajustado?.composicao?.[0]?.gramas).toBe(150);
  });
});

describe("alimentosSemMedidaNoPdf", () => {
  it("lista uma vez cada alimento de item sem medida", () => {
    expect(
      alimentosSemMedidaNoPdf(
        dados([
          item({}),
          item({}),
          item({ alimentoId: "alimento-2" }),
          item({
            alimentoId: "alimento-3",
            medidaDescricao: "concha",
            quantidadeMedida: 1,
          }),
          item({ alimentoId: null }),
        ]),
      ),
    ).toEqual(["alimento-1", "alimento-2"]);
  });

  it("inclui substituto e composição sem medida, uma vez cada", () => {
    expect(
      alimentosSemMedidaNoPdf(
        dados([
          item({
            alimentoId: null,
            substitutos: [
              substituto({ alimentoId: "sub-1" }),
              substituto({ alimentoId: "sub-1" }),
              substituto({
                alimentoId: "sub-2",
                medidaDescricao: "filé médio",
                quantidadeMedida: 1,
              }),
              substituto({ alimentoId: null }),
            ],
            composicao: [
              {
                nome: "Batata",
                alimentoId: "comp-1",
                gramas: 70,
                medidaDescricao: null,
                quantidadeMedida: null,
              },
            ],
          }),
        ]),
      ),
    ).toEqual(["sub-1", "comp-1"]);
  });
});
