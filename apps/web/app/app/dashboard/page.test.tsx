// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  AppointmentRecord,
  EvolucaoMes,
  PerfilClinico,
  ResumoFinanceiro,
  User,
  VisaoGeralRelatorio,
} from "@salgaapp/shared";
import { useHeaderStore } from "../../../stores/header-store";
import { useModalStore } from "../../../stores/modal-store";
import DashboardPage from "./page";

const { apiMock, pushMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  pushMock: vi.fn(),
}));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

const user: User = {
  id: "nutri-1",
  nome: "Ana Souza",
  prefixoNome: null,
  email: "ana@example.com",
  role: "NUTRICIONISTA",
  crn: "CRN-1 12345",
  avatarUrl: null,
  logoPath: null,
};

/** Data de hoje (AAAA-MM-DD) no relógio local. */
function hojeLocal(): string {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
}

function mesAtual(): string {
  return hojeLocal().slice(0, 7);
}

function overviewExemplo(): VisaoGeralRelatorio {
  return {
    inicio: "2026-12-01",
    fim: "2026-12-09",
    consultorio: {
      consultasRealizadas: 5,
      novosPacientes: 2,
      retornos: 3,
      taxaRetorno: 60,
      taxaOcupacao: 70,
      taxaComparecimento: 90,
      faltas: 1,
      cancelamentos: 0,
    },
    receitaPorMes: [{ mes: "2026-12", receita: 8450 }],
    financeiro: {
      receitaPaga: 8450,
      receitaPorFormaPagamento: [{ formaPagamento: "pix", total: 8450 }],
      ticketMedioConsulta: 220,
      aReceber: 1200,
      aReceberQuantidade: 3,
      vencido: 0,
      vencidoQuantidade: 0,
    },
    pacientesEmRisco: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        nome: "Maria Silva",
        contato: "maria@example.com",
        ultimaConsulta: "2026-11-20",
        diasSemConsulta: 19,
        motivo: "sem_retorno",
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        nome: "João Santos",
        contato: "joao@example.com",
        ultimaConsulta: null,
        diasSemConsulta: null,
        motivo: "nunca_atendido",
      },
    ],
  };
}

function resumoExemplo(
  overrides: Partial<ResumoFinanceiro> = {},
): ResumoFinanceiro {
  return {
    mes: mesAtual(),
    receitas: 8450,
    despesas: 1500,
    saldo: 6950,
    aReceber: 1200,
    aReceberQuantidade: 3,
    vencido: 0,
    vencidoQuantidade: 0,
    ...overrides,
  };
}

function evolucaoExemplo(): EvolucaoMes[] {
  const [ano, mes] = mesAtual().split("-").map(Number);
  const meses: EvolucaoMes[] = [];
  for (let i = 5; i >= 0; i--) {
    const data = new Date(ano!, mes! - 1 - i, 1);
    meses.push({
      mes: `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}`,
      receitas: 5000 + i * 500,
      despesas: 1000,
    });
  }
  return meses;
}

function perfilExemplo(): PerfilClinico {
  return {
    totalPacientes: 5,
    comMedicao: 4,
    semMedicao: 1,
    baixoPeso: 1,
    eutrofico: 2,
    sobrepeso: 1,
    obesidade: 0,
  };
}

function agendamentoHoje(): AppointmentRecord {
  return {
    id: "appointment-1",
    nutricionistaId: "nutri-1",
    pacienteId: "33333333-3333-4333-8333-333333333333",
    pacienteNome: "Carlos Mendes",
    data: hojeLocal(),
    horario: "09:00",
    duracao: 60,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "confirmada",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
  };
}

function mockComDados() {
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url.startsWith("/reports/overview")) {
      return { relatorio: overviewExemplo() };
    }
    if (url.startsWith("/reports/clinical-profile")) {
      return { perfil: perfilExemplo() };
    }
    if (url === "/finance/summary") {
      return { resumo: resumoExemplo() };
    }
    if (url.startsWith("/finance/summary?mes=")) {
      return { resumo: resumoExemplo({ receitas: 7520, mes: "2026-11" }) };
    }
    if (url.startsWith("/finance/evolution")) {
      return { evolucao: evolucaoExemplo() };
    }
    if (url.startsWith("/patients")) {
      return {
        pacientes: { items: [], total: 5, page: 1, pageSize: 1 },
      };
    }
    if (url.startsWith("/appointments")) {
      return { agendamentos: [agendamentoHoje()] };
    }
    if (url === "/me") {
      return { nutricionista: user };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
}

function mockSemDados() {
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url === "/me") {
      return { nutricionista: user };
    }
    if (url.startsWith("/appointments")) {
      return { agendamentos: [] };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  useHeaderStore.getState().reset();
  useModalStore.getState().closeAllModals();
});

describe("DashboardPage", () => {
  it("mostra os KPIs com dados reais", async () => {
    mockComDados();
    render(<DashboardPage />);

    await waitFor(() => {
      // "R$ 8.450" aparece no KPI e no card do resumo financeiro.
      expect(screen.getAllByText("R$ 8.450").length).toBe(2);
    });
    // Consultas da semana (1 agendamento hoje) e pacientes ativos (5).
    expect(screen.getByText("Consultas nesta semana")).toBeInTheDocument();
    expect(screen.getByText("2 novos")).toBeInTheDocument();
    expect(screen.getByText("2 pendências")).toBeInTheDocument();
    // "+12,4%" aparece no KPI e no card do resumo financeiro.
    expect(screen.getAllByText("+12,4%").length).toBe(2);
    // Perfil clínico real: 2 eutróficos, 1 sem medição.
    expect(screen.getByText("Eutrofia")).toBeInTheDocument();
    expect(screen.getByText("Sem medição")).toBeInTheDocument();
    expect(
      screen.getByText(/2 pacientes estão classificados como eutróficos\./),
    ).toBeInTheDocument();
  });

  it("mostra o resumo financeiro do mês real", async () => {
    mockComDados();
    render(<DashboardPage />);

    await waitFor(() => {
      expect(screen.getByText("R$ 1.200")).toBeInTheDocument();
    });
    expect(screen.getByText("3 lançamentos pendentes")).toBeInTheDocument();
    expect(screen.getByText(/Recebido em Dezembro de 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Recebido em Novembro de 2026/)).toBeInTheDocument();
    expect(screen.getByText("R$ 7.520")).toBeInTheDocument();
  });

  it("mostra as pendências reais e Revisar abre a ficha do paciente", async () => {
    mockComDados();
    render(<DashboardPage />);

    await waitFor(() => {
      expect(screen.getByText("Maria Silva")).toBeInTheDocument();
    });
    expect(screen.getByText("Última consulta em 20/11/2026")).toBeInTheDocument();
    expect(screen.getByText("19 dias")).toBeInTheDocument();
    expect(screen.getByText("João Santos")).toBeInTheDocument();
    expect(screen.getByText("Nunca atendido")).toBeInTheDocument();

    fireEvent.click(screen.getAllByText("Revisar")[0]!);
    expect(pushMock).toHaveBeenCalledWith(
      "/app/paciente?id=11111111-1111-4111-8111-111111111111",
    );
  });

  it("mostra estados vazios quando não há dados", async () => {
    mockSemDados();
    render(<DashboardPage />);

    await waitFor(() => {
      expect(
        screen.getByText("Nenhuma pendência no momento."),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText("Não foi possível carregar o perfil clínico."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Sem dados financeiros no período."),
    ).toBeInTheDocument();
    expect(screen.getByText("Nenhum atendimento neste dia.")).toBeInTheDocument();
  });

  it("botão do header mostra Ctrl N e o atalho abre novo atendimento", async () => {
    mockSemDados();
    render(<DashboardPage />);

    // A ação do header é registrada na store; renderiza para conferir
    // o rótulo do atalho, igual ao das outras telas.
    const { actions } = useHeaderStore.getState().config;
    render(<>{actions}</>);
    expect(screen.getByText("Novo atendimento")).toBeInTheDocument();
    expect(screen.getByText("Ctrl N")).toBeInTheDocument();

    expect(useModalStore.getState().modalStack).toHaveLength(0);
    fireEvent.keyDown(window, { key: "n", ctrlKey: true });
    await waitFor(() => {
      expect(useModalStore.getState().modalStack).toHaveLength(1);
    });
  });
});
