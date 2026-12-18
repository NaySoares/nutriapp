import { AcessoUsuario, User } from "@salgaapp/shared";
import { create } from "zustand";

type AuthStore = {
  user: User | null;
  isAuthenticated: boolean;
  /** Acesso pela assinatura (GET /me), para o aviso em tela. */
  acesso: AcessoUsuario | null;

  setUser: (user: User) => void;
  setAcesso: (acesso: AcessoUsuario | null) => void;
  updateUser: (data: Partial<User>) => void;
  clearUser: () => void;
};

export const useAuthStore = create<AuthStore>((set) => ({
  user: null,
  isAuthenticated: false,
  acesso: null,

  setUser: (user) =>
    set({
      user,
      isAuthenticated: true,
    }),

  setAcesso: (acesso) => set({ acesso }),

  updateUser: (data) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...data } : null,
    })),

  clearUser: () =>
    set({
      user: null,
      isAuthenticated: false,
      acesso: null,
    }),
}));