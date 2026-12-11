---
name: salgaapp-design
description: >-
  Guia de estilo do SalgaApp: como montar layouts seguindo o padrão visual
  real do site (tokens, escala tipográfica, espaçamento, seções, cartões,
  listas, tabelas, formulários, botões, abas e estados vazios) e como aplicar
  o dark mode. Use ao criar ou alterar qualquer tela da área logada. Derivada
  da skill revenue-centric-design (heliocosta-dev/revenue-centric-design),
  cujos princípios de hierarquia, escaneabilidade e ação norteiam o layout.
---

# SalgaApp — Design do site

Guia de como montar telas seguindo o padrão visual **real** do site, levantado
de `apps/web/app/globals.css` e das telas principais (dashboard, admin, ficha
do paciente, financeiro, configurações). Os valores aqui são os valores do
código — não invente um tamanho, um raio ou um espaçamento novo quando já
existe um padrão. Se o valor que você precisa não está nesta skill, use o mais
próximo dela e registre a decisão em `docs/decisoes.md`.

> O `AGENTS.md` do repositório está desatualizado e NÃO é especificação.
> A fonte de verdade do padrão visual é `globals.css` + esta skill.

## Limite de uso (herdado da skill de origem)

> 🚫 Não aplique esta skill a produtos de apostas, cassino ou jogos de azar
> com dinheiro real. A autora da skill de origem (revenue-centric-design)
> concedeu o reuso com a condição expressa de nunca usá-la para esse fim.
> O SalgaApp é um sistema para nutricionistas e não se enquadra nisso.

## Princípios (da revenue-centric-design, aplicados a layout)

Os princípios abaixo vêm da skill
[revenue-centric-design](https://github.com/heliocosta-dev/revenue-centric-design)
(Richard, @richardrx). A skill de origem é um playbook de produto e conversão,
não um guia de tipografia — ela define **hierarquia, escaneabilidade e ação**;
os tamanhos e espaçamentos concretos estão nas seções seguintes, levantados do
código do site.

1. **Remover informação abre espaço para direção** —
   [fonte](https://x.com/richardrx/status/2075623473565647202).
   Bom design é, na maior parte, *remover*: mostrar menos e dar clareza ao que
   fica. Cada elemento na tela precisa merecer o lugar; se não orienta uma
   ação, é ruído e aumenta a curva de aprendizado.
2. **Informar num relance, padrão em F** —
   [fonte](https://x.com/richardrx/status/2000930776636940333).
   O KPI principal fica no topo-esquerda. Tudo que não é útil é ruído.
   "Informação sem contexto é spam." Projete para o estado vazio (estados
   vazios bons guiam o usuário a preenchê-los). Um painel acionável vence um
   painel "completo".
3. **Dashboard não é um monte de medidores** —
   [fonte](https://x.com/richardrx/status/1985328780838097317).
   Cada indicador extra atrasa o escaneamento do que é acionável. Escolha a
   lista curta de KPIs do negócio e deixe o resto fora do painel.
4. **Nunca entregue um painel em branco** —
   [fonte](https://x.com/richardrx/status/2054283657934758021).
   Estado vazio com dica de próxima ação, apontando direto para o valor, e uma
   única ação clara — não oito, não um tour de 12 passos.
5. **Hierarquia de atenção dirige o comportamento** —
   [fonte](https://x.com/richardrx/status/2039399756452057159).
   O olho segue o peso visual, não a ordem de leitura. O recurso que retém
   precisa ser o mais saliente — não apenas o mais bem organizado.
6. **Uma ação primária por painel.** Cada painel ou notificação tem uma ação
   principal em destaque e as demais como secundárias e discretas. No painel
   de notificações, a primeira ação da lista é a primária — a API as ordena
   por importância; as demais são secundárias.

## Tokens de cor (globals.css)

Use **sempre** os tokens `var(--...)`. Nunca use cores literais em
componentes (hex, rgb, ou classes Tailwind de cor como `bg-white`,
`text-gray-500`). Os tokens já resolvem para o tema certo.

### Tema claro (`:root`)

| Token | Valor | Uso |
| --- | --- | --- |
| `--bg` | `#f6f8f5` | fundo da página |
| `--panel` | `#ffffff` | fundo de cartões e painéis |
| `--panel-soft` | `#f6f9f6` | fundo suave (linhas alternadas, chips neutros, estado vazio) |
| `--ink` | `#20352c` | texto principal |
| `--ink-soft` | `#53665a` | texto secundário |
| `--muted` | `#7d8b83` | texto terciário, rótulos, metas |
| `--line` | `#e8eee9` | bordas e divisores |
| `--line-strong` | `#8ab69a` | borda de foco e aba ativa |
| `--green` | `#287653` | ação primária, marca |
| `--green-dark` | `#1c5c3d` | hover da ação primária |
| `--green-soft` | `#e9f5ed` | fundo suave verde |
| `--green-text` | `#287653` | texto verde (links, aba ativa) |
| `--on-green` | `#ffffff` | texto sobre verde |
| `--red` / `--red-soft` / `--red-text` | `#b65c50` / `#fdecec` / `#b65c50` | erro, perigo |
| `--amber` / `--amber-soft` / `--amber-text` | `#a8752c` / `#fff5e6` / `#a8752c` | aviso |
| `--blue` / `--blue-soft` / `--blue-text` | `#5576a3` / `#edf2fa` / `#5576a3` | informação |
| `--purple-soft` / `--purple-text` | `#f2edf9` / `#8664a7` | variação |
| `--pink-soft` / `--pink-text` | `#f4eaf2` / `#925a80` | variação |
| `--kbd-text` | `#acb7b1` | texto de atalho de teclado — fixo nos dois temas (ver Dark mode) |

### Tema escuro (Hallmark, `[data-theme="dark"] .app-theme`)

| Token | Valor |
| --- | --- |
| `--bg` | `#070d09` |
| `--panel` | `#0d1310` |
| `--panel-soft` | `#141a16` |
| `--ink` | `#e6ede9` |
| `--ink-soft` | `#acb7b1` |
| `--muted` | `#828c86` |
| `--line` | `#2f3833` |
| `--line-strong` | `#3c5347` |
| `--green` | `#57866d` |
| `--green-dark` | `#66927a` |
| `--green-soft` | `#081a11` |
| `--green-text` | `#8dbaa1` |
| `--on-green` | `#070d09` |
| `--red` / `--red-soft` / `--red-text` | `#bf7a70` / `#23100d` / `#cd9e96` |
| `--amber` / `--amber-soft` / `--amber-text` | `#b48e5f` / `#1f1405` / `#c2a683` |
| `--blue` / `--blue-soft` / `--blue-text` | `#768ba8` / `#0c1624` / `#93add0` |
| `--purple-soft` / `--purple-text` | `#1b1523` / `#b0a3cb` |
| `--pink-soft` / `--pink-text` | `#1c111e` / `#bc9fc2` |
| `--kbd-text` | `#acb7b1` (mesmo valor do claro) |

Os tokens escuros foram re-derivados dos claros pela receita Hallmark (PR #37):
o matiz âncora (verde `#287653`, h≈160°) nunca muda; paper com L 12–18%;
elevação clareia +3% L por nível; ink com L 92–96%; acentos com chroma
-0.02..-0.04 e L +5–10%; cada par de contraste verificado numericamente
(todos acima de 4.5:1). Um token novo precisa seguir a mesma receita e ser
verificado — nunca escolhido a olho.

## Estrutura de página

- Conteúdo (`.content`): `max-width: 1500px`, `padding: 30px 34px 42px`,
  centralizado.
- Cabeçalho da página (`mb-6 flex flex-wrap items-start justify-between gap-4`):
  - kicker: `text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]`
    (ex.: `ADMINISTRAÇÃO`).
  - título: `text-[26px] font-bold tracking-[-1px] text-[var(--ink)]`.
  - subtítulo: `mt-1 max-w-[620px] text-[12px] leading-5 text-[var(--muted)]`.
- **Espaçamento entre blocos: `mb-5`.** Toda seção, grade de métricas e barra
  de abas usa `mb-5`. Nunca empilhe blocos sem ele — foi assim que a tela de
  administração ficou com os cartões grudados.

## Seções

```tsx
<section className="panel mb-5 p-4 sm:p-5">
  <h2 className="section-title">Título da seção</h2>
  <p className="section-subtitle">Uma frase explicando a seção.</p>
  {/* conteúdo com mt-3 ou mt-4 (ver abaixo) */}
</section>
```

- `.panel`: `background: var(--panel); border: 1px solid var(--line); border-radius: 15px;`
- `.section-title`: `font-size: 15px; font-weight: 700; letter-spacing: -.2px;`
- `.section-subtitle`: `color: #87948b` (claro) / `var(--muted)` (escuro);
  `font-size: 11px; margin-top: 5px;`
- Conteúdo abaixo do subtítulo: `mt-3` para listas, `mt-4` para formulários.
- Uma seção nova numa tela com abas vira **uma aba nova** — nunca uma seção
  empilhada no fim da página.

## Cartões de métrica

Grade: `mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4`.
Cada cartão: `panel flex items-center gap-3 p-4`.

- Ícone: caixa `grid h-10 w-10 place-items-center rounded-xl` com fundo suave
  e texto coloridos (`bg-[var(--blue-soft)] text-[var(--blue-text)]`, verde,
  vermelho ou âmbar conforme o sentido); ícone `lucide-react` tamanho 18.
- Rótulo: `text-[11px] text-[var(--muted)]`.
- Número: `mt-1 text-[24px] font-bold tracking-[-.8px]`.
- Nota lateral: `ml-auto text-[10px] text-[var(--muted)]` (ou um botão de
  ação `text-[11px] font-semibold text-[var(--green-text)]`).
- A classe `.kpi-value` (27px) é do dashboard — não misture: use o número de
  24px quando estiver copiando o cartão do admin.

## Listas

```tsx
<ul className="mt-3 divide-y divide-[var(--line)]">
  <li className="flex flex-wrap items-center gap-2 py-2 text-[12px]">
    <span className="font-semibold text-[var(--ink)]">Nome</span>
    <span className="text-[var(--muted)]">detalhe</span>
    <span className="ml-auto text-[11px] text-[var(--muted)]">meta</span>
  </li>
</ul>
```

- Linhas separadas por divisor (`divide-y`), `py-2`, corpo em 12px.
- Nome em semibold, detalhes em `--muted`, meta em 11px (geralmente
  `ml-auto`).
- Cartões empilhados (ex.: avisos enviados): `mt-2 space-y-3`, cada item
  `rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3`,
  título `text-[12px] font-semibold`, mensagem `text-[12px] leading-5`,
  meta `text-[11px] text-[var(--muted)]`.

## Tabelas

- Cabeçalho (`thead > tr`): `bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]`,
  células `px-5 py-3` (primeira coluna) e `px-4 py-3` (demais).
- Corpo (`tbody`): `divide-y divide-[var(--line)]`; células `px-5 py-3.5` /
  `px-4 py-3.5`.
- Nome: `block text-[12px] font-semibold text-[var(--ink)]`; e-mail abaixo:
  `mt-0.5 block text-[10px] text-[var(--muted)]`.
- Demais textos de célula: `text-[11px]` (`text-[var(--muted)]` ou
  `text-[var(--ink-soft)]`).
- Selo (`.pill`): `display: inline-flex; align-items: center; gap: 5px; border-radius: 999px; padding: 5px 8px; font-size: 10px; font-weight: 650; white-space: nowrap;`
  com fundo suave + texto colorido do token (verde/vermelho/azul/neutro).
- Tabela dentro de seção: `panel overflow-hidden`, cabeçalho da seção com
  `border-b border-[var(--line)] p-4 sm:p-5`, tabela em `overflow-x-auto`.

## Formulários

- Rótulo: `mb-1 block text-[11px] font-semibold text-[var(--ink)]`.
- Campo (input, textarea, select):
  `w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]`
  (desabilitado: `disabled:opacity-50`).
- Filtros compactos (busca/select na barra de filtros): mesmo tratamento, com
  `text-[11px] text-[var(--ink-soft)]`.
- Campos agrupados: `space-y-3`.
- Divisor interno de seção: `mt-4 border-t border-[var(--line)] pt-4`.
- **`.form-control` NÃO existe fora da ficha.** A classe vive num `<style jsx>`
  da ficha do paciente (`apps/web/app/app/paciente/page.tsx`) e só estiliza
  os campos de lá. Usá-la noutra tela deixa o campo sem estilo nenhum (o
  navegador desenha o input padrão). Em qualquer tela nova, use o tratamento
  Tailwind acima, com os mesmos valores do `.form-control` (borda
  `var(--line)`, raio 8px, fundo `var(--panel)`, 12px, foco
  `var(--line-strong)`).

## Botões

- Primário (`.btn-primary`): 12px, peso 650, fundo `var(--green)`, texto
  `var(--on-green)`, raio 9px, padding 10px 14px, hover `var(--green-dark)`.
  **Nunca redeclare um botão verde inline** — use a classe.
- Secundário (`.btn-secondary`): 11px, peso 600, borda `var(--line)`, fundo
  `var(--panel)`, texto `var(--ink-soft)`, raio 9px, padding 9px 12px, hover
  `#f7faf7` (claro) / `var(--panel-soft)` (escuro).
- Botões compactos dentro do painel de notificações:
  - primário: `rounded-lg bg-[var(--green)] px-2.5 py-1 text-[11px] font-semibold text-[var(--on-green)]`
  - secundário: `rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)]`
  - ambos com `disabled:opacity-50`.
- Link de ação (ex.: "Ver inadimplentes", "Limpar filtros"):
  `text-[11px] font-semibold text-[var(--green-text)]`
  (hover `text-[var(--green-dark)]`).

## Abas

Mesmo padrão da ficha do paciente (`apps/web/app/app/paciente/page.tsx`).
Copie a estrutura — não invente outra:

```tsx
type AdminTab = 'Usuários' | 'Notificações' | 'E-mail';
const adminTabs: AdminTab[] = ['Usuários', 'Notificações', 'E-mail'];
const [tab, setTab] = useState<AdminTab>('Usuários');

// Barra de abas (depois do cabeçalho/métricas, antes do conteúdo):
<div className="mb-5 flex gap-1 overflow-x-auto border-b border-[var(--line)]">
  {adminTabs.map((item) => (
    <button
      key={item}
      onClick={() => setTab(item)}
      className={`whitespace-nowrap border-b-2 px-4 py-3 text-[12px] font-semibold transition ${tab === item ? 'border-[var(--line-strong)] text-[var(--green-text)]' : 'border-transparent text-[var(--muted)] hover:text-[var(--ink-soft)]'}`}
    >
      {item === 'Usuários' && <Users size={14} className="mr-1.5 inline" />}
      {item}
    </button>
  ))}
</div>

{tab === 'Usuários' && (/* conteúdo da aba */)}
```

- Ativa: borda inferior `var(--line-strong)` + texto `var(--green-text)`;
  inativa: borda transparente + texto `--muted`, hover `--ink-soft`.
- Ícone opcional: `size={14} className="mr-1.5 inline"`.
- O estado vive no componente da página, então trocar de aba **não** perde
  filtros, paginação nem o que foi digitado nos formulários.
- Uma seção nova numa tela com abas é uma aba nova — nunca uma seção empilhada.

## Estados vazios

```tsx
<div className="flex flex-col items-center px-6 py-14 text-center">
  <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--panel-soft)] text-[var(--green-text)]">
    <Users size={20} />
  </div>
  <h3 className="text-[14px] font-semibold text-[var(--ink)]">Nenhum usuário encontrado</h3>
  <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">Ajuste os filtros para ampliar a busca.</p>
  {/* ação opcional: */}
  <button className="mt-4 text-[12px] font-semibold text-[var(--green-text)]">Limpar filtros</button>
</div>
```

- Caixa de ícone: `h-12 w-12 rounded-2xl bg-[var(--panel-soft)]`, ícone 20.
  (Na tela de acesso restrito a caixa usa `bg-[var(--red-soft)] text-[var(--red-text)]`.)
- Título 14px semibold; texto 12px `leading-5` `--muted`.
- Estado vazio sempre guia a próxima ação (princípio 4): um botão ou link
  para o valor, nunca só "nada aqui".

## Ícones

- Biblioteca: `lucide-react`.
- Ícones de métrica: tamanho 18, dentro da caixa `h-10 w-10`.
- Ícones de aba: tamanho 14, `mr-1.5 inline`.
- Ícones inline em botões/links: 11–14.
- Ícones de estado vazio: tamanho 20, dentro da caixa `h-12 w-12`.
- Ícone do sino: 16, dentro de botão `rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2.5`.

## Escala tipográfica

| Tamanho | Onde usar |
| --- | --- |
| 10px | cabeçalho de tabela, notas laterais de métrica, e-mail sob o nome |
| 11px | rótulos de formulário, metas, filtros, botão secundário, kicker do cabeçalho |
| 12px | corpo, linhas de lista, campos de formulário, abas, botão primário, links de ação |
| 13px | valores densos (ex.: valores do resumo do paciente) — só onde o site já usa |
| 14px | títulos de estado vazio e de acesso restrito |
| 15px | `.section-title` |
| 24px | números dos cartões de métrica |
| 26px | título da página (h1) |
| 27px | `.kpi-value` (só no dashboard) |

**Regra: nunca invente um tamanho novo.** Se o valor não está na tabela, use
o mais próximo. Foi assim que a central de notificações saiu do padrão:
rótulos em 12px onde o site usa 11px, títulos de item em 13px onde as listas
usam 12px.

## Espaçamento

| Valor | Onde usar |
| --- | --- |
| `mb-5` | entre blocos (seções, grade de métricas, barra de abas) |
| `mb-6` | abaixo do cabeçalho da página |
| `gap-3` | dentro de grades e cartões de métrica |
| `p-4` (`sm:p-5`) | dentro de `.panel` |
| `mt-3` | lista abaixo de um subtítulo |
| `mt-4` | formulário ou divisor abaixo de um subtítulo |
| `space-y-3` | campos de formulário e cartões empilhados |
| `py-2` | linhas de lista |
| `px-4 py-3` / `px-5 py-3.5` | células de tabela e linhas de painel |

## Dark mode

- **Escopo: só a área logada.** O tema escuro vive em
  `[data-theme="dark"] .app-theme`. Rotas públicas (landing, login, cadastro)
  não têm `.app-theme` e ficam **sempre claras**, mesmo com
  `data-theme="dark"` no `<html>`.
- **Fundo do body:** `html[data-theme="dark"]:has(.app-theme) body { background: #070d09; }`
  — o mesmo valor do `--bg` escuro. Se o token mudar, atualize os dois juntos
  (o teste `lib/theme-scope.test.ts` afirma que são iguais).
- **Login/cadastro são escuros por desenho original:** o fundo é o
  `bg-slate-950` do AuthShell e permanece escuro; só o card e os inputs ficam
  claros. Não deixe o fundo da tela de login claro.
- **Sem sombras no escuro:** elevação é claridade (painel mais claro que o
  canvas) ou anel hairline interno. `.panel`, `.sidebar`, `.agenda-panel` e
  `.notifications-panel` têm `box-shadow: none` no escuro; o hover do
  `.appointment-card` vira um anel interno.
- **Sem preto nem branco puros** no bloco escuro. O corpo fica 50 unidades
  mais leve (`font-weight: 350`).
- **Sempre tokens, nunca cores literais.** Todo componente novo usa
  `var(--...)`; um literal só aparece em `globals.css`, na definição dos
  tokens.
- **Exceção decidida pelo usuário (não "corrigir"):** o texto de atalho de
  teclado ("ctrl + n") usa `--kbd-text: #acb7b1` nos dois temas, sem
  chip/fundo — escolha expressa dele, mesmo com o contraste abaixo de 4.5:1
  (2.67:1 claro / 2.02:1 escuro).
- **Portais ficam dentro de `.app-theme`:** `ModalHost`, `Autocomplete` e
  `Tooltip` faziam portal para `document.body`, fora do escopo, e abriam
  claros no dark. Cada um agora faz portal para um container vazio
  renderizado por ele mesmo dentro da área logada, e o `AuthBoundary`
  (modal de acesso) vive dentro de `.app-theme` no layout de `/app`. Ao
  criar um componente novo com portal na área logada, faça o mesmo:
  nunca `document.body` — e confira nos dois temas.
- Ao alterar um componente, confira nos dois temas: o painel de notificações,
  por exemplo, tem regra própria (`[data-theme="dark"] .app-theme .notifications-panel { box-shadow: none; }`).

## Checklist antes de entregar UI

1. Comparei cada classe com `globals.css` (`.panel`, `.section-title`,
   `.section-subtitle`, `.btn-primary`, `.btn-secondary`, `.pill`)?
2. Os blocos têm `mb-5` entre si e o cabeçalho `mb-6`?
3. Todos os textos estão na escala (11/12/13/15px; 24px só em métrica)?
4. Todos os textos usam tokens `var(--...)`, sem cor literal?
5. Conferi no tema claro **e** no escuro?
6. Estados vazios guiam a próxima ação (uma ação, não oito)?
7. Cada painel tem uma ação primária em destaque e as demais secundárias?
8. Uma seção nova numa tela com abas virou uma aba nova?

## Proveniência

Derivada da skill
[revenue-centric-design](https://github.com/heliocosta-dev/revenue-centric-design)
(134 princípios de Richard, [@richardrx](https://x.com/richardrx), com
permissão do autor). Os princípios citados acima apontam para os posts
originais; os valores visuais (tokens, tamanhos, espaçamentos) foram
levantados do código do SalgaApp e são próprios do site.
