// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { PersonaBanner } from "./persona-banner";
import {
  PERSONA_STORAGE_KEY,
  usePersonaStore,
} from "../../stores/persona-store";
import { encerrarPersona } from "../../lib/persona";

vi.mock("../../lib/persona", () => ({
  encerrarPersona: vi.fn(),
}));

const mockedEncerrarPersona = vi.mocked(encerrarPersona);

const ALVO = {
  nutricionistaId: "00000000-0000-4000-8000-000000000010",
  nome: "Ana Souza",
  email: "ana@example.com",
};

describe("PersonaBanner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    usePersonaStore.setState({ persona: null });
  });

  it("não renderiza nada sem persona ativa", () => {
    render(<PersonaBanner />);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("mostra quem é o alvo e o botão de sair quando a persona está ativa", () => {
    usePersonaStore.setState({ persona: ALVO });
    render(<PersonaBanner />);

    expect(screen.getByRole("status")).toHaveTextContent("Modo persona");
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByText(/ana@example.com/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sair do modo persona" })
    ).toBeInTheDocument();
  });

  it("usa a classe persona-banner, que desloca o banner para fora da sidebar", () => {
    // Regressão do item 1 da rodada 2: sem a classe, o banner começava
    // em x=0 e deslizava para trás da sidebar fixa (ver globals.css).
    usePersonaStore.setState({ persona: ALVO });
    render(<PersonaBanner />);

    expect(screen.getByRole("status")).toHaveClass("persona-banner");
  });

  it("sair chama o encerramento da persona", () => {
    usePersonaStore.setState({ persona: ALVO });
    render(<PersonaBanner />);

    fireEvent.click(
      screen.getByRole("button", { name: "Sair do modo persona" })
    );

    expect(mockedEncerrarPersona).toHaveBeenCalledTimes(1);
  });

  it("restaura a persona salva ao montar", async () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, JSON.stringify(ALVO));
    render(<PersonaBanner />);

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Ana Souza")
    );
  });
});
