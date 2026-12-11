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
const ROOT_LAYOUT_PATH = fileURLToPath(
  new URL("../app/layout.tsx", import.meta.url),
);
const AUTH_SHELL_PATH = fileURLToPath(
  new URL("../components/auth-shell.tsx", import.meta.url),
);
const AUTH_FORMS_PATH = fileURLToPath(
  new URL("../components/auth-forms.tsx", import.meta.url),
);
const SHORTCUT_LABEL_PATH = fileURLToPath(
  new URL("../components/ui/label/shortcut-label.tsx", import.meta.url),
);
const MODAL_HOST_PATH = fileURLToPath(
  new URL("../components/ui/modal/modal-host.tsx", import.meta.url),
);
const AUTOCOMPLETE_PATH = fileURLToPath(
  new URL("../components/ui/autocomplete/index.tsx", import.meta.url),
);
const TOOLTIP_PATH = fileURLToPath(
  new URL("../components/ui/tooltip.tsx", import.meta.url),
);
const AUTH_BOUNDARY_PATH = fileURLToPath(
  new URL("../components/auth-boundary.tsx", import.meta.url),
);

/** Remove comentários de linha e de bloco antes de afirmar sobre o código:
 * o texto explicativo pode citar as tags removidas sem que o teste
 * confunda comentário com código. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

describe("dark mode — escopo restrito à área logada", () => {
  it("toda regra escura está sob .app-theme (nenhum seletor [data-theme=\"dark\"] sem escopo)", () => {
    // Comentários explicativos citam o seletor no meio da frase: sem
    // removê-los, o teste confundiria comentário com código.
    const css = stripComments(readFileSync(CSS_PATH, "utf-8"));
    const unscoped = css
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.includes('[data-theme="dark"]'))
      // Permitido: dentro de .app-theme, ou com :has(.app-theme) — a
      // regra do fundo do body só casa quando a área logada existe no
      // documento (o body está fora de .app-theme, mas a regra não).
      .filter(
        (line) =>
          !line.startsWith('[data-theme="dark"] .app-theme') &&
          !line.includes(":has(.app-theme)"),
      );
    expect(unscoped).toEqual([]);
  });

  it("o fundo do body acompanha o dark dentro da área logada (e só nela)", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    // A regra existe e só casa com .app-theme no documento (área logada);
    // rotas públicas não têm .app-theme e o body segue claro.
    expect(css).toContain(
      'html[data-theme="dark"]:has(.app-theme) body { background: #070d09; }',
    );
    // O valor é o mesmo --bg do bloco escuro da #37 (não var(--bg):
    // fora de .app-theme ele resolveria para o claro). Se o token
    // mudar, a regra muda junto.
    const darkBlock = css.slice(css.indexOf('[data-theme="dark"] .app-theme {'));
    const darkBg = darkBlock.match(/--bg:\s*(#[0-9a-fA-F]{6})/)?.[1];
    expect(darkBg?.toLowerCase()).toBe("#070d09");
    // O body continua com o fundo claro do :root por padrão.
    expect(css).toContain("body { margin: 0; background: var(--bg);");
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

  it("nenhum portal da área logada escapa de .app-theme (ModalHost, Autocomplete e Tooltip não usam document.body)", () => {
    // A causa do bug: os três faziam createPortal(..., document.body),
    // fora de .app-theme, então os tokens escuros (que só existem sob
    // [data-theme="dark"] .app-theme) não se aplicavam e tudo abria
    // claro no dark. Os comentários explicativos citam document.body,
    // por isso a checagem é sobre o código sem comentários.
    for (const path of [MODAL_HOST_PATH, AUTOCOMPLETE_PATH, TOOLTIP_PATH]) {
      const source = stripComments(readFileSync(path, "utf-8"));
      expect(source).toContain("createPortal(");
      expect(source).not.toContain("document.body");
    }
  });

  it("cada portal tem uma raiz renderizada dentro da área logada (container vazio do próprio componente)", () => {
    // O portal vai para um container que o próprio componente renderiza
    // em árvore — como o componente vive dentro de .app-theme, o
    // conteúdo do portal herda o tema. O container é vazio e sem estilo.
    expect(readFileSync(MODAL_HOST_PATH, "utf-8")).toContain(
      "<div ref={portalRootRef} />",
    );
    expect(readFileSync(AUTOCOMPLETE_PATH, "utf-8")).toContain(
      "<div ref={portalRootRef} />",
    );
    expect(readFileSync(TOOLTIP_PATH, "utf-8")).toContain(
      "<span ref={portalRootRef} />",
    );
  });

  it("o AuthBoundary vive dentro de .app-theme (o modal de acesso herda o tema)", () => {
    // O AuthBoundary renderiza o AvisoAcessoModal (assinatura cancelada
    // / conta bloqueada), que usa os tokens — como irmão de .app-theme
    // ele ficava fora do escopo e abria claro no dark.
    const boundary = readFileSync(AUTH_BOUNDARY_PATH, "utf-8");
    expect(boundary).toContain("<AvisoAcessoModal");
    const layout = readFileSync(LAYOUT_PATH, "utf-8");
    const scopeStart = layout.indexOf('className="app-theme min-h-screen"');
    const scopeEnd = layout.indexOf("</div>", scopeStart);
    const inside = layout.slice(scopeStart, scopeEnd);
    expect(inside).toContain("<AuthBoundary>");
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

  it("o :root usa color-scheme: light (nunca light dark), para os inputs das rotas públicas não herdarem o esquema do SO", () => {
    const css = readFileSync(CSS_PATH, "utf-8");
    expect(css).not.toContain("color-scheme: light dark;");
    const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
    expect(rootBlock).toContain("color-scheme: light;");
  });

  it("o AuthShell (login/cadastro) mantém o desenho original: backdrop escuro (bg-slate-950), card claro", () => {
    const shell = stripComments(readFileSync(AUTH_SHELL_PATH, "utf-8"));
    // O fundo escuro é o desenho original da tela, não um bug do dark
    // mode: backdrop escuro + card claro, nos dois temas (revertido a
    // pedido do usuário — a correção anterior tinha clareado o fundo).
    expect(shell).toContain("bg-slate-950");
    expect(shell).not.toContain("bg-[var(--bg)]");
    // A coluna da esquerda foi desenhada para o fundo escuro (texto
    // branco e link verde-claro).
    expect(shell).toContain("text-white");
    expect(shell).toContain("text-emerald-300");
    // O card continua claro: fora de .app-theme, --panel é #ffffff nos
    // dois temas.
    expect(shell).toContain("bg-[var(--panel)]");
  });

  it("os inputs dos formulários de auth têm fundo e texto explícitos (não dependem do padrão do navegador)", () => {
    const forms = readFileSync(AUTH_FORMS_PATH, "utf-8");
    expect(forms).toContain("bg-[var(--panel)]");
    expect(forms).toContain("text-[var(--ink)]");
  });

  it("o ShortcutLabel usa a cor fixa do kbd nos dois temas, sem fundo (chip removido a pedido do usuário)", () => {
    const label = readFileSync(SHORTCUT_LABEL_PATH, "utf-8");
    expect(label).toContain("text-[var(--kbd-text)]");
    expect(label).toContain("bg-transparent");
    expect(label).toContain("border-[var(--line)]");
    expect(label).not.toContain("bg-[var(--kbd-bg)]");
    expect(label).not.toContain("border-[var(--kbd-border)]");
    expect(label).not.toContain("text-[var(--ink-soft)]");
    expect(label).not.toContain("text-[var(--muted)]");
  });

  it("o RootLayout suprime o aviso de hidratação no <html> (data-theme é escrito pelo script anti-flash antes da hidratação)", () => {
    const layout = stripComments(readFileSync(ROOT_LAYOUT_PATH, "utf-8"));
    expect(layout).toContain("<html lang=\"pt-BR\" suppressHydrationWarning>");
  });

  it("o RootLayout suprime o aviso de hidratação também no <body> (extensões do navegador injetam atributos nele, ex.: cz-shortcut-listen)", () => {
    const layout = stripComments(readFileSync(ROOT_LAYOUT_PATH, "utf-8"));
    expect(layout).toContain("<body suppressHydrationWarning>");
  });

  it("o RootLayout não renderiza <title> nem metas manuais (o metadata gera; duplicava title/viewport/description)", () => {
    const layout = stripComments(readFileSync(ROOT_LAYOUT_PATH, "utf-8"));
    expect(layout).not.toContain("<title>");
    expect(layout).not.toContain('name="description"');
    expect(layout).not.toContain('name="viewport"');
    expect(layout).not.toContain("charSet");
  });

  it("o layout de /app não renderiza <html> nem <body> (só o RootLayout os tem; o HTML estático saía duplicado e quebrava a hidratação)", () => {
    const layout = stripComments(readFileSync(LAYOUT_PATH, "utf-8"));
    expect(layout).not.toContain("<html");
    expect(layout).not.toContain("<body");
    expect(layout).not.toContain("</html>");
    expect(layout).not.toContain("</body>");
  });
});
