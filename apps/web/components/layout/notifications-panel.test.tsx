// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { NotificationsBell } from "./notifications-panel";

const { apiMock, pushMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  pushMock: vi.fn(),
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

const notificacoesResponse = {
  notificacoes: {
    items: [
      {
        id: "10000000-0000-4000-8000-000000000001",
        nutricionistaId: "owner-id",
        tipo: "pagamento",
        titulo: "Pagamento pendente de Maria Silva",
        mensagem: "Consulta de 09/12/2026 — R$ 150,00 ainda não foi paga.",
        lida: false,
        link: "/app/financeiro",
        agendamentoId: "20000000-0000-4000-8000-000000000001",
        pacienteId: "30000000-0000-4000-8000-000000000001",
        acoes: [],
        remetenteId: null,
        loteId: null,
        criadoEm: "2026-12-09T12:00:00.000Z",
        atualizadoEm: "2026-12-09T12:00:00.000Z",
      },
      {
        id: "10000000-0000-4000-8000-000000000002",
        nutricionistaId: "owner-id",
        tipo: "consulta_vencida",
        titulo: "Consulta com João Santos vencida",
        mensagem: "Consulta de hoje às 09:00 ainda sem desfecho.",
        lida: false,
        link: "/app/agenda",
        agendamentoId: "20000000-0000-4000-8000-000000000002",
        pacienteId: "30000000-0000-4000-8000-000000000002",
        acoes: [
          {
            id: "contato",
            rotulo: "Entrar em contato",
            tipo: "link",
            url: "https://wa.me/5591999999999",
          },
          { id: "concluir", rotulo: "Concluir", tipo: "concluir_consulta" },
          { id: "remarcar", rotulo: "Remarcar", tipo: "link", url: "/app/agenda" },
          { id: "falta", rotulo: "Marcar falta", tipo: "marcar_falta" },
        ],
        remetenteId: null,
        loteId: null,
        criadoEm: "2026-12-09T12:30:00.000Z",
        atualizadoEm: "2026-12-09T12:30:00.000Z",
      },
    ],
    page: 1,
    pageSize: 20,
    total: 2,
    naoLidas: 2,
  },
};

function mockCarregar() {
  apiMock.apiRequest.mockImplementation(async (path: string) => {
    if (path === "/notifications") return notificacoesResponse;
    return {};
  });
}

// Variante com uma notificação já lida — é ela que habilita o
// "Limpar lidas".
const notificacoesComLidaResponse = {
  notificacoes: {
    ...notificacoesResponse.notificacoes,
    items: [
      { ...notificacoesResponse.notificacoes.items[0], lida: true },
      notificacoesResponse.notificacoes.items[1],
    ],
    naoLidas: 1,
  },
};

function mockCarregarComLida() {
  apiMock.apiRequest.mockImplementation(async (path: string) => {
    if (path === "/notifications") return notificacoesComLidaResponse;
    return {};
  });
}

function renderBell() {
  return render(<NotificationsBell />);
}

describe("NotificationsBell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCarregar();
    vi.stubGlobal("open", vi.fn());
  });

  it("exibe o sino com o contador de não lidas e o card fechado", async () => {
    renderBell();

    const button = screen.getByRole("button", { name: "Notificações" });
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => {
      expect(
        screen.getByLabelText("2 notificações não lidas")
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" })
    ).not.toBeInTheDocument();
  });

  it("ao clicar no sino abre o card com as notificações da API", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));

    expect(
      screen.getByRole("button", { name: "Notificações" })
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      await screen.findByText("Pagamento pendente de Maria Silva")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Consulta com João Santos vencida")
    ).toBeInTheDocument();
  });

  it("mostra o estado vazio quando não há notificações", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/notifications") {
        return {
          notificacoes: {
            items: [],
            page: 1,
            pageSize: 20,
            total: 0,
            naoLidas: 0,
          },
        };
      }
      return {};
    });
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(
      await screen.findByText("Nenhuma notificação por aqui.")
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/notificações não lidas/)
    ).not.toBeInTheDocument();
  });

  it("mostra erro com botão de tentar novamente quando a API falha", async () => {
    apiMock.apiRequest.mockRejectedValue(new Error("sem conexão"));
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(
      await screen.findByText("Não foi possível carregar as notificações.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tentar novamente" })
    ).toBeInTheDocument();
  });

  it("ao clicar novamente no sino fecha o card", async () => {
    renderBell();

    const button = screen.getByRole("button", { name: "Notificações" });
    fireEvent.click(button);
    expect(
      await screen.findByRole("region", { name: "Lista de notificações" })
    ).toBeInTheDocument();

    fireEvent.click(button);
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" })
    ).not.toBeInTheDocument();
  });

  it("ao clicar fora do card fecha o card", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(
      await screen.findByRole("region", { name: "Lista de notificações" })
    ).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" })
    ).not.toBeInTheDocument();
  });

  it("ao pressionar Escape fecha o card", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(
      await screen.findByRole("region", { name: "Lista de notificações" })
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("region", { name: "Lista de notificações" })
    ).not.toBeInTheDocument();
  });

  it("clicar numa notificação marca como lida e navega para o link", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    fireEvent.click(
      await screen.findByText("Pagamento pendente de Maria Silva")
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/notifications/10000000-0000-4000-8000-000000000001/read",
        { method: "PATCH" }
      );
    });
    expect(pushMock).toHaveBeenCalledWith("/app/financeiro");
  });

  it("marcar todas como lidas remove o contador e o botão", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await screen.findByText("Pagamento pendente de Maria Silva");
    fireEvent.click(
      screen.getByRole("button", { name: "Marcar todas como lidas" })
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/notifications/read-all",
        { method: "POST" }
      );
    });
    expect(
      screen.queryByLabelText(/notificações não lidas/)
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Marcar todas como lidas" })
    ).not.toBeInTheDocument();
  });

  it("ação Concluir chama a API de consultas com status concluida", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    fireEvent.click(await screen.findByRole("button", { name: "Concluir" }));

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/appointments/20000000-0000-4000-8000-000000000002",
        { method: "PATCH", data: { status: "concluida" } }
      );
    });
    // Agir resolve a pendência: a notificação é marcada como lida.
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/notifications/10000000-0000-4000-8000-000000000002/read",
      { method: "PATCH" }
    );
  });

  it("ação Marcar falta chama a API de consultas com status falta", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Marcar falta" })
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/appointments/20000000-0000-4000-8000-000000000002",
        { method: "PATCH", data: { status: "falta" } }
      );
    });
  });

  it("ação Remarcar abre a agenda", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remarcar" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/app/agenda");
    });
  });

  it("ação Entrar em contato abre o WhatsApp do paciente", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Entrar em contato" })
    );

    await waitFor(() => {
      expect(window.open).toHaveBeenCalledWith(
        "https://wa.me/5591999999999",
        "_blank",
        "noopener"
      );
    });
  });

  it("a primeira ação é primária (verde) e as demais são secundárias", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    const primaria = await screen.findByRole("button", {
      name: "Entrar em contato",
    });
    const secundaria = screen.getByRole("button", { name: "Concluir" });

    expect(primaria).toHaveClass("bg-[var(--green)]");
    expect(primaria).toHaveClass("text-[var(--on-green)]");
    expect(secundaria).toHaveClass("border");
    expect(secundaria).not.toHaveClass("bg-[var(--green)]");
  });

  it("falha na ação mostra erro inline na notificação", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/notifications") return notificacoesResponse;
      throw new Error("sem conexão");
    });
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    fireEvent.click(await screen.findByRole("button", { name: "Concluir" }));

    expect(
      await screen.findByText(
        "Não foi possível executar a ação. Tente novamente."
      )
    ).toBeInTheDocument();
  });

  it("sem notificações lidas não mostra o botão Limpar lidas", async () => {
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await screen.findByText("Pagamento pendente de Maria Silva");

    expect(
      screen.queryByRole("button", { name: "Limpar lidas" })
    ).not.toBeInTheDocument();
  });

  it("com notificações lidas, dois cliques em Limpar lidas chamam o lote", async () => {
    mockCarregarComLida();
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await screen.findByText("Pagamento pendente de Maria Silva");

    // Primeiro clique só arma a confirmação — nada é apagado.
    fireEvent.click(screen.getByRole("button", { name: "Limpar lidas" }));
    expect(
      screen.getByRole("button", { name: "Confirmar limpeza?" })
    ).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/notifications/clear-read",
      { method: "POST" }
    );

    // Segundo clique confirma e chama o endpoint em lote.
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar limpeza?" })
    );
    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/notifications/clear-read",
        { method: "POST" }
      );
    });
  });

  it("falha ao limpar mostra erro inline no painel", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/notifications") return notificacoesComLidaResponse;
      if (path === "/notifications/clear-read") {
        throw new Error("sem conexão");
      }
      return {};
    });
    renderBell();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Limpar lidas" })
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar limpeza?" })
    );

    expect(
      await screen.findByText(
        "Não foi possível limpar as notificações lidas. Tente novamente."
      )
    ).toBeInTheDocument();
  });
});
