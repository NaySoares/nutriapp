// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { User } from "@nutriapp/shared";
import { useAuthStore } from "../../stores/auth-store";
import { SideBar } from "./sidebar";

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => "/app/dashboard",
}));

const apiMock = vi.hoisted(() => ({
  apiRequest: vi.fn(),
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn() },
}));

const user: User = {
  id: "nutri-1",
  nome: "Ana Souza",
  email: "ana@example.com",
  role: "nutricionista",
  crn: "CRN-123",
  avatarUrl: null,
  logoPath: null,
};

function renderSidebar() {
  return render(<SideBar open={false} onClose={() => {}} />);
}

describe("SideBar — logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMock.apiRequest.mockResolvedValue({ status: "ok" });
    useAuthStore.setState({ user, isAuthenticated: true });
  });

  it("exibe o botão Sair", () => {
    renderSidebar();
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
  });

  it("ao clicar em Sair chama POST /auth/logout, limpa a store e redireciona para /login", async () => {
    renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(apiMock.apiRequest).toHaveBeenCalledTimes(1));
    expect(apiMock.apiRequest).toHaveBeenCalledWith("/auth/logout", {
      method: "POST",
      data: {},
    });
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/login"));
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("limpa a store e redireciona mesmo quando a API falha", async () => {
    apiMock.apiRequest.mockRejectedValueOnce(new Error("falha de rede"));
    renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(apiMock.apiRequest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/login"));
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});
