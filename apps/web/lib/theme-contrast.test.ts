// Teste de regressão do dark mode Hallmark: lê os tokens de
// app/globals.css e verifica numericamente o contraste WCAG dos pares
// principais nos dois modos, além da regra de paridade (o escuro mantém
// ou melhora o contraste do claro) e de o matiz âncora nunca mudar.
// Derivação documentada em docs/decisoes.md, "Dark mode (Hallmark)".
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CSS_PATH = fileURLToPath(new URL("../app/globals.css", import.meta.url));

function parseBlock(css: string, startPattern: RegExp): Record<string, string> {
  const start = css.search(startPattern);
  if (start < 0) throw new Error(`bloco não encontrado: ${startPattern}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const block = css.slice(open + 1, close);
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    const name = match[1];
    const value = match[2];
    if (name && value) tokens[name] = value.toLowerCase();
  }
  return tokens;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(hex: string): number {
  const linear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const [r = 0, g = 0, b = 0] = hexToRgb(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste WCAG 2.1 entre duas cores hex. */
export function contrastRatio(a: string, b: string): number {
  const sorted = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  const l1 = sorted[0] ?? 0;
  const l2 = sorted[1] ?? 0;
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Matiz em OKLCH (o espaço onde a derivação foi feita): o matiz de cada
 * token escuro é o mesmo do claro, por construção. */
function oklchHue(hex: string): number {
  const linear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const [r = 0, g = 0, b = 0] = hexToRgb(hex).map(linear);
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  let h = (Math.atan2(bb, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return h;
}

function lightness(hex: string): number {
  const [r = 0, g = 0, b = 0] = hexToRgb(hex).map((v) => v / 255);
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}

/** Mistura preto com `alpha` sobre uma cor hex (o chip translúcido do kbd
 * sobre o botão verde): devolve a cor efetiva vista na tela. */
function blendBlackOver(hex: string, alpha: number): string {
  const [r = 0, g = 0, b = 0] = hexToRgb(hex).map((v) => Math.round(v * (1 - alpha)));
  const toHex = (v: number) => v.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Alfa do chip do kbd (`--kbd-bg: rgb(0 0 0 / <alfa>)`) lido do CSS. */
function kbdBgAlpha(): number {
  const match = css.match(/--kbd-bg:\s*rgb\(\s*0\s+0\s+0\s*\/\s*([\d.]+)\s*\)/);
  if (!match?.[1])
    throw new Error("--kbd-bg não encontrado ou fora do formato rgb(0 0 0 / <alfa>)");
  return Number(match[1]);
}

const css = readFileSync(CSS_PATH, "utf-8");
const light = parseBlock(css, /:root\s*\{/);
const dark = parseBlock(css, /\[data-theme="dark"\]\s+\.app-theme\s*\{/);

// Pares texto/fundo verificados (fg, bg). O piso é o contraste do modo
// claro: o escuro precisa manter ou melhorar cada par (paridade Hallmark).
const PAIRS: Array<[string, string, string]> = [
  ["ink", "bg", "texto/fundo"],
  ["ink-soft", "bg", "texto secundário/fundo"],
  ["muted", "bg", "texto discreto/fundo"],
  ["ink", "panel", "texto/painel"],
  ["muted", "panel", "texto discreto/painel"],
  ["ink-soft", "panel", "texto secundário/painel"],
  ["green-text", "green-soft", "texto verde/fundo verde"],
  ["green-text", "panel", "texto verde/painel"],
  ["red-text", "red-soft", "texto vermelho/fundo vermelho"],
  ["amber-text", "amber-soft", "texto âmbar/fundo âmbar"],
  ["blue-text", "blue-soft", "texto azul/fundo azul"],
  ["purple-text", "purple-soft", "texto roxo/fundo roxo"],
  ["pink-text", "pink-soft", "texto rosa/fundo rosa"],
];

describe("dark mode Hallmark — tokens e contraste", () => {
  it("o bloco escuro redefine todos os tokens do claro", () => {
    for (const name of Object.keys(light)) {
      expect(dark[name]!, `token --${name} ausente no bloco escuro`).toBeDefined();
    }
  });

  it("o bloco escuro não usa preto puro nem branco puro", () => {
    for (const [name, value] of Object.entries(dark)) {
      expect(value, `--${name}`).not.toBe("#000000");
      expect(value, `--${name}`).not.toBe("#ffffff");
    }
  });

  it("a elevação no escuro clareia: painel mais claro que o fundo, e painel-soft mais claro que o painel", () => {
    expect(lightness(dark["panel"]!)).toBeGreaterThan(lightness(dark["bg"]!));
    expect(lightness(dark["panel-soft"]!)).toBeGreaterThan(lightness(dark["panel"]!));
  });

  it("o matiz âncora (verde) e os matizes semânticos não mudam entre os modos", () => {
    for (const name of ["green", "red", "amber", "blue"]) {
      const delta = Math.abs(oklchHue(light[name]!) - oklchHue(dark[name]!));
      expect(delta, `matiz OKLCH de --${name}`).toBeLessThanOrEqual(1.5);
    }
  });

  it("paridade de contraste: cada par no escuro mantém ou melhora o claro", () => {
    for (const [fg, bg, label] of PAIRS) {
      const lightRatio = contrastRatio(light[fg]!, light[bg]!);
      const darkRatio = contrastRatio(dark[fg]!, dark[bg]!);
      expect(
        darkRatio + 0.05,
        `${label}: claro ${lightRatio.toFixed(2)}:1, escuro ${darkRatio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(lightRatio);
    }
  });

  it("pisos de contraste no escuro: texto principal e discreto, pills e tintas de acento", () => {
    expect(contrastRatio(dark["ink"]!, dark["bg"]!)).toBeGreaterThanOrEqual(12);
    expect(contrastRatio(dark["muted"]!, dark["bg"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["green-text"]!, dark["green-soft"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["red-text"]!, dark["red-soft"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["amber-text"]!, dark["amber-soft"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["blue-text"]!, dark["blue-soft"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["purple-text"]!, dark["purple-soft"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["pink-text"]!, dark["pink-soft"]!)).toBeGreaterThanOrEqual(4.5);
    // Tinta sobre o preenchimento do acento (botões): normal e hover.
    expect(contrastRatio(dark["on-green"]!, dark["green"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["on-green"]!, dark["green-dark"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["on-red"]!, dark["red"]!)).toBeGreaterThanOrEqual(4.5);
    // Botões no claro mantêm o piso.
    expect(contrastRatio(light["on-green"]!, light["green"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(light["on-red"]!, light["red"]!)).toBeGreaterThanOrEqual(4.5);
    // Texto secundário sobre o painel, nos dois modos.
    expect(contrastRatio(light["ink-soft"]!, light["panel"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["ink-soft"]!, dark["panel"]!)).toBeGreaterThanOrEqual(4.5);
  });

  it("atalho de teclado (kbd): mesma cor de texto nos dois temas, legível sobre o botão verde (normal e hover)", () => {
    // Cor pedida pelo usuário: a do dark (#acb7b1) nos dois temas.
    expect(light["kbd-text"]).toBe("#acb7b1");
    expect(dark["kbd-text"]).toBe("#acb7b1");
    // O chip do kbd é preto translúcido (--kbd-bg) sobre o verde do botão:
    // a cor efetiva é a mistura; o contraste precisa de ≥ 4.5:1 no normal
    // e no hover, nos dois modos. Valores conferidos à mão: claro 6.51 /
    // 7.53, escuro 5.72 / 5.21.
    const alpha = kbdBgAlpha();
    for (const [green, greenDark, label] of [
      [light["green"]!, light["green-dark"]!, "claro"],
      [dark["green"]!, dark["green-dark"]!, "escuro"],
    ] as const) {
      expect(
        contrastRatio(light["kbd-text"]!, blendBlackOver(green, alpha)),
        `kbd ${label} (botão)`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(light["kbd-text"]!, blendBlackOver(greenDark, alpha)),
        `kbd ${label} (botão hover)`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("hairlines sobrevivem no fundo escuro (linha vs. painel)", () => {
    expect(contrastRatio(dark["line"]!, dark["panel"]!)).toBeGreaterThanOrEqual(1.5);
    expect(contrastRatio(dark["line"]!, dark["panel"]!)).toBeGreaterThanOrEqual(
      contrastRatio(light["line"]!, light["panel"]!),
    );
  });
});
