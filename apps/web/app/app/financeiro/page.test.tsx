// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  LancamentoFinanceiroRecord,
  ResumoFinanceiro,
} from "@salgaapp/shared";
import { useHeaderStore } from "../../../stores/header-store";
import FinancePage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

function lancamento(
  overrides: Partial<LancamentoFinanceiroRecord> = {},
): LancamentoFinanceiroRecord {
  return {
    id: "lancamento-1",
    nutricionistaId: "owner-id",
    tipo: "receita",
    descricao: "Consulta",
    valor: 220,
    data: "2026-12-05",
    dataVencimento: "2026-12-05",
    categoria: "Consulta",
    formaPagamento: "pix",
    status: "pago",
    pacienteId: "patient-1",
    pacienteNome: "Maria Silva",
    agendamentoId: "appointment-1",
    criadoEm: new Date("2026-12-05T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-05T10:00:00.000Z"),
    ...overrides,
  };
}

const resumo: ResumoFinanceiro = {
  mes: "2026-12",
  receitas: 220,
  despesas: 120,
  saldo: 100,
  aReceber: 250,
  aReceberQuantidade: 2,
  vencido: 100,
  vencidoQuantidade: 1,
};

const entries = [
  lancamento(),
  lancamento({
    id: "lancamento-2",
    descricao: "Retorno",
    valor: 150,
    data: "2026-12-10",
    dataVencimento: "2026-12-20",
    categoria: "Retorno",
    formaPagamento: "dinheiro",
    status: "pendente",
    pacienteId: "patient-2",
    pacienteNome: "João Santos",
    agendamentoId: "appointment-2",
  }),
  lancamento({
    id: "lancamento-3",
    descricao: "Consulta",
    valor: 100,
    data: "2026-12-01",
    dataVencimento: "2026-12-01",
    categoria: "Consulta",
    formaPagamento: null,
    status: "vencido",
    pacienteId: "patient-3",
    pacienteNome: "Ana Souza",
    agendamentoId: "appointment-3",
  }),
  lancamento({
    id: "lancamento-4",
    tipo: "despesa",
    descricao: "Aluguel do consultório",
    valor: 120,
    data: "2026-12-03",
    dataVencimento: "2026-12-03",
    categoria: "Aluguel",
    formaPagamento: "transferencia",
    status: "pago",
    pacienteId: null,
    pacienteNome: null,
    agendamentoId: null,
  }),
];

function setupApi() {
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url.startsWith("/finance/entries")) return { lancamentos: entries };
    if (url.startsWith("/finance/summary")) return { resumo };
    if (url.startsWith("/patients")) {
      return {
        pacientes: [
          { id: "patient-1", nome: "Maria Silva" },
          { id: "patient-2", nome: "João Santos" },
        ],
      };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  useHeaderStore.getState().reset();
  setupApi();
});

async function renderPage() {
  const utils = render(<FinancePage />);
  await waitFor(() => {
    expect(screen.getByText("Maria Silva")).toBeInTheDocument();
  });
  return utils;
}

function openNewEntryModal() {
  const actions = useHeaderStore.getState().config.actions;
  const { container } = render(<div>{actions}</div>);
  const button = container.querySelector("button");
  if (!button) throw new Error("botão Novo lançamento não encontrado");
  fireEvent.click(button);
}

describe("FinancePage", () => {
  it("mostra os KPIs do mês e os lançamentos", async () => {
    await renderPage();

    expect(screen.getByTestId("kpi-receitas")).toHaveTextContent("R$ 220,00");
    expect(screen.getByTestId("kpi-despesas")).toHaveTextContent("R$ 120,00");
    expect(screen.getByTestId("kpi-saldo")).toHaveTextContent("R$ 100,00");
    expect(screen.getByTestId("kpi-a-receber")).toHaveTextContent("R$ 250,00");
    expect(screen.getByText("João Santos")).toBeInTheDocument();
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByText("Aluguel do consultório")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(5);
  });

  it("filtra por status vencido", async () => {
    await renderPage();

    const filtroVencido = screen
      .getAllByText("Vencido")
      .find((element) => element.tagName === "BUTTON");
    if (!filtroVencido) throw new Error("filtro Vencido não encontrado");
    fireEvent.click(filtroVencido);

    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.queryByText("Maria Silva")).not.toBeInTheDocument();
    expect(screen.queryByText("João Santos")).not.toBeInTheDocument();
  });

  it("busca por paciente", async () => {
    await renderPage();

    fireEvent.change(screen.getByLabelText(/Buscar por paciente/), {
      target: { value: "joão" },
    });

    expect(screen.getByText("João Santos")).toBeInTheDocument();
    expect(screen.queryByText("Maria Silva")).not.toBeInTheDocument();
  });

  it("cria um lançamento manual pelo modal", async () => {
    await renderPage();
    openNewEntryModal();

    expect(
      screen.getByRole("heading", { name: "Novo lançamento" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Descrição/), {
      target: { value: "Aluguel do consultório" },
    });
    fireEvent.change(screen.getByLabelText(/Valor \(R\$\)/), {
      target: { value: "1500" },
    });
    fireEvent.change(screen.getByLabelText(/Tipo/), {
      target: { value: "despesa" },
    });
    fireEvent.click(screen.getByText("Adicionar lançamento"));

    await waitFor(() => {
      const post = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === "/finance/entries" && call[1]?.method === "POST",
      );
      expect(post).toBeDefined();
      expect(post?.[1].data).toMatchObject({
        tipo: "despesa",
        descricao: "Aluguel do consultório",
        valor: 1500,
        categoria: "Consulta",
      });
    });
  });

  it("dá baixa marcando como pago", async () => {
    await renderPage();

    const buttons = screen.getAllByText("Marcar pago");
    fireEvent.click(buttons[0]!);

    await waitFor(() => {
      const patch = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === "/finance/entries/lancamento-2" &&
          call[1]?.method === "PATCH",
      );
      expect(patch).toBeDefined();
      expect(patch?.[1].data).toEqual({ status: "pago" });
    });
  });

  it("edita um lançamento pelo modal", async () => {
    await renderPage();

    fireEvent.click(
      screen.getByLabelText("Editar lançamento de Maria Silva"),
    );

    expect(
      screen.getByRole("heading", { name: "Editar lançamento" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Descrição/)).toHaveValue("Consulta");

    fireEvent.change(screen.getByLabelText(/Valor \(R\$\)/), {
      target: { value: "250" },
    });
    fireEvent.click(screen.getByText("Salvar alterações"));

    await waitFor(() => {
      const patch = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === "/finance/entries/lancamento-1" &&
          call[1]?.method === "PATCH",
      );
      expect(patch).toBeDefined();
      expect(patch?.[1].data).toMatchObject({ valor: 250 });
    });
  });

  it("exclui um lançamento após confirmar", async () => {
    await renderPage();

    fireEvent.click(
      screen.getByLabelText("Excluir lançamento de Maria Silva"),
    );
    expect(screen.getByText("Excluir lançamento?")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Excluir lançamento"));

    await waitFor(() => {
      const del = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === "/finance/entries/lancamento-1" &&
          call[1]?.method === "DELETE",
      );
      expect(del).toBeDefined();
    });
  });
});
