// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { PedidosLgpdAdmin } from "./pedidos-lgpd";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: class FakeApiError extends Error {},
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

const pedido = {
  id: "00000000-0000-4000-8000-000000000010",
  tipo: "exclusao",
  status: "pendente",
  criadoEm: "2026-12-18T13:05:00.000Z",
  avaliadoEm: null,
  nutricionista: {
    id: "00000000-0000-4000-8000-000000000001",
    nome: "Ana Souza",
    email: "ana@example.com",
    contaDeletada: false,
  },
  avaliadoPor: null,
  observacaoAvaliacao: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.apiRequest.mockImplementation(
    async (path: string, config?: { method?: string }) => {
      if (path.endsWith("/avaliar") && config?.method === "POST") {
        return { pedido: { ...pedido, status: "confirmado" } };
      }
      return { pedidos: [pedido] };
    },
  );
});

describe("PedidosLgpdAdmin", () => {
  it("lista o pedido pendente e confirma a exclusão pelo modal", async () => {
    render(<PedidosLgpdAdmin />);

    expect(
      await screen.findByText(/Exclusão da conta — Ana Souza/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Confirmar$/ }));

    expect(
      screen.getByRole("dialog", { name: "Avaliar pedido LGPD" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 ano para restauração/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar pedido" }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        `/admin/pedidos-lgpd/${pedido.id}/avaliar`,
        expect.objectContaining({
          method: "POST",
          data: { acao: "confirmar", observacao: undefined },
        }),
      ),
    );
  });

  it("ESC fecha o modal de avaliação sem avaliar", async () => {
    render(<PedidosLgpdAdmin />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Recusar$/ }),
    );
    expect(
      screen.getByRole("dialog", { name: "Avaliar pedido LGPD" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Avaliar pedido LGPD" }),
      ).not.toBeInTheDocument(),
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/avaliar"),
      expect.anything(),
    );
  });
});
