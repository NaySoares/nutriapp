import {
  DEFAULT_SETTINGS,
  settingsResponseSchema,
  type Settings,
} from "@salgaapp/shared";
import { create } from "zustand";
import { apiRequest } from "../lib/api";
import { usePersonaStore } from "./persona-store";

type SettingsStore = {
  settings: Settings | null;
  /** Dono dos dados das configurações em cache ("self" ou o id do alvo em persona). */
  settingsOwner: string | null;

  /** Carrega GET /me/settings uma vez e reutiliza o resultado. */
  loadSettings: () => Promise<Settings>;
  setSettings: (settings: Settings) => void;
};

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: null,
  settingsOwner: null,

  loadSettings: async () => {
    // O cache vale por dono dos dados: em modo persona as configurações
    // são as do nutricionista-alvo, não as do admin — trocar de persona
    // (ou sair dela) invalida o cache e recarrega.
    const dono = usePersonaStore.getState().persona?.nutricionistaId ?? "self";
    const cached = get().settings;
    if (cached && get().settingsOwner === dono) return cached;
    try {
      const response = await apiRequest<{ configuracoes: Settings }>(
        "/me/settings",
        { schema: settingsResponseSchema },
      );
      set({ settings: response.configuracoes, settingsOwner: dono });
      return response.configuracoes;
    } catch {
      // Sem as configurações, a agenda continua com os padrões.
      return DEFAULT_SETTINGS;
    }
  },

  setSettings: (settings) =>
    // Quem salva define o dono do cache: as configurações salvas em
    // persona são as do alvo, não as do admin.
    set({
      settings,
      settingsOwner:
        usePersonaStore.getState().persona?.nutricionistaId ?? "self",
    }),
}));
