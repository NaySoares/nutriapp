import { describe, expect, it } from "vitest";
import {
  converterMedidaParaGramas,
  decomporDescricaoMedida,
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
