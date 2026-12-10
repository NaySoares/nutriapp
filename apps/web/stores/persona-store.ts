import { create } from "zustand";
import { personaAlvoSchema, type PersonaAlvo } from "@salgaapp/shared";

export const PERSONA_STORAGE_KEY = "salgaapp-persona";

/** Alvo salvo em localStorage (ou null quando não há persona ativa). */
export function loadSavedPersona(): PersonaAlvo | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(PERSONA_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = personaAlvoSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

type PersonaStore = {
  /** Nutricionista-alvo do modo persona, ou null fora dele. */
  persona: PersonaAlvo | null;

  /** Lê a persona salva (ou nada) — chamada uma vez pelo banner do
      layout, no mesmo padrão do `initTheme` (evita divergência entre
      o HTML pré-renderizado e o primeiro render do cliente). */
  initPersona: () => void;
  iniciar: (alvo: PersonaAlvo) => void;
  encerrar: () => void;
};

export const usePersonaStore = create<PersonaStore>((set) => ({
  persona: null,

  initPersona: () => {
    const saved = loadSavedPersona();
    if (saved) set({ persona: saved });
  },

  iniciar: (alvo) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(PERSONA_STORAGE_KEY, JSON.stringify(alvo));
    }
    set({ persona: alvo });
  },

  encerrar: () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(PERSONA_STORAGE_KEY);
    }
    set({ persona: null });
  },
}));
