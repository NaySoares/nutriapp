import { DEFAULT_SETTINGS, settingsResponseSchema, type Settings } from "@salgaapp/shared";
import { create } from "zustand";
import { apiRequest } from "../lib/api";

type SettingsStore = {
  settings: Settings | null;

  /** Carrega GET /me/settings uma vez e reutiliza o resultado. */
  loadSettings: () => Promise<Settings>;
  setSettings: (settings: Settings) => void;
};

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: null,

  loadSettings: async () => {
    const cached = get().settings;
    if (cached) return cached;
    try {
      const response = await apiRequest<{ configuracoes: Settings }>(
        "/me/settings",
        { schema: settingsResponseSchema },
      );
      set({ settings: response.configuracoes });
      return response.configuracoes;
    } catch {
      // Sem as configurações, a agenda continua com os padrões.
      return DEFAULT_SETTINGS;
    }
  },

  setSettings: (settings) => set({ settings }),
}));
