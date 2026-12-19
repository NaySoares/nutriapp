import { describe, expect, it } from "vitest";

import { tema } from "../tema";
import { textosInicio } from "../textos";

describe("tema", () => {
  it("usa a identidade do SalgaApp: verde sobre fundo claro", () => {
    expect(tema.cores.primaria).toBe("#287653");
    expect(tema.cores.fundo).toBe("#f6f8f5");
  });

  it("todas as cores são hexadecimais válidas", () => {
    for (const cor of Object.values(tema.cores)) {
      expect(cor).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("espaçamentos e tipografia crescem na ordem esperada", () => {
    expect(tema.espacamentos.pequeno).toBeLessThan(tema.espacamentos.medio);
    expect(tema.espacamentos.medio).toBeLessThan(tema.espacamentos.grande);
    expect(tema.tipografia.legenda).toBeLessThan(tema.tipografia.corpo);
    expect(tema.tipografia.corpo).toBeLessThan(tema.tipografia.titulo);
  });
});

describe("textos da tela inicial", () => {
  it("apresenta a marca e as áreas que ainda chegam (metas já são reais na tela)", () => {
    expect(textosInicio.marca).toBe("SalgaApp");
    expect(textosInicio.itens.map((item) => item.titulo)).toEqual([
      "Diário de refeições",
      "Suas consultas",
    ]);
  });

  it("nenhum texto fica vazio", () => {
    const todos = [
      textosInicio.titulo,
      textosInicio.descricao,
      textosInicio.rodape,
      ...textosInicio.itens.flatMap((item) => [item.titulo, item.descricao]),
    ];
    for (const texto of todos) {
      expect(texto.trim().length).toBeGreaterThan(0);
    }
  });
});
