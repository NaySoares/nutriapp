// Teste de regressão do escopo do dark mode: o tema escuro vale só para a
// área logada (/app). As regras escuras vivem sob .app-theme, aplicado no
// layout de /app; rotas públicas (login, cadastro, recuperar/redefinir
// senha, landing) não têm o escopo e permanecem sempre claras, mesmo com
// data-theme="dark" no <html> (o anti-flash e a store continuam a aplicá-lo
// no documento — o que muda é que nenhuma regra escura casa fora do escopo).
// Ver docs/decisoes.md, "Dark mode (Hallmark)".
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CSS_PATH = fileURLToPath(new URL("../app/globals.css", import.meta.url));
const LAYOUT_PATH = fileURLToPath(
  new URL("../app/app/layout.tsx", import.meta.url),
);

describe("dark mode — escopo restrito à área logada", () => {
  it("toda regra escura está sob .app-theme (nenhum seletor [data-theme=\"dark\"] sem escopo)", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    const unscoped = css
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith('[data-theme="dark"]'))
      .filter((line) => !line.startsWith('[data-theme="dark"] .app-theme'));
    expect(unscoped).toEqual([]);
  });

  it("o layout de /app aplica a classe .app-theme no container (com Toaster e ModalHost dentro)", () => {
    const layout = readFileSync(LAYOUT_PATH, "utf-8");
    expect(layout).toContain('className="app-theme min-h-screen"');
    const scopeStart = layout.indexOf('className="app-theme min-h-screen"');
    const scopeEnd = layout.indexOf("</div>", scopeStart);
    const inside = layout.slice(scopeStart, scopeEnd);
    expect(inside).toContain("<Toaster");
    expect(inside).toContain("<ModalHost");
  });

  it("o esquema escuro de controles nativos (color-scheme: dark) só existe dentro do bloco com escopo", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    const occurrences = css.match(/color-scheme: dark;/g) ?? [];
    expect(occurrences).toHaveLength(1);
    const scopedBlock = css.slice(
      css.indexOf('[data-theme="dark"] .app-theme {'),
    );
    expect(scopedBlock).toContain("color-scheme: dark;");
  });
});
