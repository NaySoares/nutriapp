// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { TermosDireitos } from "./termos-direitos";
import { useAuthStore } from "../../stores/auth-store";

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

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.getState().setUser({
    id: "00000000-0000-4000-8000-000000000001",
    nome: "Ana Souza",
    prefixoNome: null,
    email: "ana@example.com",
    role: "NUTRICIONISTA",
    crn: "CRN-123",
    avatarUrl: null,
    logoPath: null,
  });
  apiMock.apiRequest.mockImplementation(async (path: string, config?: { method?: string }) => {
    if (path === "/me/termos") {
      return {
        versaoAtual: "1",
        consentimentoPendente: false,
        aceite: {
          versaoTermo: "1",
          aceitoEm: "2026-12-18T13:00:00.000Z",
          ip: "203.0.113.10",
        },
      };
    }
    if (path === "/me/pedidos-lgpd" && config?.method === "POST") {
      return {
        pedido: {
          id: "00000000-0000-4000-8000-000000000010",
          tipo: "exportacao",
          status: "pendente",
          criadoEm: "2026-12-18T13:05:00.000Z",
          avaliadoEm: null,
        },
        emailDestino: "ana@example.com",
      };
    }
    return { pedidos: [], emailDestino: "ana@example.com" };
  });
});

describe("TermosDireitos", () => {
  it("mostra o termo aceito com data/versão, o PDF e o aviso do e-mail cadastrado", async () => {
    render(<TermosDireitos />);

    expect(
      await screen.findByText(/Versão 1 aceita em/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Baixar termo em PDF/ }),
    ).toBeEnabled();
    expect(screen.getAllByText(/ana@example\.com/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/AxiosLab/).length).toBeGreaterThan(0);
  });

  it("pedir resgate confirma avisando o e-mail e registra o pedido", async () => {
    render(<TermosDireitos />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Pedir resgate/ }),
    );

    expect(
      screen.getByRole("dialog", { name: "Resgate das informações" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Registrar pedido" }),
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/pedidos-lgpd",
        expect.objectContaining({
          method: "POST",
          data: { tipo: "exportacao" },
        }),
      ),
    );
  });
});
