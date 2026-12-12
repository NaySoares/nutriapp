'use client';

import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { useThemeStore } from "../stores/theme-store";

export function ThemeToggle() {
  const theme = useThemeStore((state) => state.theme);
  const initTheme = useThemeStore((state) => state.initTheme);
  const toggleTheme = useThemeStore((state) => state.toggleTheme);

  // Sincroniza o store com o tema aplicado pelo script anti-flash
  // (ou com a preferência salva / do sistema) na montagem.
  useEffect(() => {
    initTheme();
  }, [initTheme]);

  const isDark = theme === "dark";

  return (
    <button
      type="button"
      aria-label={isDark ? "Alternar para modo claro" : "Alternar para modo escuro"}
      title={isDark ? "Modo claro" : "Modo escuro"}
      onClick={toggleTheme}
      className="shrink-0 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2.5 text-[var(--muted)]"
    >
      {isDark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}
