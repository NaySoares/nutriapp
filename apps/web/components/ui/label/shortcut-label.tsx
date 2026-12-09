export const ShortcutLabel = ({ label }: { label: string }) => {
  // Cor do texto fixa nos dois temas (--kbd-text, a cor do dark), a pedido
  // do usuário. Sem fundo no kbd: o chip escuro adicionado antes foi
  // removido a pedido do usuário — o estilo é o original (borda da linha,
  // fundo transparente). Consequência: o contraste direto sobre o botão
  // verde fica abaixo de 4.5:1 nos dois modos (claro 2.67 / 3.84,
  // escuro 2.02 / 1.71 — ver docs/decisoes.md); não reintroduzir fundo
  // nem mudar a cor para "corrigir" o contraste.
  return (
    <kbd className="hidden rounded border text-nowrap border-[var(--line)] bg-transparent px-1.5 py-0.5 text-[9px] text-[var(--kbd-text)] md:inline">
      {label}
    </kbd>
  )
}
