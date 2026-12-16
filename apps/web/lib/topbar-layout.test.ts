// Teste de regressão do header em telas pequenas: o .topbar carrega o
// próprio margin-left porque é irmão de .main no layout de /app (não
// filho) — o reset de .main nos breakpoints não o alcança. A #93 só mexeu
// no flex interno do header (flex-1/min-w-0, shrink-0, flex-wrap) e não
// surtiu efeito visível: até 800px o .topbar mantinha margin-left: 244px
// com a sidebar fora da tela, ou seja, num celular de 360px o header
// tinha só 116px de largura (80px de conteúdo útil) e tudo — título,
// botão de menu, tema, sino e ações — ficava espremido ali. A margem do
// .topbar precisa acompanhar a largura da sidebar em cada breakpoint:
// 244px no desktop, 214px até 1100px e 0 quando a sidebar vira botão.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CSS_PATH = fileURLToPath(new URL("../app/globals.css", import.meta.url));

function mediaLine(css: string, query: string): string {
  const line = css
    .split("\n")
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith(`@media ${query}`));
  expect(line, `breakpoint ${query} não encontrado em globals.css`).toBeDefined();
  return line as string;
}

/** Devolve a declaração do .topbar dentro de uma linha de media query. */
function topbarRule(line: string): string {
  const match = line.match(/\.topbar \{([^}]*)\}/);
  expect(match, `.topbar não encontrado na linha: ${line}`).not.toBeNull();
  return match?.[1] ?? "";
}

describe("topbar — margin-left acompanha a sidebar em cada breakpoint", () => {
  it("no desktop o .topbar desvia da sidebar fixa (244px, mesma margem de .main)", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    expect(css).toContain(".main { margin-left: 244px;");
    expect(css).toContain(".topbar { margin-left: 244px;");
  });

  it("até 1100px o .topbar acompanha a sidebar estreita (214px, sem faixa morta à esquerda)", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    const line = mediaLine(css, "(max-width: 1100px)");
    expect(line).toContain(".sidebar { width: 214px; }");
    expect(topbarRule(line)).toContain("margin-left: 214px");
  });

  it("até 800px o .topbar ocupa a largura total (margin-left: 0, sidebar fora da tela)", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    const line = mediaLine(css, "(max-width: 800px)");
    // A sidebar sai da tela e vira botão; .main e o banner já zeravam
    // a margem — o .topbar precisa zerar também, senão o header fica
    // espremido em (viewport − 244px).
    expect(line).toContain(".sidebar { transform: translateX(-100%);");
    expect(line).toContain(".main { margin-left: 0; }");
    expect(topbarRule(line)).toContain("margin-left: 0");
  });
});

describe("sidebar recolhida — margens acompanham os 76px só no desktop", () => {
  it("recolhida (≥801px) a sidebar tem 76px e .main/.topbar/.persona-banner/.agenda-main desviam 76px", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    expect(css).toContain("@media (min-width: 801px)");
    expect(css).toContain(
      'html[data-sidebar="recolhida"] .app-theme .sidebar { width: 76px;',
    );
    for (const seletor of [".main", ".topbar", ".persona-banner", ".agenda-main"]) {
      expect(css).toContain(
        `html[data-sidebar="recolhida"] .app-theme ${seletor}`,
      );
    }
    expect(css).toContain("margin-left: 76px; }");
  });

  it("recolhida, os rótulos somem e os ícones centralizam", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    expect(css).toContain(
      'html[data-sidebar="recolhida"] .app-theme .nav-label,',
    );
    expect(css).toContain(
      'html[data-sidebar="recolhida"] .app-theme .nav-item { justify-content: center;',
    );
  });

  it("até 800px nada muda: botão de recolher some e tooltip não aparece no drawer", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    expect(css).toContain(".sidebar-alternar { display: none; }");
    expect(css).toContain('.sidebar [role="tooltip"] { display: none; }');
  });
});
