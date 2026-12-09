import { Phone } from "lucide-react";

type InputPhoneProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type"
> & {
  value?: string;
  onChange?: (value: string) => void;
  label?: string;
};

function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);

  if (digits.length <= 2) {
    return digits.length ? `(${digits}` : "";
  }

  const subscriberPrefixLength = digits.length === 11 ? 5 : 4;
  const subscriberPrefixEnd = 2 + subscriberPrefixLength;

  if (digits.length <= subscriberPrefixEnd) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  }

  return `(${digits.slice(0, 2)}) ${digits.slice(2, subscriberPrefixEnd)}-${digits.slice(subscriberPrefixEnd)}`;
}

export function InputPhone({
  value = "",
  onChange,
  label = "Telefone",
  required = false,
  disabled = false,
  className = "",
  ...rest
}: InputPhoneProps) {
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const digits = event.target.value.replace(/\D/g, "").slice(0, 11);
    onChange?.(digits);
  };

  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
        {label}
        {required && <span className="text-[var(--red-text)]"> *</span>}
      </span>

      <span className={`flex items-center gap-2 rounded-lg border border-[var(--line)] px-3 ${
            disabled ? "bg-[var(--panel-soft)] text-[var(--muted)]" : ""}`}>
        <Phone size={14} className="text-[var(--muted)]" />
        <input
          {...rest}
          type="tel"
          inputMode="numeric"
          value={formatPhone(value)}
          onChange={handleChange}
          disabled={disabled}
          required={required}
          maxLength={15}
          placeholder="(00) 00000-0000"
          className={`w-full py-2.5 text-xs outline-none focus:border-[var(--line-strong)] ${
            disabled ? "bg-[var(--panel-soft)] text-[var(--muted)]" : ""
          } ${className}`}
        />
      </span>
    </label>
  );
}

InputPhone.displayName = "InputPhone";