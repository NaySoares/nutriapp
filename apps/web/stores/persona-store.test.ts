// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  PERSONA_STORAGE_KEY,
  loadSavedPersona,
  usePersonaStore,
} from "./persona-store";

const ALVO = {
  nutricionistaId: "00000000-0000-4000-8000-000000000010",
  nome: "Ana Souza",
  email: "ana@example.com",
};

describe("persona-store", () => {
  beforeEach(() => {
    window.localStorage.clear();
    usePersonaStore.setState({ persona: null });
  });

  it("começa sem persona", () => {
    expect(usePersonaStore.getState().persona).toBeNull();
  });

  it("iniciar guarda o alvo e persiste em localStorage", () => {
    usePersonaStore.getState().iniciar(ALVO);

    expect(usePersonaStore.getState().persona).toEqual(ALVO);
    expect(
      JSON.parse(
        window.localStorage.getItem(PERSONA_STORAGE_KEY) ?? "null"
      )
    ).toEqual(ALVO);
  });

  it("encerrar limpa o alvo e o storage", () => {
    usePersonaStore.getState().iniciar(ALVO);

    usePersonaStore.getState().encerrar();

    expect(usePersonaStore.getState().persona).toBeNull();
    expect(window.localStorage.getItem(PERSONA_STORAGE_KEY)).toBeNull();
  });

  it("initPersona restaura o alvo salvo", () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, JSON.stringify(ALVO));

    usePersonaStore.getState().initPersona();

    expect(usePersonaStore.getState().persona).toEqual(ALVO);
  });

  it("initPersona ignora valor salvo inválido", () => {
    window.localStorage.setItem(
      PERSONA_STORAGE_KEY,
      JSON.stringify({ nome: "Sem id" })
    );

    usePersonaStore.getState().initPersona();

    expect(usePersonaStore.getState().persona).toBeNull();
    expect(loadSavedPersona()).toBeNull();
  });

  it("loadSavedPersona devolve null sem nada salvo", () => {
    expect(loadSavedPersona()).toBeNull();
  });
});
