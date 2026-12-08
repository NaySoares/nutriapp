// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { VisaoGeralRelatorio } from "@salgaapp/shared";
import { useHeaderStore } from "../../../stores/header-store";
import ReportsPage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("./relatorio-pdf", () => ({
  gerarRelatorioPdf: vi.fn(async () => new Blob(["pdf"], { type: "application/pdf" })),
}));

function relatorioExemplo(): VisaoGeralRelatorio {
  return {
    inicio: "2026-12-01",
    fim: "2026-12-31",
    consultorio: {
      consultasRealizadas: 2,
      novosPacientes: 2,
      retornos: 1,
      taxaRetorno: 50,
      taxaOcupacao: 1.5,
      taxaComparecimento: 50,
      faltas: 1,
      cancelamentos: 1,
    },
    receitaPorMes: [{ mes: "2026-12", receita: 370 }],
    financeiro: {
      receitaPaga: 370,
      receitaPorFormaPagamento: [
        { formaPagamento: "pix", total: 220 },
        { formaPagamento: "dinheiro", total: 150 },
      ],
      ticketMedioConsulta: 185,
      aReceber: 300,
      aReceberQuantidade: 2,
      vencido: 100,
      vencidoQuantidade: 1,
    },
    pacientesEmRisco: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        nome: "Ana Souza",
        contato: "ana@example.com",
        ultimaConsulta: null,
        diasSemConsulta: null,
        motivo: "nunca_atendido",
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        nome: "Maria Silva",
        contato: "maria@example.com",
        ultimaConsulta: "2026-10-20",
        diasSemConsulta: 40,
        motivo: "sem_retorno",
      },
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useHeaderStore.getState().reset();
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url.startsWith("/reports/overview")) {
      return { relatorio: relatorioExemplo() };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
});

describe("ReportsPage", () => {
  it("busca o relatório do mês atual e mostra os indicadores reais", async () => {
    render(<ReportsPage />);

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        expect.stringMatching(/^\/reports\/overview\?inicio=\d{4}-\d{2}-01&fim=/),
        expect.anything(),
      );
    });

    await waitFor(() => {
      // A receita aparece no banner, no card e no total do gráfico.
      expect(screen.getAllByText("R$ 370").length).toBeGreaterThan(0);
    });
    // Consultas realizadas (2) e novos pacientes (2) aparecem nos cards.
    expect(screen.getAllByText("2").length).toBeGreaterThan(0);
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
  });

  it("mostra os pacientes em risco com o motivo", async () => {
    render(<ReportsPage />);

    await waitFor(() => {
      expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    });
    expect(screen.getByText("Nunca atendido")).toBeInTheDocument();
    expect(screen.getByText("Maria Silva")).toBeInTheDocument();
    expect(screen.getByText("40 dias sem consulta")).toBeInTheDocument();
    expect(screen.getByText("Última em 20/10/2026")).toBeInTheDocument();
  });

  it("mostra o resumo financeiro com ticket médio e pendências", async () => {
    render(<ReportsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Financeiro" }));

    await waitFor(() => {
      expect(screen.getByText("Resumo financeiro")).toBeInTheDocument();
    });
    expect(screen.getByText("R$ 185")).toBeInTheDocument();
    expect(screen.getByText("R$ 300")).toBeInTheDocument();
    expect(screen.getByText("R$ 100")).toBeInTheDocument();
    expect(screen.getByText("2 lançamentos pendentes")).toBeInTheDocument();
    expect(screen.getByText("1 lançamento vencido")).toBeInTheDocument();
  });

  it("filtra os indicadores de atendimento pela busca", async () => {
    render(<ReportsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Atendimentos" }));

    await waitFor(() => {
      expect(screen.getByText("Consultas realizadas")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByPlaceholderText("Buscar indicador"), {
      target: { value: "faltas" },
    });
    expect(screen.getByText("Faltas")).toBeInTheDocument();
    expect(screen.queryByText("Retornos")).not.toBeInTheDocument();
  });

  it("exporta o CSV com os dados reais", async () => {
    const createObjectURL = vi.fn(() => "blob:csv");
    const revokeObjectURL = vi.fn();
    global.URL.createObjectURL = createObjectURL;
    global.URL.revokeObjectURL = revokeObjectURL;

    render(<ReportsPage />);
    await waitFor(() => {
      expect(screen.getAllByText("R$ 370").length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText("Exportar CSV")[0]!);
    expect(createObjectURL).toHaveBeenCalled();
    await waitFor(() => {
      expect(
        screen.getByText("Relatório CSV exportado com os dados reais do período."),
      ).toBeInTheDocument();
    });
  });

  it("mostra erro quando a API falha", async () => {
    apiMock.apiRequest.mockRejectedValueOnce(new Error("falha"));
    render(<ReportsPage />);

    await waitFor(() => {
      expect(
        screen.getByText("Não foi possível carregar o relatório. Tente novamente."),
      ).toBeInTheDocument();
    });
  });
});
