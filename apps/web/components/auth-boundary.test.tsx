// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { User } from "@salgaapp/shared";
import { AuthBoundary } from "./auth-boundary";
import { useAuthStore } from "../stores/auth-store";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  setSessionExpiredHandler: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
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
    apiMock.apiRequest.mockResolvedValue({ nutricionista: user });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );
    expect(screen.getByText("conteúdo")).toBeInTheDocument();

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/me");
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
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/me");
    });
    expect(useAuthStore.getState().user).toBeNull();
    expect(screen.getByText("conteúdo")).toBeInTheDocument();
  });
});
