// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AuditListResponse, User } from "@salgaapp/shared";
import { useAuthStore } from "../../../stores/auth-store";
import AuditoriaPage from "./page";

const { apiMock, FakeApiError } = vi.hoisted(() => {
  class FakeApiError extends Error {
    status?: number;
    constructor(message: string, status?: number) {
      super(message);
      this.status = status;
    }
  }
  return {
    apiMock: { apiRequest: vi.fn() },
    FakeApiError,
  };
});

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: FakeApiError,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn() },
}));

const adminUser: User = {
  id: "admin-1",
  nome: "Admin",
  prefixoNome: null,
  email: "admin@salgaapp.local",
  role: "ADMINISTRADOR",
  crn: null,
  avatarUrl: null,
  logoPath: null,
};

const nutritionistUser: User = {
  id: "nutri-1",
  nome: "Ana Souza",
  prefixoNome: null,
  email: "ana@example.com",
  role: "NUTRICIONISTA",
  crn: "CRN-123",
  avatarUrl: null,
  logoPath: null,
};

const auditResponse: AuditListResponse = {
  auditoria: {
    items: [
      {
        id: "audit-1",
        nutricionistaId: "nutri-1",
        acao: "LOGIN_SUCESSO",
        entidade: "nutricionista",
        entidadeId: "nutri-1",
        sucesso: true,
        detalhes: null,
        ocorridoEm: "2026-12-06T12:00:00.000Z",
        nutricionista: {
          id: "nutri-1",
          nome: "Ana Souza",
          email: "ana@example.com",
        },
      },
      {
        id: "audit-2",
        nutricionistaId: null,
        acao: "LOGIN_FALHA",
        entidade: "autenticacao",
        entidadeId: null,
        sucesso: false,
        detalhes: "e-mail tentado (hash): 0123456789abcdef",
        ocorridoEm: "2026-12-06T11:00:00.000Z",
        nutricionista: null,
      },
    ],
    page: 1,
    pageSize: 20,
    total: 2,
  },
  resumo: {
    totalEventos: 12,
    loginsSucesso: 9,
    loginsFalha: 2,
    usuariosAtivos: 2,
    usuarios: [
      { id: "nutri-1", nome: "Ana Souza", email: "ana@example.com" },
      { id: "admin-1", nome: "Admin", email: "admin@salgaapp.local" },
    ],
  },
};

function renderPage() {
  return render(<AuditoriaPage />);
}

describe("AuditoriaPage — admin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") return { nutricionista: adminUser };
      if (path === "/admin/auditoria") return auditResponse;
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("exibe os KPIs do resumo e a tabela de eventos", async () => {
    renderPage();

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/auditoria",
        expect.objectContaining({
          params: expect.objectContaining({ page: 1, pageSize: 20 }),
        })
      )
    );

    expect(screen.getByText("Eventos no período")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("Logins com falha")).toBeInTheDocument();
    // "2" aparece 3 vezes: KPI de falhas, KPI de usuários ativos e o
    // total da paginação
    expect(screen.getAllByText("2")).toHaveLength(3);
    expect(screen.getAllByText("Ana Souza")).toHaveLength(2);
    // "Login" aparece no filtro de ação e na pill da tabela
    expect(screen.getAllByText("Login")).toHaveLength(2);
    // "Falha de login" aparece no filtro de ação e na pill da tabela
    expect(screen.getAllByText("Falha de login")).toHaveLength(2);
    expect(screen.getByText("Usuário desconhecido")).toBeInTheDocument();
    expect(screen.getByText("e-mail tentado (hash): 0123456789abcdef")).toBeInTheDocument();
    // Entidade exibe o rótulo legível, não o valor bruto do banco
    expect(screen.getByText("Nutricionista")).toBeInTheDocument();
    expect(screen.getByText("Autenticação")).toBeInTheDocument();
  });

  it("exibe o rótulo da entidade e o detalhe completo do evento", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") return { nutricionista: adminUser };
      if (path === "/admin/auditoria")
        return {
          auditoria: {
            items: [
              {
                id: "audit-3",
                nutricionistaId: "nutri-1",
                acao: "PACIENTE_CRIADO",
                entidade: "paciente",
                entidadeId: "pac-1",
                sucesso: true,
                detalhes: "Rafael Almeida",
                ocorridoEm: "2026-12-06T13:00:00.000Z",
                nutricionista: {
                  id: "nutri-1",
                  nome: "Ana Souza",
                  email: "ana@example.com",
                },
              },
            ],
            page: 1,
            pageSize: 20,
            total: 1,
          },
          resumo: auditResponse.resumo,
        };
      throw new Error(`rota não mockada: ${path}`);
    });
    renderPage();

    await waitFor(() =>
      expect(screen.getByText("Rafael Almeida")).toBeInTheDocument()
    );
    expect(screen.getByText("Paciente")).toBeInTheDocument();
    // "Paciente criado" aparece no filtro de ação e na pill da tabela
    expect(screen.getAllByText("Paciente criado")).toHaveLength(2);
  });

  it("exibe o estado vazio quando não há eventos", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") return { nutricionista: adminUser };
      if (path === "/admin/auditoria")
        return {
          auditoria: { items: [], page: 1, pageSize: 20, total: 0 },
          resumo: {
            totalEventos: 0,
            loginsSucesso: 0,
            loginsFalha: 0,
            usuariosAtivos: 0,
            usuarios: [],
          },
        };
      throw new Error(`rota não mockada: ${path}`);
    });
    renderPage();

    await waitFor(() =>
      expect(
        screen.getByText("Nenhum evento encontrado")
      ).toBeInTheDocument()
    );
  });

  it("o botão Ver falhas de login filtra por LOGIN_FALHA", async () => {
    renderPage();

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Ver falhas de login" })
      ).toBeInTheDocument()
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Ver falhas de login" })
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/auditoria",
        expect.objectContaining({
          params: expect.objectContaining({ acao: "LOGIN_FALHA" }),
        })
      )
    );
  });
});

describe("AuditoriaPage — acesso restrito", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("não chama a API e mostra Acesso restrito para nutricionista comum", async () => {
    useAuthStore.setState({ user: nutritionistUser, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") return { nutricionista: nutritionistUser };
      throw new Error(`rota não mockada: ${path}`);
    });
    renderPage();

    await waitFor(() =>
      expect(screen.getByText("Acesso restrito")).toBeInTheDocument()
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/admin/auditoria",
      expect.anything()
    );
  });

  it("mostra Acesso restrito quando a API responde 403", async () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") return { nutricionista: adminUser };
      if (path === "/admin/auditoria")
        throw new FakeApiError("Acesso restrito a administradores.", 403);
      throw new Error(`rota não mockada: ${path}`);
    });
    renderPage();

    await waitFor(() =>
      expect(screen.getByText("Acesso restrito")).toBeInTheDocument()
    );
  });

  it("busca o /me quando a store está vazia e depois carrega a auditoria", async () => {
    useAuthStore.setState({ user: null, isAuthenticated: false });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") return { nutricionista: adminUser };
      if (path === "/admin/auditoria") return auditResponse;
      throw new Error(`rota não mockada: ${path}`);
    });
    renderPage();

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/me", {
        skipPersona: true,
      })
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/auditoria",
        expect.anything()
      )
    );
    // nome aparece no filtro de usuário e na linha da tabela
    expect(screen.getAllByText("Ana Souza")).toHaveLength(2);
  });
});
