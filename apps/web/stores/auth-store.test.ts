import { describe, it, expect, beforeEach } from "vitest";
import type { User } from "@salgaapp/shared";
import { useAuthStore } from "./auth-store";

const user: User = {
  id: "nutri-1",
  nome: "Ana Souza",
  prefixoNome: null,
  email: "ana@example.com",
  role: "NUTRICIONISTA",
  crn: "CRN-123",
  avatarUrl: null,
  logoPath: null,
};

describe("useAuthStore", () => {
  beforeEach(() => {
    useAuthStore.getState().clearUser();
  });

  it("começa sem usuário e não autenticado", () => {
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });

  it("setUser guarda o usuário e marca como autenticado", () => {
    useAuthStore.getState().setUser(user);
    const state = useAuthStore.getState();
    expect(state.user).toEqual(user);
    expect(state.isAuthenticated).toBe(true);
  });

  it("updateUser mescla os dados no usuário atual", () => {
    useAuthStore.getState().setUser(user);
    useAuthStore.getState().updateUser({ nome: "Ana Silva", crn: null });
    expect(useAuthStore.getState().user).toEqual({
      ...user,
      nome: "Ana Silva",
      crn: null,
    });
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it("updateUser não cria usuário quando não há ninguém autenticado", () => {
    useAuthStore.getState().updateUser({ nome: "Ana Silva" });
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("clearUser limpa o usuário e marca como não autenticado", () => {
    useAuthStore.getState().setUser(user);
    useAuthStore.getState().clearUser();
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });
});
