// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import RestaurarContaPage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: class extends Error {},
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("token=token-teste"),
}));

const consulta = {
  nome: "Maria",
  email: "maria@example.com",
  deletadoEm: "2026-12-10T10:00:00.000Z",
  assinatura: { status: "cancelada", periodoPagoAte: null, testeAte: null },
  somenteLeituraAposRestaurar: true,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("RestaurarContaPage", () => {
  it("mostra as opções e avisa somente-leitura sem novo teste", async () => {
    apiMock.apiRequest.mockResolvedValue(consulta);
    render(<RestaurarContaPage />);
    await waitFor(() => {
      expect(screen.getByText("Restaurar como estava")).toBeInTheDocument();
    });
    expect(screen.getByText("Começar do zero")).toBeInTheDocument();
    expect(
      screen.getByText(/não há novo período de teste/),
    ).toBeInTheDocument();
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/auth/restaurar-conta/consulta",
      expect.objectContaining({ data: { token: "token-teste" } }),
    );
  });

  it("restaurar envia senha nova", async () => {
    apiMock.apiRequest
      .mockResolvedValueOnce(consulta)
      .mockResolvedValueOnce({ status: "ok", acao: "restaurar" });
    render(<RestaurarContaPage />);
    await waitFor(() => {
      expect(screen.getByText("Restaurar como estava")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText("Senha nova"), {
      target: { value: "senha-nova1!" },
    });
    fireEvent.change(screen.getByLabelText("Confirme a senha nova"), {
      target: { value: "senha-nova1!" },
    });
    fireEvent.click(screen.getByText("Restaurar minha conta"));
    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/auth/restaurar-conta",
        expect.objectContaining({
          data: {
            acao: "restaurar",
            token: "token-teste",
            novaSenha: "senha-nova1!",
          },
        }),
      );
    });
  });

  it("token inválido orienta cadastrar de novo", async () => {
    apiMock.apiRequest.mockRejectedValue(new Error("inválido"));
    render(<RestaurarContaPage />);
    await waitFor(() => {
      expect(
        screen.getByText("Link inválido ou expirado."),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Ir para o cadastro")).toBeInTheDocument();
  });
});
