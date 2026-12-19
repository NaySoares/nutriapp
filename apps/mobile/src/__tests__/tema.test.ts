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
  it("apresenta a marca e as cinco abas do paciente", () => {
    expect(textosInicio.marca).toBe("SalgaApp");
    expect(Object.values(textosInicio.abas)).toEqual([
      "Início",
      "Meu plano",
      "Compras",
      "Diário",
      "Metas",
    ]);
    // Saúde (pacote 7) entra pelo resumo, sem virar aba nova.
    expect(textosInicio.resumo.saudeTitulo).toBe("Minha saúde");
    expect(textosInicio.resumo.verSaude).toBe("Ver minha saúde");
  });

  it("nenhum texto fica vazio", () => {
    const todos = [
      textosInicio.rodape,
      textosInicio.resumo.tituloHoje,
      textosInicio.resumo.semPlanoDescricao,
      textosInicio.plano.titulo,
      textosInicio.plano.semPlanoDescricao,
      textosInicio.compras.titulo,
      textosInicio.compras.semPlanoDescricao,
      textosInicio.resumo.saudeDescricao,
    ];
    for (const texto of todos) {
      expect(texto.trim().length).toBeGreaterThan(0);
    }
  });
});
