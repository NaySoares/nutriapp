import { describe, expect, it } from "vitest";
import { nomeComPrefixo } from "./helpers";
import { nutritionistUpdateSchema, prefixoNomeSchema } from "./schemas";

describe("nomeComPrefixo", () => {
  it("sem prefixo devolve o nome como está", () => {
    expect(nomeComPrefixo("Ana Souza", null)).toBe("Ana Souza");
    expect(nomeComPrefixo("Ana Souza", undefined)).toBe("Ana Souza");
  });

  it("adiciona Dr. e Dra. antes do nome", () => {
    expect(nomeComPrefixo("Carlos Silva", "dr")).toBe("Dr. Carlos Silva");
    expect(nomeComPrefixo("Ana Souza", "dra")).toBe("Dra. Ana Souza");
  });

  it("não duplica quando o nome já começa com o prefixo escrito", () => {
    expect(nomeComPrefixo("Dr. Carlos Silva", "dr")).toBe("Dr. Carlos Silva");
    expect(nomeComPrefixo("Dra. Ana Souza", "dra")).toBe("Dra. Ana Souza");
    expect(nomeComPrefixo("dr Carlos Silva", "dr")).toBe("dr Carlos Silva");
    expect(nomeComPrefixo("DRA Ana Souza", "dra")).toBe("DRA Ana Souza");
    expect(nomeComPrefixo("Dr.Carlos Silva", "dr")).toBe("Dr.Carlos Silva");
  });

  it("não duplica nem troca quando o nome já traz o outro prefixo", () => {
    expect(nomeComPrefixo("Dra. Ana Souza", "dr")).toBe("Dra. Ana Souza");
    expect(nomeComPrefixo("Dr. Carlos Silva", "dra")).toBe("Dr. Carlos Silva");
  });

  it("nome que só começa com as letras não conta como prefixo", () => {
    expect(nomeComPrefixo("Drake Silva", "dr")).toBe("Dr. Drake Silva");
    expect(nomeComPrefixo("Dravina Souza", "dra")).toBe("Dra. Dravina Souza");
  });

  it("apara espaços e trata nome vazio", () => {
    expect(nomeComPrefixo("  Ana Souza  ", "dra")).toBe("Dra. Ana Souza");
    expect(nomeComPrefixo("   ", "dra")).toBe("");
  });
});

describe("prefixoNomeSchema / nutritionistUpdateSchema", () => {
  it("aceita dr, dra e null (nenhum)", () => {
    expect(prefixoNomeSchema.parse("dr")).toBe("dr");
    expect(prefixoNomeSchema.parse("dra")).toBe("dra");
    expect(prefixoNomeSchema.parse(null)).toBeNull();
  });

  it("recusa qualquer outro valor", () => {
    expect(prefixoNomeSchema.safeParse("Dr.").success).toBe(false);
    expect(prefixoNomeSchema.safeParse("").success).toBe(false);
    expect(prefixoNomeSchema.safeParse(undefined).success).toBe(false);
  });

  it("atualização de perfil aceita só o prefixo, inclusive voltar para nenhum", () => {
    expect(nutritionistUpdateSchema.parse({ prefixoNome: "dra" })).toEqual({
      prefixoNome: "dra",
    });
    expect(nutritionistUpdateSchema.parse({ prefixoNome: null })).toEqual({
      prefixoNome: null,
    });
    expect(
      nutritionistUpdateSchema.safeParse({ prefixoNome: "doutora" }).success,
    ).toBe(false);
  });
});
