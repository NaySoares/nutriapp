// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { NotificationsBell } from "./notifications-panel";

function renderBell() {
  return render(<NotificationsBell />);
}

describe("NotificationsBell", () => {
  it("exibe o sino com o contador de não lidas e o card fechado", () => {
    renderBell();

    const button = screen.getByRole("button", { name: "Notificações" });
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByLabelText("3 notificações não lidas"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" }),
    ).not.toBeInTheDocument();
  });

  it("ao clicar no sino abre o card com as notificações de exemplo", () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));

    expect(
      screen.getByRole("button", { name: "Notificações" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByText("Rafael Almeida faltou à consulta"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Retorno de Fernanda Lima vencendo"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Consulta amanhã com Júlia Santos"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Pagamento pendente de Marcos Pereira"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Notificações de exemplo — ainda não há backend de notificações.",
      ),
    ).toBeInTheDocument();
  });

  it("ao clicar novamente no sino fecha o card", () => {
    renderBell();

    const button = screen.getByRole("button", { name: "Notificações" });
    fireEvent.click(button);
    expect(
      screen.getByRole("region", { name: "Lista de notificações" }),
    ).toBeInTheDocument();

    fireEvent.click(button);
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" }),
    ).not.toBeInTheDocument();
  });

  it("ao clicar fora do card fecha o card", () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(
      screen.getByRole("region", { name: "Lista de notificações" }),
    ).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" }),
    ).not.toBeInTheDocument();
  });

  it("ao pressionar Escape fecha o card", () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(
      screen.getByRole("region", { name: "Lista de notificações" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" }),
    ).not.toBeInTheDocument();
  });

  it("marcar todas como lidas remove o contador e o botão", () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Marcar todas como lidas" }),
    );

    expect(
      screen.queryByLabelText(/notificações não lidas/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Marcar todas como lidas" }),
    ).not.toBeInTheDocument();
  });
});
