export const ShortcutLabel = ({ label }: { label: string }) => {
  // Cor do texto fixa nos dois temas (--kbd-text, a cor do dark), a pedido
  // do usuário. O chip escuro translúcido (--kbd-bg) garante a leitura
  // sobre o botão verde no claro e no escuro (normal e hover), com
  // contraste ≥ 4.5:1 nos quatro casos (ver docs/decisoes.md).
  return (
    <kbd className="hidden rounded border text-nowrap border-[var(--kbd-border)] bg-[var(--kbd-bg)] px-1.5 py-0.5 text-[9px] text-[var(--kbd-text)] md:inline">
      {label}
    </kbd>
  )
}