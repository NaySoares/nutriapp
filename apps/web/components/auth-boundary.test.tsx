// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { User } from "@salgaapp/shared";
import { AuthBoundary } from "./auth-boundary";
import { useAuthStore } from "../stores/auth-store";

const { apiMock, FakeApiError, routerPushMock } = vi.hoisted(() => {
  class FakeApiError extends Error {
    status?: number;
    payload?: unknown;
    constructor(message: string, status?: number, payload?: unknown) {
      super(message);
      this.status = status;
      this.payload = payload;
    }
  }
  return {
    apiMock: { apiRequest: vi.fn() },
    FakeApiError,
    routerPushMock: vi.fn(),
  };
});

vi.mock("../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: FakeApiError,
  setSessionExpiredHandler: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: routerPushMock }),
}));

const user: User = {
  id: "nutri-1",
  nome: "Ana Souza",
  email: "ana@example.com",
  role: "NUTRICIONISTA",
  crn: "CRN-123",
  avatarUrl: null,
  logoPath: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.getState().clearUser();
});

describe("AuthBoundary", () => {
  it("repõe o usuário logado com GET /me quando o store está vazio (reload)", async () => {
    apiMock.apiRequest.mockResolvedValue({
      nutricionista: user,
      acesso: {
        bloqueado: false,
        bloqueioMotivo: null,
        assinaturaCancelada: false,
      },
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );
    expect(screen.getByText("conteúdo")).toBeInTheDocument();

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me",
        expect.objectContaining({ schema: expect.anything() })
      );
      expect(useAuthStore.getState().user).toEqual(user);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });
  });

  it("não busca /me quando o usuário já está no store", async () => {
    useAuthStore.getState().setUser(user);

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    await waitFor(() => {
      expect(screen.getByText("conteúdo")).toBeInTheDocument();
    });
    expect(apiMock.apiRequest).not.toHaveBeenCalled();
  });

  it("não desloga quando o /me falha (ex.: rede fora)", async () => {
    apiMock.apiRequest.mockRejectedValue(new Error("sem rede"));

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me",
        expect.objectContaining({ schema: expect.anything() })
      );
    });
    expect(useAuthStore.getState().user).toBeNull();
    expect(screen.getByText("conteúdo")).toBeInTheDocument();
  });

  it("mostra o modal da assinatura quando o /me diz que ela está cancelada", async () => {
    apiMock.apiRequest.mockResolvedValue({
      nutricionista: user,
      acesso: {
        bloqueado: false,
        bloqueioMotivo: null,
        assinaturaCancelada: true,
      },
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    expect(await screen.findByText("Assinatura cancelada")).toBeInTheDocument();
    expect(
      screen.getByText(/não possui mais uma assinatura ativa/)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver assinatura" }));
    expect(routerPushMock).toHaveBeenCalledWith(
      "/app/configuracoes?aba=Plano"
    );
  });

  it("fecha o modal da assinatura com Continuar", async () => {
    apiMock.apiRequest.mockResolvedValue({
      nutricionista: user,
      acesso: {
        bloqueado: false,
        bloqueioMotivo: null,
        assinaturaCancelada: true,
      },
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    expect(await screen.findByText("Assinatura cancelada")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await waitFor(() =>
      expect(screen.queryByText("Assinatura cancelada")).not.toBeInTheDocument()
    );
  });

  it("mostra o modal de bloqueio com o motivo quando o /me responde 403", async () => {
    apiMock.apiRequest.mockRejectedValue(
      new FakeApiError("Sua conta está bloqueada.", 403, {
        codigo: "USUARIO_BLOQUEADO",
        mensagem: "Sua conta está bloqueada.",
        motivo: "Uso indevido da conta.",
      })
    );

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    expect(await screen.findByText("Conta bloqueada")).toBeInTheDocument();
    expect(
      screen.getByText("Motivo: Uso indevido da conta.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ir para a página inicial" })
    ).toBeInTheDocument();
  });
});
