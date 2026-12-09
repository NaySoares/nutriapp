// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { FormMessage } from "./auth-shell";

describe("FormMessage", () => {
  it("não renderiza nada sem mensagem", () => {
    const { container } = render(<FormMessage />);
    expect(container).toBeEmptyDOMElement();
  });

  it("não renderiza nada com mensagem vazia", () => {
    const { container } = render(<FormMessage message="" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renderiza mensagem informativa com role status", () => {
    render(<FormMessage message="Dados salvos." />);
    const message = screen.getByRole("status");
    expect(message).toHaveTextContent("Dados salvos.");
    expect(message).toHaveClass("bg-[var(--green-soft)]", "text-[var(--green-text)]");
  });

  it("renderiza mensagem de erro com role alert", () => {
    render(<FormMessage message="Não foi possível salvar." error />);
    const message = screen.getByRole("alert");
    expect(message).toHaveTextContent("Não foi possível salvar.");
    expect(message).toHaveClass("bg-[var(--red-soft)]", "text-[var(--red-text)]");
  });
});
