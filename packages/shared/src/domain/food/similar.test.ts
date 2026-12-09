import { describe, expect, it } from "vitest";
import { buscarSimilares, ehNomeSimilar, palavraChave } from "./similar.js";

describe("ehNomeSimilar", () => {
  it("considera nomes iguais parecidos, sem diferenciar acento e maiúscula", () => {
    expect(ehNomeSimilar("Arroz branco", "arroz branco")).toBe(true);
    expect(ehNomeSimilar("Feijão carioca", "feijao carioca")).toBe(true);
  });

  it("considera parecido quando um nome contém o outro", () => {
    expect(ehNomeSimilar("arroz integral", "arroz integral cozido")).toBe(true);
    expect(ehNomeSimilar("banana", "banana prata")).toBe(true);
  });

  it("considera parecido quando compartilham pelo menos metade das palavras", () => {
    expect(ehNomeSimilar("banana prata", "banana")).toBe(true);
    expect(ehNomeSimilar("pão francês integral", "pão integral")).toBe(true);
  });

  it("não considera parecidos nomes de alimentos diferentes", () => {
    expect(ehNomeSimilar("arroz branco", "feijão carioca")).toBe(false);
    expect(ehNomeSimilar("banana prata", "maçã fuji")).toBe(false);
  });

  it("ignora nomes vazios", () => {
    expect(ehNomeSimilar("", "arroz")).toBe(false);
    expect(ehNomeSimilar("arroz", "")).toBe(false);
  });
});

describe("palavraChave", () => {
  it("devolve a primeira palavra com 3+ letras", () => {
    expect(palavraChave("Arroz branco")).toBe("arroz");
    expect(palavraChave("Açaí")).toBe("acai");
  });

  it("ignora palavras curtas no início", () => {
    expect(palavraChave("Óleo de soja")).toBe("oleo");
  });

  it("devolve null quando não há palavra com 3+ letras", () => {
    expect(palavraChave("a e")).toBeNull();
  });
});

describe("buscarSimilares", () => {
  it("filtra a lista mantendo só os parecidos", () => {
    const candidatos = [
      { nomeBusca: "arroz integral" },
      { nomeBusca: "feijao carioca" },
      { nomeBusca: "arroz branco cozido" },
    ];

    const resultado = buscarSimilares("arroz integral cozido", candidatos);

    expect(resultado).toHaveLength(2);
    expect(resultado.map((item) => item.nomeBusca)).toEqual([
      "arroz integral",
      "arroz branco cozido",
    ]);
  });
});
