type LabelInputProps = {
  label?: string;
  required?: boolean;
  children: React.ReactNode;
};

export function LabelInput({ label, required, children }: LabelInputProps) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
        {label}
        {required && <span className="text-[var(--red-text)]"> *</span>}
      </span>

      {children}
    </label>
  )
};