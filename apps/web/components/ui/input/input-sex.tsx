import { Sex, SEX_LABELS } from "@salgaapp/shared";

type InputSexProps = Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  "value" | "onChange"
> & {
  value?: Sex;
  onChange?: (value: Sex) => void;
  label?: string;
};

export function InputSex({
  value,
  onChange,
  required = false,
  label = "Sexo",
  disabled = false,
  className = "",
  ...rest
}: InputSexProps) {
  const handleChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const newValue = event.target.value as "M" | "F";
    onChange?.(newValue);
  };

  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
        {label}
        {required && <span className="text-[var(--red-text)]"> *</span>}
      </span>
      <select
        value={value}
        onChange={handleChange}
        disabled={disabled}
        required={required}
        className={`w-full border border-[var(--line)] rounded-lg px-3 py-2.5 text-xs outline-none focus:border-[var(--line-strong)] ${disabled ? "bg-[var(--panel-soft)] text-[var(--ink-soft)]" : "bg-[var(--panel)] text-[var(--ink)]"} ${className}`}
        style={{ minHeight: "42px" }}
        {...rest}
      >
        <option value="M">{SEX_LABELS.M}</option>
        <option value="F">{SEX_LABELS.F}</option>
      </select>
    </label>
  );
}

InputSex.displayName = "InputSex";