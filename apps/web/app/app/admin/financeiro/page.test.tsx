// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AdminFinanceiroResponse, User } from "@salgaapp/shared";
import { useAuthStore } from "../../../../stores/auth-store";
import AdminFinanceiroPage from "./page";

const { routerPushMock } = vi.hoisted(() => ({
  routerPushMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock }),
}));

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

const financeiroResponse: AdminFinanceiroResponse = {
  financeiro: {
    mes: "2026-12",
    receitaRecebida: 35,
    receitaRecebidaQuantidade: 1,
    aReceber: 0,
    aReceberQuantidade: 0,
    vencido: 35,
    vencidoQuantidade: 1,
    receitaMensalRecorrente: 35,
    assinaturasPagasAtivas: 1,
    evolucao: [
      { mes: "2026-01", recebido: 0, quantidade: 0 },
      { mes: "2026-02", recebido: 0, quantidade: 0 },
      { mes: "2026-03", recebido: 0, quantidade: 0 },
      { mes: "2026-04", recebido: 0, quantidade: 0 },
      { mes: "2026-05", recebido: 0, quantidade: 0 },
      { mes: "2026-06", recebido: 0, quantidade: 0 },
      { mes: "2026-07", recebido: 0, quantidade: 0 },
      { mes: "2026-08", recebido: 0, quantidade: 0 },
      { mes: "2026-09", recebido: 0, quantidade: 0 },
      { mes: "2026-10", recebido: 0, quantidade: 0 },
      { mes: "2026-11", recebido: 35, quantidade: 1 },
      { mes: "2026-12", recebido: 35, quantidade: 1 },
    ],
    porStatus: [
      { status: "sem_plano", total: 1 },
      { status: "ativa", total: 1 },
      { status: "inadimplente", total: 1 },
      { status: "cancelada", total: 0 },
      { status: "teste", total: 1 },
      { status: "vip", total: 1 },
    ],
    testesAtivos: 1,
    testesExpirando: [
      {
        id: "00000000-0000-4000-8000-000000000202",
        nome: "Bruno",
        email: "bruno@example.com",
        trialFimEm: "2026-12-15T00:00:00.000Z",
        diasRestantes: 3,
      },
    ],
    vips: [
      {
        id: "00000000-0000-4000-8000-000000000203",
        nome: "Carla",
        email: "carla@example.com",
        concedidoEm: "2026-12-10T10:00:00.000Z",
      },
    ],
    inadimplentes: [
      {
        id: "00000000-0000-4000-8000-000000000204",
        nome: "Diego",
        email: "diego@example.com",
        valorVencido: 35,
        vencimentoMaisAntigo: "2026-11-05",
      },
    ],
    porNutricionista: [
      {
        id: "00000000-0000-4000-8000-000000000201",
        nome: "Ana Souza",
        email: "ana@example.com",
        statusPagamento: "ativa",
        recebidoNoMes: 35,
        aReceber: 0,
        vencido: 0,
        proximaCobranca: {
          vencimento: "2027-01-05",
          valor: 35,
          formaPagamento: "cartao",
        },
      },
    ],
    cobrancasRecentes: [
      {
        id: "00000000-0000-4000-8000-000000000401",
        nutricionistaId: "00000000-0000-4000-8000-000000000201",
        nutricionistaNome: "Ana Souza",
        nutricionistaEmail: "ana@example.com",
        valor: 35,
        vencimento: "2026-12-05",
        formaPagamento: "pix",
        status: "paga",
        pagoEm: "2026-12-05T10:00:00.000Z",
      },
    ],
    cobrancasFiltradasTotal: 1,
    totalCobrancasRegistradas: 1,
  },
};

describe("AdminFinanceiroPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/admin/financeiro")) return financeiroResponse;
      throw new Error(`URL não mockada: ${url}`);
    });
  });

  it("mostra os KPIs e as seções do financeiro da plataforma", async () => {
    render(<AdminFinanceiroPage />);

    expect(
      await screen.findByText("Receita da plataforma")
    ).toBeInTheDocument();
    expect(screen.getByTestId("kpi-recebido")).toHaveTextContent("R$ 35,00");
    expect(screen.getByTestId("kpi-vencido")).toHaveTextContent("R$ 35,00");
    expect(screen.getByTestId("kpi-recorrente")).toHaveTextContent("R$ 35,00");
    expect(screen.getByText("Evolução da receita")).toBeInTheDocument();
    expect(screen.getByText("Assinaturas por tipo")).toBeInTheDocument();
    expect(screen.getByText("Testes expirando")).toBeInTheDocument();
    expect(screen.getByText("Bruno")).toBeInTheDocument();
    expect(screen.getByText("faltam 3 dias")).toBeInTheDocument();
    expect(screen.getByText("VIPs concedidos")).toBeInTheDocument();
    expect(screen.getByText("Carla")).toBeInTheDocument();
    expect(screen.getByText("Inadimplência")).toBeInTheDocument();
    expect(screen.getByText("Diego")).toBeInTheDocument();
    expect(screen.getByText("Por nutricionista")).toBeInTheDocument();
    expect(screen.getAllByText("Ana Souza")).toHaveLength(2);
    expect(screen.getAllByText("ana@example.com")).toHaveLength(2);
    expect(screen.getByText("Cobranças recentes")).toBeInTheDocument();
    expect(screen.getAllByText("05/12/2026")).toHaveLength(2);
  });

  it("trocar o mês recarrega o financeiro do mês escolhido", async () => {
    render(<AdminFinanceiroPage />);

    const select = (await screen.findByLabelText(
      "Selecionar mês"
    )) as HTMLSelectElement;
    const outroMes = select.options[1]?.value as string;
    expect(outroMes).toMatch(/^\d{4}-\d{2}$/);

    fireEvent.change(select, { target: { value: outroMes } });

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        `/admin/financeiro?mes=${outroMes}`,
        expect.objectContaining({
          schema: expect.anything(),
        })
      );
    });
  });

  it("filtrar cobranças por situação recarrega com o filtro na query", async () => {
    render(<AdminFinanceiroPage />);
    await screen.findByText("Receita da plataforma");

    fireEvent.change(
      screen.getByLabelText("Filtrar cobranças por situação"),
      { target: { value: "vencida" } }
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        expect.stringContaining("cobrancaStatus=vencida"),
        expect.objectContaining({ schema: expect.anything() })
      );
    });
  });

  it("buscar cobrança por nome recarrega com a busca na query", async () => {
    render(<AdminFinanceiroPage />);
    await screen.findByText("Receita da plataforma");

    fireEvent.change(
      screen.getByLabelText("Buscar cobrança por nome ou e-mail"),
      { target: { value: "ana" } }
    );

    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          expect.stringContaining("busca=ana"),
          expect.objectContaining({ schema: expect.anything() })
        );
      },
      { timeout: 2000 }
    );
  });

  it("mostra Boleto como forma de pagamento da cobrança", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/admin/financeiro")) {
        return {
          financeiro: {
            ...financeiroResponse.financeiro,
            cobrancasRecentes: [
              {
                ...financeiroResponse.financeiro.cobrancasRecentes[0],
                formaPagamento: "boleto" as const,
              },
            ],
          },
        };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<AdminFinanceiroPage />);

    expect(await screen.findByText("Boleto")).toBeInTheDocument();
  });

  it("avisa quando o histórico de cobranças ainda está vazio", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/admin/financeiro")) {
        return {
          financeiro: {
            ...financeiroResponse.financeiro,
            cobrancasRecentes: [],
            cobrancasFiltradasTotal: 0,
            totalCobrancasRegistradas: 0,
          },
        };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<AdminFinanceiroPage />);

    expect(
      await screen.findByText(/Histórico de cobranças ainda vazio/)
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nenhuma cobrança registrada")
    ).toBeInTheDocument();
  });

  it("inadimplente sem cobrança registrada não mostra data inventada", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/admin/financeiro")) {
        return {
          financeiro: {
            ...financeiroResponse.financeiro,
            inadimplentes: [
              {
                ...financeiroResponse.financeiro.inadimplentes[0],
                valorVencido: 0,
                vencimentoMaisAntigo: null,
              },
            ],
          },
        };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<AdminFinanceiroPage />);

    expect(
      await screen.findByText(/sem cobrança vencida registrada/)
    ).toBeInTheDocument();
  });

  it("filtra por nutricionista localmente por busca e situação", async () => {
    render(<AdminFinanceiroPage />);
    await screen.findByText("Receita da plataforma");

    fireEvent.change(screen.getByLabelText("Buscar nutricionista"), {
      target: { value: "ninguem" },
    });
    expect(
      await screen.findByText("Nenhum nutricionista neste filtro")
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Buscar nutricionista"), {
      target: { value: "" },
    });
    fireEvent.change(
      screen.getByLabelText("Filtrar por situação do plano"),
      { target: { value: "vip" } }
    );
    expect(
      await screen.findByText("Nenhum nutricionista neste filtro")
    ).toBeInTheDocument();
  });

  it("mostra acesso restrito para nutricionista", async () => {
    useAuthStore.setState({ user: nutritionistUser, isAuthenticated: true });

    render(<AdminFinanceiroPage />);

    expect(await screen.findByText("Acesso restrito")).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/admin/financeiro"),
      expect.anything()
    );
  });

  it("mostra o erro e permite tentar novamente quando a API falha", async () => {
    apiMock.apiRequest.mockRejectedValueOnce(new Error("falha de rede"));

    render(<AdminFinanceiroPage />);

    expect(
      await screen.findByText(
        "Não foi possível carregar o financeiro da plataforma."
      )
    ).toBeInTheDocument();

    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/admin/financeiro")) return financeiroResponse;
      throw new Error(`URL não mockada: ${url}`);
    });
    fireEvent.click(screen.getByText("Tentar novamente"));

    await waitFor(() => {
      expect(screen.getByTestId("kpi-recebido")).toHaveTextContent("R$ 35,00");
    });
  });
});
