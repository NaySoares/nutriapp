// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { Button } from "./button";

describe("Button", () => {
  it("renderiza o conteúdo filho", () => {
    render(<Button>Salvar</Button>);
    expect(screen.getByRole("button", { name: "Salvar" })).toBeInTheDocument();
  });

  it("usa a variante primary por padrão", () => {
    render(<Button>Salvar</Button>);
    expect(screen.getByRole("button")).toHaveClass("btn-primary");
  });

  it("usa a variante secondary quando informada", () => {
    render(<Button variant="secondary">Voltar</Button>);
    const button = screen.getByRole("button");
    expect(button).toHaveClass("btn-secondary");
    expect(button).not.toHaveClass("btn-primary");
  });

  it("anexa className personalizada", () => {
    render(<Button className="extra">Salvar</Button>);
    expect(screen.getByRole("button")).toHaveClass("btn-primary", "extra");
  });

  it("chama onClick ao ser clicado", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Salvar</Button>);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("não chama onClick quando desabilitado", () => {
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} disabled>
        Salvar
      </Button>,
    );
    const button = screen.getByRole("button");
    expect(button).toBeDisabled();
    expect(button).toHaveClass("opacity-50");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("chama onKeyDown ao pressionar uma tecla", () => {
    const onKeyDown = vi.fn();
    render(<Button onKeyDown={onKeyDown}>Enviar</Button>);
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });
});
