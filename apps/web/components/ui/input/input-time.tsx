type InputTimeProps = {
  value?: string;
  onChange?: (value: string) => void;
  label?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange">;

export function InputTime({
  value = "",
  onChange,
  required = false,
  label,
  disabled = false,
  className = "",
  ...rest
}: InputTimeProps) {
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    onChange?.(event.target.value);
  };

  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
        {label}
        {required && <span className="text-[var(--red-text)]"> *</span>}
      </span>

      <input
        type="time"
        value={value}
        onChange={handleChange}
        disabled={disabled}
        required={required}
        className={`w-full border border-[var(--line)] rounded-lg px-3 py-2.5 text-xs outline-none focus:border-[var(--line-strong)] ${
          disabled ? "bg-[var(--panel-soft)] text-[var(--ink-soft)]" : ""
        } ${className}`}
        {...rest}
      />
    </label>
  );
}

InputTime.displayName = "InputTime";