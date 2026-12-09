export function Field({ label, type = "text", name, required = true }: { label: string; type?: string; name: string; required?: boolean }) {
  return (
    <label className="block text-sm font-medium text-[var(--ink-soft)]">
      {label}
      <input name={name} type={type} required={required} className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-[var(--ink)] outline-none transition focus:border-[var(--line-strong)] focus:ring-4 focus:ring-emerald-100" />
    </label>
  );
}