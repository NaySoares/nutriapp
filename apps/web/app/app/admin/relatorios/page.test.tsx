// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AdminRelatorioPlataformaResponse, User } from "@salgaapp/shared";
import { useAuthStore } from "../../../../stores/auth-store";
import AdminRelatoriosPage from "./page";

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

vi.mock("../../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: FakeApiError,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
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

const relatorioResponse: AdminRelatorioPlataformaResponse = {
  relatorio: {
    inicio: "2026-12-01",
    fim: "2026-12-31",
    nutricionistas: { total: 6, ativos: 3, novosNoPeriodo: 2 },
    pacientes: { total: 10, ativos: 8, novosNoPeriodo: 3 },
    atendimentos: {
      concluidos: 5,
      faltas: 1,
      cancelamentos: 0,
      agendados: 7,
    },
    medicoes: { total: 4, pacientesComMedicao: 3 },
    planos: { total: 6, criadosNoPeriodo: 2, modelos: 1 },
    assinaturas: { receitaRecebida: 35, aReceber: 0, vencido: 35 },
    porNutricionista: [
      {
        id: "00000000-0000-4000-8000-000000000201",
        nome: "Ana Souza",
        email: "ana@example.com",
        statusPagamento: "ativa",
        pacientesAtivos: 5,
        consultasConcluidas: 3,
        faltas: 1,
        planos: 2,
        medicoes: 2,
        receitaRecebida: 35,
      },
    ],
  },
};

describe("AdminRelatoriosPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/admin/relatorios")) return relatorioResponse;
      throw new Error(`URL não mockada: ${url}`);
    });
  });

  it("mostra os KPIs e as seções do relatório da plataforma", async () => {
    render(<AdminRelatoriosPage />);

    expect(
      await screen.findByText("A plataforma em números")
    ).toBeInTheDocument();
    expect(screen.getByText("Nutricionistas ativos")).toBeInTheDocument();
    expect(screen.getByText("Pacientes ativos")).toBeInTheDocument();
    expect(screen.getByText("Consultas concluídas")).toBeInTheDocument();
    expect(screen.getByText("Receita de assinaturas")).toBeInTheDocument();
    expect(screen.getByText("Visão geral do período")).toBeInTheDocument();
    expect(screen.getByText("Novos nutricionistas")).toBeInTheDocument();
    expect(screen.getByText("Por nutricionista")).toBeInTheDocument();
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    // KPI, leitura rápida, linha de vencido e tabela por nutricionista.
    expect(screen.getAllByText("R$ 35,00")).toHaveLength(4);
  });

  it("mostra acesso restrito para nutricionista", async () => {
    useAuthStore.setState({ user: nutritionistUser, isAuthenticated: true });

    render(<AdminRelatoriosPage />);

    expect(await screen.findByText("Acesso restrito")).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/admin/relatorios"),
      expect.anything()
    );
  });

  it("mostra o erro e permite tentar novamente quando a API falha", async () => {
    apiMock.apiRequest.mockRejectedValueOnce(new Error("falha de rede"));

    render(<AdminRelatoriosPage />);

    expect(
      await screen.findByText(
        "Não foi possível carregar o relatório da plataforma."
      )
    ).toBeInTheDocument();

    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/admin/relatorios")) return relatorioResponse;
      throw new Error(`URL não mockada: ${url}`);
    });
    fireEvent.click(screen.getByText("Tentar novamente"));

    await waitFor(() => {
      expect(screen.getByText("A plataforma em números")).toBeInTheDocument();
      expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    });
  });
});
