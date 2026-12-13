// Teste de regressão dos sliders da ficha do paciente (ponto 4 da
// rodada 6): a #87 estilizou o range com `appearance: none`, o input
// com `height: 6px` e o polegar sem `margin-top` — o polegar de 16px
// ficava fora da caixa de 6px do input e o navegador o cortava, então
// só o trilho aparecia (com a cor certa) e nenhum slider era visível.
// O polegar precisa caber dentro da caixa do input e, no WebKit, ser
// recentralizado no trilho com `margin-top` negativo
// ((trilho - polegar) / 2); o Firefox já centraliza sozinho.
// Segue o precedente dos testes de tema: afirmação estática sobre o
// texto do globals.css (jsdom não faz layout de pseudo-elementos).
// Rodada 7, PR 1: o preenchimento (parte 3) também é afirmado aqui —
// antes da #87 o slider era nativo com accent-[var(--green)] e o
// navegador pintava o trecho até o valor com o verde de destaque; o
// restyle da #87 tirou o preenchimento e ele volta como gradiente no
// trilho, na cor original var(--green), com a posição vinda do custom
// property `--range-fill` que o componente define a partir do valor.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CSS_PATH = fileURLToPath(new URL("../app/globals.css", import.meta.url));

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Devolve o corpo da regra cujo seletor é exatamente `selector`. */
function ruleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  if (match === null || match[1] === undefined) {
    throw new Error(`regra ${selector} ausente em globals.css`);
  }
  return match[1];
}

describe("sliders da ficha do paciente (input[type=\"range\"])", () => {
  const css = stripComments(readFileSync(CSS_PATH, "utf-8"));

  it("o input tem a altura do polegar, para o polegar caber dentro da caixa", () => {
    const body = ruleBody(css, 'input[type="range"]');
    expect(body).toContain("height: 16px");
    expect(body).toContain("appearance: none");
  });

  it("o fundo do input é transparente: a barra visível é só o trilho de 6px", () => {
    const body = ruleBody(css, 'input[type="range"]');
    expect(body).toContain("background: transparent");
    expect(body).not.toContain("background: var(--panel-soft)");
  });

  it("o polegar WebKit é recentralizado no trilho com margin-top negativo", () => {
    const body = ruleBody(
      css,
      'input[type="range"]::-webkit-slider-thumb',
    );
    expect(body).toContain("width: 16px");
    expect(body).toContain("height: 16px");
    // (trilho 6px - polegar 16px) / 2 = -5px.
    expect(body).toContain("margin-top: -5px");
    // Rodada 8, PR 1: a cor do polegar vem de --range-color (a cor do
    // macro), com var(--green) como padrão quando não definida.
    expect(body).toContain("background: var(--range-color, var(--green))");
    expect(body).toContain("-webkit-appearance: none");
  });

  it("os trilhos têm 6px com o fundo correto nos dois motores", () => {
    for (const selector of [
      'input[type="range"]::-webkit-slider-runnable-track',
      'input[type="range"]::-moz-range-track',
    ]) {
      const body = ruleBody(css, selector);
      expect(body).toContain("height: 6px");
      // Gradiente do preenchimento: var(--range-color) — a cor do macro,
      // com var(--green) como padrão — até a posição do valor
      // (--range-fill) e var(--panel-soft) depois dela.
      expect(body).toContain(
        "background: linear-gradient(to right, var(--range-color, var(--green)) 0%, var(--range-color, var(--green)) var(--range-fill, 0%), var(--panel-soft) var(--range-fill, 0%), var(--panel-soft) 100%)",
      );
    }
  });

  it("o preenchimento usa a cor do macro, com var(--green) como padrão", () => {
    // Antes da #87 o slider era nativo com accent-[var(--green)] e o
    // navegador pintava o trecho preenchido com o verde de destaque; o
    // restyle da #87 tirou esse preenchimento. A cor restaurada é essa
    // mesma — nunca um verde mais forte nem um literal novo. Rodada 8,
    // PR 1: cada macro pinta o seu slider com a sua cor (a mesma da
    // barra do Resumo), via --range-color; sem --range-color definida,
    // o padrão continua sendo o var(--green) original.
    for (const selector of [
      'input[type="range"]::-webkit-slider-runnable-track',
      'input[type="range"]::-moz-range-track',
    ]) {
      const body = ruleBody(css, selector);
      expect(body).toContain("var(--range-color, var(--green))");
      expect(body).toContain("var(--range-fill");
    }
  });

  it("o polegar do Firefox tem o mesmo tamanho e cor do WebKit", () => {
    const body = ruleBody(css, 'input[type="range"]::-moz-range-thumb');
    expect(body).toContain("width: 16px");
    expect(body).toContain("height: 16px");
    expect(body).toContain("background: var(--range-color, var(--green))");
    expect(body).toContain("border: none");
  });

  it("polegar e trilho usam tokens, nunca cor literal", () => {
    for (const selector of [
      'input[type="range"]::-webkit-slider-runnable-track',
      'input[type="range"]::-webkit-slider-thumb',
      'input[type="range"]::-moz-range-track',
      'input[type="range"]::-moz-range-thumb',
    ]) {
      expect(ruleBody(css, selector)).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }
  });

  it("o foco por teclado continua visível (o input tira o outline padrão)", () => {
    const body = ruleBody(css, 'input[type="range"]:focus-visible');
    expect(body).toContain("outline: 2px solid var(--line-strong)");
  });
});
