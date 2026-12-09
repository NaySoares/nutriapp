// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { NotificationsBell } from "./notifications-panel";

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

const FALTA_ID = "11111111-1111-4111-8111-111111111111";
const PAGAMENTO_ID = "22222222-2222-4222-8222-222222222222";

function duasHorasAtras(): string {
  return new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
}

function listaComDuas() {
  return {
    notificacoes: {
      items: [
        {
          id: FALTA_ID,
          nutricionistaId: "00000000-0000-4000-8000-000000000001",
          tipo: "falta",
          titulo: "Rafael Almeida faltou à consulta",
          mensagem: "Consulta de 09/12/2026 às 14:00 não foi realizada.",
          lida: false,
          link: "/app/agenda",
          agendamentoId: "33333333-3333-4333-8333-333333333333",
          pacienteId: "44444444-4444-4444-8444-444444444444",
          criadoEm: duasHorasAtras(),
          atualizadoEm: duasHorasAtras(),
        },
        {
          id: PAGAMENTO_ID,
          nutricionistaId: "00000000-0000-4000-8000-000000000001",
          tipo: "pagamento",
          titulo: "Pagamento pendente de Marcos Pereira",
          mensagem: "Consulta de 05/12/2026 — R$ 150,00 ainda não foi paga.",
          lida: true,
          link: "/app/financeiro",
          agendamentoId: "55555555-5555-4555-8555-555555555555",
          pacienteId: "66666666-6666-4666-8666-666666666666",
          criadoEm: duasHorasAtras(),
          atualizadoEm: duasHorasAtras(),
        },
      ],
      page: 1,
      pageSize: 20,
      total: 2,
      naoLidas: 1,
    },
  };
}

function listaVazia() {
  return {
    notificacoes: { items: [], page: 1, pageSize: 20, total: 0, naoLidas: 0 },
  };
}

function mockApi(listagem: unknown) {
  apiMock.apiRequest.mockImplementation(async (path: string) => {
    if (path === "/notifications") return listagem;
    if (path === "/notifications/read-all") return { atualizadas: 1 };
    if (path.endsWith("/read")) return { notificacao: {} };
    throw new Error(`chamada inesperada: ${path}`);
  });
}

function renderBell() {
  return render(<NotificationsBell />);
}

describe("NotificationsBell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi(listaComDuas());
  });

  it("exibe o sino com o contador de não lidas da API e o card fechado", async () => {
    renderBell();

    await waitFor(() =>
      expect(
        screen.getByLabelText("1 notificações não lidas")
      ).toBeInTheDocument()
    );
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" })
    ).not.toBeInTheDocument();
    expect(apiMock.apiRequest).toHaveBeenCalledWith("/notifications", {
      schema: expect.anything(),
    });
  });

  it("ao clicar no sino abre o card com as notificações da API", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));

    await waitFor(() =>
      expect(
        screen.getByText("Rafael Almeida faltou à consulta")
      ).toBeInTheDocument()
    );
    expect(
      screen.getByText("Pagamento pendente de Marcos Pereira")
    ).toBeInTheDocument();
    expect(screen.getAllByText("há 2 horas")).toHaveLength(2);
  });

  it("ao clicar novamente no sino fecha o card", async () => {
    renderBell();

    const button = screen.getByRole("button", { name: "Notificações" });
    fireEvent.click(button);
    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Lista de notificações" })
      ).toBeInTheDocument()
    );

    fireEvent.click(button);
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" })
    ).not.toBeInTheDocument();
  });

  it("ao clicar fora do card fecha o card", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Lista de notificações" })
      ).toBeInTheDocument()
    );

    fireEvent.mouseDown(document.body);
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" })
    ).not.toBeInTheDocument();
  });

  it("ao pressionar Escape fecha o card", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Lista de notificações" })
      ).toBeInTheDocument()
    );

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" })
    ).not.toBeInTheDocument();
  });

  it("marcar todas como lidas chama a API e remove o contador e o botão", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Marcar todas como lidas" })
      ).toBeInTheDocument()
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Marcar todas como lidas" })
    );

    await waitFor(() =>
      expect(
        screen.queryByLabelText(/notificações não lidas/)
      ).not.toBeInTheDocument()
    );
    expect(
      screen.queryByRole("button", { name: "Marcar todas como lidas" })
    ).not.toBeInTheDocument();
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/notifications/read-all",
      { method: "POST" }
    );
  });

  it("clicar numa notificação marca como lida e abre a tela relacionada", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await waitFor(() =>
      expect(
        screen.getByText("Rafael Almeida faltou à consulta")
      ).toBeInTheDocument()
    );

    fireEvent.click(screen.getByText("Rafael Almeida faltou à consulta"));

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        `/notifications/${FALTA_ID}/read`,
        { method: "PATCH" }
      )
    );
    expect(routerMock.push).toHaveBeenCalledWith("/app/agenda");
  });

  it("sem notificações mostra o estado vazio", async () => {
    mockApi(listaVazia());
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));

    await waitFor(() =>
      expect(
        screen.getByText("Nenhuma notificação por aqui.")
      ).toBeInTheDocument()
    );
    expect(
      screen.queryByLabelText(/notificações não lidas/)
    ).not.toBeInTheDocument();
  });

  it("quando a API falha mostra o erro e o tentar novamente recarrega", async () => {
    let falhar = true;
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/notifications") {
        if (falhar) throw new Error("fora do ar");
        return listaComDuas();
      }
      throw new Error(`chamada inesperada: ${path}`);
    });
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));

    await waitFor(() =>
      expect(
        screen.getByText("Não foi possível carregar as notificações.")
      ).toBeInTheDocument()
    );

    falhar = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    await waitFor(() =>
      expect(
        screen.getByText("Rafael Almeida faltou à consulta")
      ).toBeInTheDocument()
    );
  });
});
