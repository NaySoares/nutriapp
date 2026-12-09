export const ShortcutLabel = ({ label }: { label: string }) => {
  return (
    <kbd className="hidden rounded border text-nowrap border-[var(--line)] bg-transparent px-1.5 py-0.5 text-[9px] text-[var(--ink-soft)] md:inline">
      {label}
    </kbd>
  )
}