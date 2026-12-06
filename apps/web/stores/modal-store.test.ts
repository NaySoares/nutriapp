import { describe, it, expect, beforeEach } from "vitest";
import { useModalStore } from "./modal-store";

describe("useModalStore", () => {
  beforeEach(() => {
    useModalStore.getState().closeAllModals();
  });

  it("começa com a pilha vazia", () => {
    expect(useModalStore.getState().modalStack).toEqual([]);
  });

  it("openModal empilha um modal com tipo e opções padrão", () => {
    useModalStore.getState().openModal("conteúdo");
    const [modal] = useModalStore.getState().modalStack;
    expect(modal).toMatchObject({
      content: "conteúdo",
      type: "default",
      options: {},
    });
    expect(typeof modal?.id).toBe("string");
    expect(modal?.id.length).toBeGreaterThan(0);
  });

  it("openModal respeita tipo e opções informados", () => {
    useModalStore
      .getState()
      .openModal("lateral", "side", { title: "Detalhes", width: "400px" });
    const [modal] = useModalStore.getState().modalStack;
    expect(modal).toMatchObject({
      type: "side",
      options: { title: "Detalhes", width: "400px" },
    });
  });

  it("openModal gera ids únicos", () => {
    useModalStore.getState().openModal("um");
    useModalStore.getState().openModal("dois");
    const [first, second] = useModalStore.getState().modalStack;
    expect(first?.id).not.toBe(second?.id);
  });

  it("closeModal remove o último modal (LIFO)", () => {
    useModalStore.getState().openModal("um");
    useModalStore.getState().openModal("dois");
    useModalStore.getState().closeModal();
    expect(useModalStore.getState().modalStack).toHaveLength(1);
    expect(useModalStore.getState().modalStack[0]?.content).toBe("um");
  });

  it("closeModal em pilha vazia não quebra", () => {
    useModalStore.getState().closeModal();
    expect(useModalStore.getState().modalStack).toEqual([]);
  });

  it("closeAllModals esvazia a pilha", () => {
    useModalStore.getState().openModal("um");
    useModalStore.getState().openModal("dois");
    useModalStore.getState().closeAllModals();
    expect(useModalStore.getState().modalStack).toEqual([]);
  });
});
