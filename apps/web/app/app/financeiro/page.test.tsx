// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  DespesaRecorrenteRecord,
  EvolucaoMes,
  LancamentoFinanceiroRecord,
  ResumoFinanceiro,
} from "@salgaapp/shared";
import { useHeaderStore } from "../../../stores/header-store";
import FinancePage from "./page";
import { baixarArquivo, baixarBlob } from "./financeiro-utils";
import { gerarExtratoPdf, gerarReciboPdf } from "./recibo-pdf";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

// A confirmação dupla em persona é testada em lib/persona.test.ts; aqui
// ela resolve sempre (fora de persona, a função real já resolve).
vi.mock("../../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

vi.mock("./recibo-pdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./recibo-pdf")>()),
  gerarReciboPdf: vi.fn(async () => new Blob(["pdf"], { type: "application/pdf" })),
  gerarExtratoPdf: vi.fn(async () => new Blob(["pdf"], { type: "application/pdf" })),
}));

// O QR code real é testado em lib/recibo-verificavel.test.ts; aqui a
// montagem da verificação é um dublê determinístico.
vi.mock("../../../lib/recibo-verificavel", () => ({
  montarVerificacaoRecibo: vi.fn(async (codigo: string) => ({
    codigo,
    url: `https://app.exemplo.com.br/verificar-recibo/?codigo=${codigo}`,
    qrDataUrl: "data:image/png;base64,AAAA",
  })),
}));

vi.mock("./financeiro-utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./financeiro-utils")>()),
  baixarArquivo: vi.fn(),
  baixarBlob: vi.fn(),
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
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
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
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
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
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
  }),
  lancamento({
    id: "lancamento-4",
    tipo: "despesa",
    descricao: "Aluguel do consultório",
    valor: 120,
    data: "2026-12-03",
    dataVencimento: "2026-12-03",
    categoria: "Aluguel",
    formaPagamento: "pix",
    status: "pago",
    pacienteId: null,
    pacienteNome: null,
    agendamentoId: null,
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
  }),
];

const evolucao: EvolucaoMes[] = [
  { mes: "2026-11", receitas: 100, despesas: 50 },
  { mes: "2026-12", receitas: 220, despesas: 120 },
];

const recorrencias: DespesaRecorrenteRecord[] = [
  {
    id: "recorrencia-1",
    nutricionistaId: "owner-id",
    descricao: "Aluguel do consultório",
    valor: 1500,
    categoria: "Aluguel",
    formaPagamento: null,
    diaVencimento: 10,
    ativa: true,
    criadoEm: new Date("2026-11-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-11-01T10:00:00.000Z"),
  },
  {
    id: "recorrencia-2",
    nutricionistaId: "owner-id",
    descricao: "Software de agenda",
    valor: 89,
    categoria: "Software",
    formaPagamento: "cartao_credito",
    diaVencimento: 5,
    ativa: false,
    criadoEm: new Date("2026-11-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-11-01T10:00:00.000Z"),
  },
];

function setupApi() {
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url.endsWith("/recibo")) {
      return {
        lancamento: {
          ...entries[0],
          codigoVerificadorRecibo: "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
        },
      };
    }
    if (url.startsWith("/finance/entries")) return { lancamentos: entries };
    if (url.startsWith("/finance/summary")) return { resumo };
    if (url.startsWith("/finance/evolution")) return { evolucao };
    if (url.startsWith("/finance/recurring")) return { recorrencias };
    if (url === "/me") {
      return { nutricionista: { nome: "Ana Nutri", prefixoNome: "dra", crn: "123456" } };
    }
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
    // "Aluguel do consultório" aparece no lançamento e na recorrência.
    expect(screen.getAllByText("Aluguel do consultório")).toHaveLength(2);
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

  it("registra a NFS-e opcional na edição da receita", async () => {
    await renderPage();

    fireEvent.click(
      screen.getByLabelText("Editar lançamento de Maria Silva"),
    );
    fireEvent.change(screen.getByLabelText(/NFS-e nº/), {
      target: { value: "000123" },
    });
    fireEvent.change(screen.getByLabelText(/Link da NFS-e/), {
      target: { value: "https://nfse.exemplo.gov.br/consulta/000123" },
    });
    fireEvent.click(screen.getByText("Salvar alterações"));

    await waitFor(() => {
      const patch = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === "/finance/entries/lancamento-1" &&
          call[1]?.method === "PATCH",
      );
      expect(patch?.[1].data).toMatchObject({
        nfseNumero: "000123",
        nfseUrl: "https://nfse.exemplo.gov.br/consulta/000123",
      });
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

  it("mostra o gráfico de evolução da receita dos últimos meses", async () => {
    await renderPage();

    expect(
      screen.getByRole("heading", { name: "Evolução da receita" }),
    ).toBeInTheDocument();
    expect(screen.getByText("nov/26")).toBeInTheDocument();
    expect(screen.getByText("dez/26")).toBeInTheDocument();
    expect(screen.getByText("Receitas")).toBeInTheDocument();
    expect(screen.getByText("Despesas")).toBeInTheDocument();
  });

  it("mostra o botão de recibo só nas receitas pagas e gera o PDF", async () => {
    await renderPage();

    expect(
      screen.getByLabelText("Recibo de Maria Silva"),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Recibo de João Santos"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Recibo de Ana Souza"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Recibo de Maria Silva"));

    await waitFor(() => {
      expect(gerarReciboPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "lancamento-1",
          codigoVerificadorRecibo: "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
        }),
        { nome: "Ana Nutri", prefixoNome: "dra", crn: "123456" },
        expect.objectContaining({
          codigo: "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
        }),
      );
    });
    // A emissão garante o código na API antes de gerar o PDF.
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/finance/entries/lancamento-1/recibo",
      expect.objectContaining({ method: "POST" }),
    );
    expect(baixarBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      "recibo-lancamen.pdf",
    );
  });

  it("exibe tooltip explicando o botão de recibo ao passar o mouse", async () => {
    await renderPage();

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    const button = screen.getByLabelText("Recibo de Maria Silva");
    fireEvent.mouseEnter(button.parentElement as HTMLElement);

    expect(
      await screen.findByRole("tooltip", { name: "Baixar recibo em PDF" }),
    ).toBeInTheDocument();
  });

  it("exporta o mês filtrado em CSV", async () => {
    await renderPage();

    fireEvent.click(screen.getByText("Exportar"));
    fireEvent.click(screen.getByText("Exportar CSV do mês"));

    expect(baixarArquivo).toHaveBeenCalledWith(
      expect.stringMatching(/^financeiro-\d{4}-\d{2}\.csv$/),
      expect.stringContaining("Maria Silva"),
      "text/csv",
    );
    const csv = vi.mocked(baixarArquivo).mock.calls[0]?.[1] as string;
    expect(csv).toContain(
      "Data;Vencimento;Descrição;Paciente;Categoria;Tipo;Forma de pagamento;Status;Valor (R$)",
    );
  });

  it("exporta o mês filtrado em PDF", async () => {
    await renderPage();

    fireEvent.click(screen.getByText("Exportar"));
    fireEvent.click(screen.getByText("Exportar PDF do mês"));

    await waitFor(() => {
      expect(gerarExtratoPdf).toHaveBeenCalledWith(
        expect.stringMatching(/^\d{4}-\d{2}$/),
        expect.objectContaining({ mes: expect.any(String) }),
        expect.arrayContaining([
          expect.objectContaining({ id: "lancamento-1" }),
        ]),
        { nome: "Ana Nutri", prefixoNome: "dra", crn: "123456" },
      );
    });
    expect(baixarBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      expect.stringMatching(/^extrato-financeiro-\d{4}-\d{2}\.pdf$/),
    );
  });

  it("lista as despesas recorrentes e cria uma nova pelo modal", async () => {
    await renderPage();

    expect(
      screen.getByRole("heading", { name: "Despesas recorrentes" }),
    ).toBeInTheDocument();
    // "Aluguel do consultório" aparece no lançamento e na recorrência.
    expect(screen.getAllByText("Aluguel do consultório")).toHaveLength(2);
    expect(screen.getByText("Software de agenda")).toBeInTheDocument();
    expect(screen.getByText("Pausada")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Nova despesa recorrente"));
    expect(
      screen.getByRole("heading", { name: "Nova despesa recorrente" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Descrição/), {
      target: { value: "Internet do consultório" },
    });
    fireEvent.change(screen.getByLabelText(/Valor mensal/), {
      target: { value: "199.9" },
    });
    fireEvent.change(screen.getByLabelText(/Dia do vencimento/), {
      target: { value: "15" },
    });
    fireEvent.click(screen.getByText("Criar recorrência"));

    await waitFor(() => {
      const post = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === "/finance/recurring" && call[1]?.method === "POST",
      );
      expect(post).toBeDefined();
      expect(post?.[1].data).toMatchObject({
        descricao: "Internet do consultório",
        valor: 199.9,
        diaVencimento: 15,
        categoria: "Aluguel",
      });
    });
  });

  it("pausa e exclui uma despesa recorrente", async () => {
    await renderPage();

    fireEvent.click(
      screen.getByLabelText("Pausar Aluguel do consultório"),
    );

    await waitFor(() => {
      const patch = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === "/finance/recurring/recorrencia-1" &&
          call[1]?.method === "PATCH",
      );
      expect(patch).toBeDefined();
      expect(patch?.[1].data).toEqual({ ativa: false });
    });

    fireEvent.click(
      screen.getByLabelText("Excluir Software de agenda"),
    );
    expect(
      screen.getByText("Excluir despesa recorrente?"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("Excluir recorrência"));

    await waitFor(() => {
      const del = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === "/finance/recurring/recorrencia-2" &&
          call[1]?.method === "DELETE",
      );
      expect(del).toBeDefined();
    });
  });
});
