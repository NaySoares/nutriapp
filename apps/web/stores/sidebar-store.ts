import { create } from "zustand";

export const SIDEBAR_STORAGE_KEY = "salgaapp-sidebar-recolhida";

function applySidebar(recolhida: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute(
    "data-sidebar",
    recolhida ? "recolhida" : "expandida",
  );
}

/** Estado inicial: o salvo em localStorage (expandida por padrão). */
export function resolveInitialSidebar(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "recolhida";
}

type SidebarStore = {
  /** Sidebar recolhida (só ícones) no desktop; no mobile não se aplica. */
  recolhida: boolean;

  /** Lê a preferência salva e aplica no <html> (data-sidebar). */
  initSidebar: () => void;
  alternarRecolhida: () => void;
};

export const useSidebarStore = create<SidebarStore>((set, get) => ({
  recolhida: false,

  initSidebar: () => {
    const recolhida = resolveInitialSidebar();
    applySidebar(recolhida);
    set({ recolhida });
  },

  alternarRecolhida: () => {
    const recolhida = !get().recolhida;
    applySidebar(recolhida);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        SIDEBAR_STORAGE_KEY,
        recolhida ? "recolhida" : "expandida",
      );
    }
    set({ recolhida });
  },
}));
