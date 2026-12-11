// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createElement } from "react";
import { usePersonaStore } from "../stores/persona-store";
import { useModalStore } from "../stores/modal-store";
import { confirmarAcaoEmPersona } from "./persona";

const PERSONA_ALVO = {
  nutricionistaId: "00000000-0000-4000-8000-000000000010",
  nome: "Ana Souza",
  email: "ana@example.com",
};

describe("confirmarAcaoEmPersona", () => {
  beforeEach(() => {
    usePersonaStore.setState({ persona: null });
    useModalStore.getState().closeAllModals();
  });

  it("resolve true sem abrir modal fora do modo persona", async () => {
    const spy = vi.spyOn(useModalStore.getState(), "openModal");
    await expect(
      confirmarAcaoEmPersona(
        "Esta alteração muda os dados desse nutricionista",
      ),
    ).resolves.toBe(true);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("abre o modal de confirmação em modo persona e resolve true ao confirmar", async () => {
    usePersonaStore.setState({ persona: PERSONA_ALVO });
    const promise = confirmarAcaoEmPersona(
      "Esta exclusão altera os dados desse nutricionista",
    );
    const stack = useModalStore.getState().modalStack;
    expect(stack).toHaveLength(1);
    expect(stack[0]!.options.title).toBe("Alterar dados de Ana Souza?");
    // O modal recebe a ação e os dados do alvo.
    const props = (stack[0]!.content as ReturnType<typeof createElement>)
      .props as {
      nome: string;
      email: string;
      acao: string;
      onConfirm: () => void;
      onCancel: () => void;
    };
    expect(props.nome).toBe("Ana Souza");
    expect(props.email).toBe("ana@example.com");
    expect(props.acao).toBe(
      "Esta exclusão altera os dados desse nutricionista",
    );
    props.onConfirm();
    await expect(promise).resolves.toBe(true);
    expect(useModalStore.getState().modalStack).toHaveLength(0);
  });

  it("resolve false ao voltar no modal em modo persona", async () => {
    usePersonaStore.setState({ persona: PERSONA_ALVO });
    const promise = confirmarAcaoEmPersona(
      "Esta alteração muda os dados desse nutricionista",
    );
    const stack = useModalStore.getState().modalStack;
    expect(stack).toHaveLength(1);
    const props = (stack[0]!.content as ReturnType<typeof createElement>)
      .props as {
      onConfirm: () => void;
      onCancel: () => void;
    };
    props.onCancel();
    await expect(promise).resolves.toBe(false);
    expect(useModalStore.getState().modalStack).toHaveLength(0);
  });
});
