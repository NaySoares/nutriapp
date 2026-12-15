import { describe, expect, it } from "vitest";
import {
  ajustarGramasParaMedida,
  converterMedidaParaGramas,
  decomporDescricaoMedida,
  escolherMedidaPadraoMaisProxima,
  montarDescricaoMedida,
  UTENSILIOS_MEDIDA_CASEIRA,
} from "./constants.js";
import {
  medidaCaseiraCreateSchema,
  medidaCaseiraPromoverSchema,
} from "./schemas.js";

describe("montarDescricaoMedida", () => {
  it("monta utensílio + qualificador", () => {
    expect(
      montarDescricaoMedida({
        utensilio: "colher de sopa",
        qualificador: "cheia",
      }),
    ).toBe("colher de sopa cheia");
  });

  it("sem qualificador, só o utensílio", () => {
    expect(montarDescricaoMedida({ utensilio: "xícara" })).toBe("xícara");
    expect(
      montarDescricaoMedida({ utensilio: "xícara", qualificador: "  " }),
    ).toBe("xícara");
  });

  it("“outra” usa o texto livre; sem texto, null", () => {
    expect(
      montarDescricaoMedida({
        utensilio: "outra",
        descricaoLivre: "  concha   de feijão ",
      }),
    ).toBe("concha de feijão");
    expect(montarDescricaoMedida({ utensilio: "outra" })).toBeNull();
  });

  it("a lista fixa tem os 18 utensílios decididos", () => {
    expect(UTENSILIOS_MEDIDA_CASEIRA).toHaveLength(18);
    expect(UTENSILIOS_MEDIDA_CASEIRA).toContain("colher de café");
    expect(UTENSILIOS_MEDIDA_CASEIRA).toContain("punhado");
  });
});

describe("decomporDescricaoMedida", () => {
  it("separa utensílio e qualificador (utensílio mais longo primeiro)", () => {
    expect(decomporDescricaoMedida("colher de sopa cheia")).toEqual({
      utensilio: "colher de sopa",
      qualificador: "cheia",
      descricaoLivre: "",
    });
    expect(decomporDescricaoMedida("filé médio")).toEqual({
      utensilio: "filé",
      qualificador: "médio",
      descricaoLivre: "",
    });
  });

  it("texto fora da lista vira “outra”", () => {
    expect(decomporDescricaoMedida("escumadeira de servir")).toEqual({
      utensilio: "escumadeira",
      qualificador: "de servir",
      descricaoLivre: "",
    });
    expect(decomporDescricaoMedida("pegador de macarrão")).toEqual({
      utensilio: "outra",
      qualificador: "",
      descricaoLivre: "pegador de macarrão",
    });
  });
});

describe("converterMedidaParaGramas", () => {
  it("quantidade × gramas da medida, com 2 casas", () => {
    expect(converterMedidaParaGramas(2, 15)).toBe(30);
    expect(converterMedidaParaGramas(0.5, 15)).toBe(7.5);
    expect(converterMedidaParaGramas(3, 12.33)).toBe(36.99);
  });
});

describe("ajustarGramasParaMedida", () => {
  it("múltiplo exato mantém os gramas (80 g, medida de 40 g → 2 × = 80 g)", () => {
    expect(ajustarGramasParaMedida(80, 40)).toEqual({
      quantidadeMedida: 2,
      gramas: 80,
      excessoPct: 0,
    });
  });

  it("arredonda sempre para cima (70 g, medida de 40 g → 2 × = 80 g)", () => {
    const ajuste = ajustarGramasParaMedida(70, 40);
    expect(ajuste.quantidadeMedida).toBe(2);
    expect(ajuste.gramas).toBe(80);
    expect(ajuste.excessoPct).toBeCloseTo(14.2857, 3);
  });

  it("quantidade menor que a medida vira 1 × e o excesso passa de 20%", () => {
    const ajuste = ajustarGramasParaMedida(30, 40);
    expect(ajuste.quantidadeMedida).toBe(1);
    expect(ajuste.gramas).toBe(40);
    expect(ajuste.excessoPct).toBeCloseTo(33.3333, 3);
    expect(ajuste.excessoPct).toBeGreaterThan(20);
  });

  it("exatamente +20% não passa do limite do aviso", () => {
    // 100 g com medida de 60 g → 2 × = 120 g (+20% exatos).
    expect(ajustarGramasParaMedida(100, 60).excessoPct).toBeCloseTo(20, 9);
  });
});

describe("escolherMedidaPadraoMaisProxima", () => {
  const padroes = [
    { descricao: "colher de sopa", gramas: 15 },
    { descricao: "concha", gramas: 40 },
    { descricao: "xícara", gramas: 90 },
  ];

  it("vence o menor excesso no ajuste para cima", () => {
    // 70 g: colher 5 × = 75 g (+5); concha 2 × = 80 g (+10);
    // xícara 1 × = 90 g (+20) → colher de sopa.
    const escolha = escolherMedidaPadraoMaisProxima(70, padroes);
    expect(escolha?.medida.descricao).toBe("colher de sopa");
    expect(escolha?.ajuste).toEqual({
      quantidadeMedida: 5,
      gramas: 75,
      excessoPct: expect.closeTo(7.1428, 3),
    });
  });

  it("empate no excesso: vence a medida de mais gramas (menos unidades)", () => {
    const escolha = escolherMedidaPadraoMaisProxima(60, [
      { descricao: "colher de servir", gramas: 20 },
      { descricao: "concha", gramas: 30 },
    ]);
    expect(escolha?.medida.descricao).toBe("concha");
    expect(escolha?.ajuste.quantidadeMedida).toBe(2);
  });

  it("sem medida padrão válida, null (item sai só em gramas)", () => {
    expect(escolherMedidaPadraoMaisProxima(70, [])).toBeNull();
    expect(
      escolherMedidaPadraoMaisProxima(70, [{ descricao: "x", gramas: 0 }]),
    ).toBeNull();
    expect(escolherMedidaPadraoMaisProxima(0, padroes)).toBeNull();
  });
});

describe("medidaCaseiraCreateSchema", () => {
  it("aceita utensílio da lista com qualificador e gramas", () => {
    expect(
      medidaCaseiraCreateSchema.safeParse({
        utensilio: "colher de sopa",
        qualificador: "cheia",
        gramas: 15,
      }).success,
    ).toBe(true);
  });

  it("rejeita utensílio fora da lista e gramas não positivas", () => {
    expect(
      medidaCaseiraCreateSchema.safeParse({
        utensilio: "pegador",
        gramas: 15,
      }).success,
    ).toBe(false);
    expect(
      medidaCaseiraCreateSchema.safeParse({
        utensilio: "copo",
        gramas: 0,
      }).success,
    ).toBe(false);
  });

  it("“outra” exige texto livre; utensílio da lista recusa texto livre", () => {
    expect(
      medidaCaseiraCreateSchema.safeParse({ utensilio: "outra", gramas: 20 })
        .success,
    ).toBe(false);
    expect(
      medidaCaseiraCreateSchema.safeParse({
        utensilio: "outra",
        descricaoLivre: "pegador de macarrão",
        gramas: 20,
      }).success,
    ).toBe(true);
    expect(
      medidaCaseiraCreateSchema.safeParse({
        utensilio: "copo",
        descricaoLivre: "copo grande da casa",
        gramas: 20,
      }).success,
    ).toBe(false);
  });

  it("promoção aceita renomear ou manter a descrição", () => {
    expect(medidaCaseiraPromoverSchema.safeParse({}).success).toBe(true);
    expect(
      medidaCaseiraPromoverSchema.safeParse({ descricao: "concha média" })
        .success,
    ).toBe(true);
    expect(
      medidaCaseiraPromoverSchema.safeParse({ descricao: "  " }).success,
    ).toBe(false);
  });
});
