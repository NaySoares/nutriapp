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

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("./relatorio-pdf", () => ({
  gerarRelatorioPdf: vi.fn(async () => new Blob(["pdf"], { type: "application/pdf" })),
}));

vi.mock("./relatorio-paciente-pdf", () => ({
  gerarRelatorioPacientePdf: vi.fn(async () => new Blob(["pdf"], { type: "application/pdf" })),
}));

import { gerarRelatorioPacientePdf } from "./relatorio-paciente-pdf";

function evolucaoExemplo() {
  return {
    inicio: "2026-12-01",
    fim: "2026-12-31",
    pacientesComMedicoes: 3,
    pacientesComEvolucao: 2,
    variacaoMediaPesoKg: -1.2,
    variacaoMediaImc: -0.4,
  };
}

function relatorioPacienteExemplo() {
  return {
    inicio: "2026-12-01",
    fim: "2026-12-31",
    paciente: {
      id: "11111111-1111-4111-8111-111111111111",
      nome: "Maria Silva",
      dataNascimento: "15/03/1990",
      sexo: "F",
      contato: "maria@example.com",
      email: "maria@example.com",
      telefone: null,
    },
    consultas: [
      {
        data: "2026-12-03",
        horario: "09:00",
        tipoConsulta: "primeira_consulta",
        atendimento: "particular",
        status: "concluida",
      },
    ],
    medicoes: [],
  };
}

function pacientesExemplo() {
  return {
    items: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        nome: "Maria Silva",
        contato: "maria@example.com",
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        nome: "João Santos",
        contato: "joao@example.com",
      },
    ],
    total: 2,
    page: 1,
    pageSize: 100,
  };
}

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
    if (url.startsWith("/reports/clinical-evolution")) {
      return { evolucao: evolucaoExemplo() };
    }
    if (url.startsWith("/reports/patients/")) {
      return { relatorio: relatorioPacienteExemplo() };
    }
    if (url.startsWith("/patients")) {
      return { pacientes: pacientesExemplo() };
    }
    if (url === "/me") {
      return { nutricionista: { nome: "Ana Nutri", prefixoNome: "dra", crn: "123456" } };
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

    // O rodapé não tem mais os botões de exportar (só os do topo, no header).
    expect(screen.queryByText("Exportar CSV")).not.toBeInTheDocument();
    expect(screen.queryByText("Exportar PDF")).not.toBeInTheDocument();

    // Exporta pelo botão do topo (ações do header).
    const actions = useHeaderStore.getState().config.actions;
    const { container } = render(<div>{actions}</div>);
    const csvButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Exportar CSV"),
    );
    if (!csvButton) throw new Error("botão Exportar CSV do topo não encontrado");
    fireEvent.click(csvButton);
    expect(createObjectURL).toHaveBeenCalled();
    await waitFor(() => {
      expect(
        screen.getByText("Relatório CSV exportado com os dados reais do período."),
      ).toBeInTheDocument();
    });
  });

  it("mostra erro quando a API falha", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/reports/overview")) {
        throw new Error("falha");
      }
      if (url.startsWith("/reports/clinical-evolution")) {
        return { evolucao: evolucaoExemplo() };
      }
      if (url.startsWith("/patients")) {
        return { pacientes: pacientesExemplo() };
      }
      throw new Error(`URL não mockada: ${url}`);
    });
    render(<ReportsPage />);

    await waitFor(() => {
      expect(
        screen.getByText("Não foi possível carregar o relatório. Tente novamente."),
      ).toBeInTheDocument();
    });
  });

  it("mostra o detalhe do erro (rota não encontrada) e permite tentar de novo", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/reports/overview")) {
        throw {
          response: {
            status: 404,
            data: { message: "Route GET:/reports/overview not found" },
          },
        };
      }
      if (url.startsWith("/reports/clinical-evolution")) {
        return { evolucao: evolucaoExemplo() };
      }
      if (url.startsWith("/patients")) {
        return { pacientes: pacientesExemplo() };
      }
      throw new Error(`URL não mockada: ${url}`);
    });
    render(<ReportsPage />);

    await waitFor(() => {
      expect(
        screen.getByText("Não foi possível carregar o relatório. Tente novamente."),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/HTTP 404/)).toBeInTheDocument();

    const chamadasAntes = apiMock.apiRequest.mock.calls.filter(([url]) =>
      String(url).startsWith("/reports/overview"),
    ).length;
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => {
      const chamadasDepois = apiMock.apiRequest.mock.calls.filter(([url]) =>
        String(url).startsWith("/reports/overview"),
      ).length;
      expect(chamadasDepois).toBeGreaterThan(chamadasAntes);
    });
  });

  it("abre o menu do período ancorado ao botão, não à barra inteira", async () => {
    render(<ReportsPage />);
    const botaoPeriodo = screen.getByRole("button", { name: /Período/ });
    fireEvent.click(botaoPeriodo);

    const itemMenu = screen.getByRole("button", { name: "Trimestre atual" });
    const menu = itemMenu.closest("div.absolute");
    expect(menu).not.toBeNull();
    // O menu é filho do contêiner do botão: o botão está dentro do mesmo
    // contêiner e as abas (ex.: Financeiro) estão fora dele.
    expect(menu!.parentElement).toContainElement(botaoPeriodo);
    expect(menu!.parentElement).not.toContainElement(
      screen.getByRole("button", { name: "Financeiro" }),
    );
  });

  it("mostra a evolução clínica média na aba Pacientes", async () => {
    render(<ReportsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Pacientes" }));

    await waitFor(() => {
      expect(screen.getByText("Evolução clínica média")).toBeInTheDocument();
    });
    expect(screen.getByText("Pacientes com medições")).toBeInTheDocument();
    expect(screen.getByText("Pacientes com evolução")).toBeInTheDocument();
    expect(screen.getByText("Variação média de peso")).toBeInTheDocument();
    expect(screen.getByText("Variação média de IMC")).toBeInTheDocument();
    expect(screen.getByText(/1,2 kg/)).toBeInTheDocument();
    expect(screen.getByText(/0,40/)).toBeInTheDocument();
  });

  it("mostra o estado vazio da evolução clínica sem medições", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/reports/overview")) {
        return { relatorio: relatorioExemplo() };
      }
      if (url.startsWith("/reports/clinical-evolution")) {
        return {
          evolucao: {
            inicio: "2026-12-01",
            fim: "2026-12-31",
            pacientesComMedicoes: 0,
            pacientesComEvolucao: 0,
            variacaoMediaPesoKg: null,
            variacaoMediaImc: null,
          },
        };
      }
      if (url.startsWith("/patients")) {
        return { pacientes: pacientesExemplo() };
      }
      throw new Error(`URL não mockada: ${url}`);
    });
    render(<ReportsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Pacientes" }));

    await waitFor(() => {
      expect(
        screen.getByText(/Nenhuma medição registrada no período\./),
      ).toBeInTheDocument();
    });
  });

  it("leva para a Agenda com o filtro de falta ao revisar faltas e cancelamentos", async () => {
    render(<ReportsPage />);

    await waitFor(() => {
      expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Revisar faltas e cancelamentos/ }),
    );
    expect(pushMock).toHaveBeenCalledWith("/app/agenda?status=falta");
  });

  it("destaca o card de pacientes em risco ao retomar contato, mesmo já estando na aba Pacientes", async () => {
    render(<ReportsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Pacientes" }));

    await waitFor(() => {
      expect(screen.getByTestId("pacientes-em-risco")).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByRole("button", {
        name: /Retomar contato com pacientes em risco/,
      }),
    );
    expect(screen.getByTestId("pacientes-em-risco")).toHaveClass(
      "destaque-risco",
    );
  });

  it("gera o PDF do relatório por paciente", async () => {
    global.URL.createObjectURL = vi.fn(() => "blob:pdf");
    global.URL.revokeObjectURL = vi.fn();

    render(<ReportsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Pacientes" }));

    await waitFor(() => {
      expect(
        screen.getByLabelText("Paciente do relatório"),
      ).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText("Paciente do relatório"), {
      target: { value: "11111111-1111-4111-8111-111111111111" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Gerar PDF" }));

    await waitFor(() => {
      expect(gerarRelatorioPacientePdf).toHaveBeenCalledWith(
        expect.objectContaining({
          paciente: expect.objectContaining({ nome: "Maria Silva" }),
        }),
        { nome: "Ana Nutri", prefixoNome: "dra", crn: "123456" },
      );
    });
    await waitFor(() => {
      expect(
        screen.getByText("Relatório do paciente gerado em PDF."),
      ).toBeInTheDocument();
    });
  });
});
