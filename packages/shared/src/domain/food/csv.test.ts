import { describe, it, expect } from "vitest";
import { parseFoodCsv, normalizeSearchName } from "./csv";

describe("normalizeSearchName", () => {
  it("remove acentos, minúsculas e espaços", () => {
    expect(normalizeSearchName("  Arroz Integral ")).toBe("arroz integral");
    expect(normalizeSearchName("Açaí")).toBe("acai");
    expect(normalizeSearchName("Pão de Queijo")).toBe("pao de queijo");
  });
});

describe("parseFoodCsv", () => {
  it("lê linhas válidas com vírgula", () => {
    const rows = parseFoodCsv(
      "nome,categoria,porcao,kcal,proteina,carboidrato,gordura,fibra\n" +
        "Banana-prata,Frutas,100 g,98,1.3,26,0.1,2\n" +
        "Aveia em flocos,Cereais e derivados,100 g,394,13.9,66.6,8.5,9.1",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      name: "Banana-prata",
      category: "Frutas",
      portion: "100 g",
      kcal: 98,
      protein: 1.3,
      carbs: 26,
      fat: 0.1,
      fiber: 2,
      valid: true,
    });
  });

  it("aceita ponto e vírgula e números com vírgula decimal", () => {
    const rows = parseFoodCsv(
      "nome;kcal;proteina;carboidrato;gordura\nArroz;130,5;2,7;28,1;0,2",
    );
    expect(rows[0]).toMatchObject({ kcal: 130.5, protein: 2.7, valid: true });
  });

  it("aceita campos entre aspas com vírgula dentro", () => {
    const rows = parseFoodCsv(
      'nome,kcal,proteina,carboidrato,gordura\n"Feijão, carioca",76,4.8,13.6,0.5',
    );
    expect(rows[0]).toMatchObject({ name: "Feijão, carioca", valid: true });
  });

  it("marca inválida a linha sem nome ou sem colunas obrigatórias", () => {
    const rows = parseFoodCsv(
      "nome,kcal,proteina,carboidrato,gordura\n,100,1,2,3\nArroz,100,1,2,3",
    );
    expect(rows[0]!.valid).toBe(false);
    expect(rows[0]!.error).toContain("nome ausente");
    expect(rows[1]!.valid).toBe(true);

    const semColuna = parseFoodCsv("nome,kcal\nArroz,100");
    expect(semColuna[0]!.valid).toBe(false);
    expect(semColuna[0]!.error).toContain("coluna proteína ausente");
  });

  it("marca inválida a linha com número negativo", () => {
    const rows = parseFoodCsv(
      "nome,kcal,proteina,carboidrato,gordura\nArroz,-10,1,2,3",
    );
    expect(rows[0]!.valid).toBe(false);
  });

  it("devolve vazio quando só há cabeçalho", () => {
    expect(parseFoodCsv("nome,kcal,proteina,carboidrato,gordura\n")).toEqual([]);
    expect(parseFoodCsv("")).toEqual([]);
  });

  it("usa padrões para categoria e porção ausentes", () => {
    const rows = parseFoodCsv(
      "nome,kcal,proteina,carboidrato,gordura\nArroz,130,2.7,28,0.2",
    );
    expect(rows[0]).toMatchObject({ category: "Outros", portion: "100 g" });
  });
});
