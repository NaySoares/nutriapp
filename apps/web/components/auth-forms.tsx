'use client'

import { useState } from "react";

export function Field({ label, type = "text", name, required = true, toggleSenha = false }: {
  label: string;
  type?: string;
  name: string;
  required?: boolean;
  /** Mostra o botão "Mostrar/Esconder" para campos de senha (escondida por padrão). */
  toggleSenha?: boolean;
}) {
  const [visivel, setVisivel] = useState(false);
  const temToggle = toggleSenha && type === "password";
  const inputType = temToggle && visivel ? "text" : type;

  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium text-[var(--ink-soft)]">
        {label}
      </label>
      <div className="relative mt-2">
        <input
          id={name}
          name={name}
          type={inputType}
          required={required}
          className={`w-full rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-[var(--ink)] outline-none transition focus:border-[var(--line-strong)] focus:ring-4 focus:ring-emerald-100 ${temToggle ? "pr-24" : ""}`}
        />
        {temToggle && (
          <button
            type="button"
            onClick={() => setVisivel((atual) => !atual)}
            aria-label={visivel ? "Esconder senha" : "Mostrar senha"}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--green-text)] hover:underline"
          >
            {visivel ? "Esconder" : "Mostrar"}
          </button>
        )}
      </div>
    </div>
  );
}
