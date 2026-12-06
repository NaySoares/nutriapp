import { describe, it, expect, beforeEach } from "vitest";
import { useHeaderStore } from "./header-store";

describe("useHeaderStore", () => {
  beforeEach(() => {
    useHeaderStore.getState().reset();
  });

  it('começa com o título padrão "Dashboard"', () => {
    expect(useHeaderStore.getState().config).toEqual({ title: "Dashboard" });
  });

  it("setConfig substitui a configuração inteira", () => {
    useHeaderStore
      .getState()
      .setConfig({ title: "Pacientes", subtitle: "Lista de pacientes" });
    expect(useHeaderStore.getState().config).toEqual({
      title: "Pacientes",
      subtitle: "Lista de pacientes",
    });
  });

  it("setConfig aceita ações no cabeçalho", () => {
    useHeaderStore
      .getState()
      .setConfig({ title: "Plano", actions: "botão" });
    expect(useHeaderStore.getState().config.actions).toBe("botão");
  });

  it("reset volta para a configuração padrão", () => {
    useHeaderStore.getState().setConfig({ title: "Pacientes" });
    useHeaderStore.getState().reset();
    expect(useHeaderStore.getState().config).toEqual({ title: "Dashboard" });
  });
});
