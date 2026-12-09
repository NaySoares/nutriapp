// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { User } from "@salgaapp/shared";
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
  role: "NUTRICIONISTA",
  crn: "CRN-123",
  avatarUrl: null,
  logoPath: null,
};

const adminUser: User = {
  id: "admin-1",
  nome: "Admin",
  email: "admin@salgaapp.local",
  role: "ADMINISTRADOR",
  crn: null,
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

describe("SideBar — Auditoria (admin)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMock.apiRequest.mockResolvedValue({ status: "ok" });
  });

  it("exibe o item Auditoria para administrador", () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();

    expect(
      screen.getByRole("button", { name: "Auditoria" })
    ).toBeInTheDocument();
  });

  it("exibe o item Administração para administrador", () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();

    expect(
      screen.getByRole("button", { name: "Administração" })
    ).toBeInTheDocument();
  });

  it("não exibe o item Auditoria para nutricionista comum", () => {
    useAuthStore.setState({ user, isAuthenticated: true });
    renderSidebar();

    expect(
      screen.queryByRole("button", { name: "Auditoria" })
    ).not.toBeInTheDocument();
  });

  it("não exibe o item Administração para nutricionista comum", () => {
    useAuthStore.setState({ user, isAuthenticated: true });
    renderSidebar();

    expect(
      screen.queryByRole("button", { name: "Administração" })
    ).not.toBeInTheDocument();
  });

  it("mostra o papel Administrador no rodapé para admin", () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();

    expect(screen.getByText("Administrador")).toBeInTheDocument();
  });

  it("mostra Nutricionista clínico no rodapé para nutricionista comum", () => {
    useAuthStore.setState({ user, isAuthenticated: true });
    renderSidebar();

    expect(screen.getByText("Nutricionista clínico")).toBeInTheDocument();
  });
});
