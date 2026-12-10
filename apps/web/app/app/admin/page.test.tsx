// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  AdminMetricasResponse,
  AdminUsuariosResponse,
  User,
} from "@salgaapp/shared";
import { useAuthStore } from "../../../stores/auth-store";
import AdminPage from "./page";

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
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

const adminUser: User = {
  id: "admin-1",
  nome: "Admin",
  email: "admin@salgaapp.local",
  role: "ADMINISTRADOR",
  crn: null,
  avatarUrl: null,
  logoPath: null,
};

const nutritionistUser: User = {
  id: "nutri-1",
  nome: "Ana Souza",
  email: "ana@example.com",
  role: "NUTRICIONISTA",
  crn: "CRN-123",
  avatarUrl: null,
  logoPath: null,
};

const metricasResponse: AdminMetricasResponse = {
  metricas: {
    totalUsuarios: 3,
    usuariosAtivos: 1,
    novosNoMes: 2,
    inadimplentes: {
      total: 1,
      usuarios: [
        {
          id: "nutri-2",
          nome: "Bruno",
          email: "bruno@example.com",
          planoNome: "Único",
          renovacaoEm: "2026-12-20T00:00:00.000Z",
        },
      ],
    },
    porPlano: [
      { planoId: "unico", planoNome: "Único", total: 1 },
      { planoId: "unico", planoNome: "Único", total: 1 },
    ],
    porStatus: [
      { status: "sem_plano", total: 1 },
      { status: "ativa", total: 1 },
      { status: "inadimplente", total: 1 },
      { status: "cancelada", total: 0 },
      { status: "teste", total: 0 },
    ],
    canceladosRecentes: [],
  },
};

const usuariosResponse: AdminUsuariosResponse = {
  usuarios: {
    items: [
      {
        id: "admin-1",
        nome: "Admin",
        email: "admin@salgaapp.local",
        crn: null,
        papel: "ADMINISTRADOR",
        criadoEm: "2026-11-01T10:00:00.000Z",
        planoId: null,
        planoNome: null,
        statusPagamento: "sem_plano",
      },
      {
        id: "nutri-1",
        nome: "Ana Souza",
        email: "ana@example.com",
        crn: "CRN-123",
        papel: "NUTRICIONISTA",
        criadoEm: "2026-12-01T10:00:00.000Z",
        planoId: "unico",
        planoNome: "Único",
        statusPagamento: "ativa",
      },
      {
        id: "nutri-2",
        nome: "Bruno",
        email: "bruno@example.com",
        crn: null,
        papel: "NUTRICIONISTA",
        criadoEm: "2026-12-05T10:00:00.000Z",
        planoId: "unico",
        planoNome: "Único",
        statusPagamento: "inadimplente",
      },
    ],
    page: 1,
    pageSize: 20,
    total: 3,
  },
};

const avisosResponse = {
  avisos: {
    items: [
      {
        loteId: "lote-1",
        titulo: "Manutenção programada",
        mensagem: "Sistema fora do ar no sábado.",
        criadoEm: "2026-12-09T12:00:00.000Z",
        total: 2,
        lidas: 1,
        destinatarios: [
          { nutricionistaId: "nutri-1", nome: "Ana Souza", lida: true },
          { nutricionistaId: "nutri-2", nome: "Bruno", lida: false },
        ],
      },
    ],
    page: 1,
    pageSize: 20,
    total: 1,
  },
};

function renderPage() {
  return render(<AdminPage />);
}

describe("AdminPage — admin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(
      async (path: string, config?: { method?: string }) => {
        if (path === "/me") return { nutricionista: adminUser };
        if (path === "/admin/metricas") return metricasResponse;
        if (path === "/admin/usuarios") return usuariosResponse;
        if (path.startsWith("/admin/usuarios/")) {
          return {
            usuario: {
              ...usuariosResponse.usuarios.items[1],
              papel: "ADMINISTRADOR",
            },
          };
        }
        if (path === "/admin/notificacoes") {
          if (config?.method === "POST") {
            return {
              aviso: {
                loteId: "lote-2",
                titulo: "Manutenção programada",
                mensagem: "Sistema fora do ar no sábado.",
                total: 2,
              },
            };
          }
          return avisosResponse;
        }
        if (path === "/admin/email/status") return { configurado: false };
        throw new Error(`rota não mockada: ${path}`);
      }
    );
  });

  it("exibe as métricas e a tabela de usuários", async () => {
    renderPage();

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios",
        expect.objectContaining({
          params: expect.objectContaining({ page: 1, pageSize: 20 }),
        })
      )
    );

    expect(screen.getByText("Administração")).toBeInTheDocument();
    expect(screen.getByText("Total de usuários")).toBeInTheDocument();
    expect(screen.getByText("3", { selector: "div" })).toBeInTheDocument();
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    // "Único" aparece no detalhamento por plano e nas duas linhas da tabela.
    expect(screen.getAllByText("Único")).toHaveLength(3);
    expect(screen.getAllByText("Inadimplente")).toHaveLength(2);
    expect(screen.getAllByText("Bruno")).toHaveLength(2);
    expect(screen.getAllByText("Tornar admin")).toHaveLength(2);
  });

  it("lista os inadimplentes e filtra ao clicar em ver inadimplentes", async () => {
    renderPage();

    await waitFor(() =>
      expect(screen.getAllByText("Bruno").length).toBeGreaterThan(0)
    );

    expect(screen.getAllByText("Inadimplentes")).toHaveLength(2);
    expect(screen.getByText("Ver inadimplentes")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Ver inadimplentes"));

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios",
        expect.objectContaining({
          params: expect.objectContaining({
            statusPagamento: "inadimplente",
          }),
        })
      )
    );
  });

  it("concede administrador em dois cliques", async () => {
    renderPage();

    await waitFor(() =>
      expect(screen.getAllByText("Tornar admin")).toHaveLength(2)
    );

    fireEvent.click(screen.getAllByText("Tornar admin")[0]!);
    expect(screen.getByText("Confirmar?")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Confirmar?"));

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios/nutri-1/papel",
        expect.objectContaining({
          method: "PATCH",
          data: { papel: "ADMINISTRADOR" },
        })
      )
    );
  });

  it("não permite alterar o próprio papel", async () => {
    renderPage();

    await waitFor(() =>
      expect(screen.getByText("Ana Souza")).toBeInTheDocument()
    );

    const selfButton = screen.getByText("Você");
    expect(selfButton).toBeDisabled();
  });

  it("exibe a central de notificações com os avisos enviados", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));

    expect(
      await screen.findByText("Manutenção programada")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Sistema fora do ar no sábado.")
    ).toBeInTheDocument();
    expect(screen.getByText(/09\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/2 destinatários/)).toBeInTheDocument();
    expect(screen.getByText(/1 leu/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enviar aviso" })
    ).toBeInTheDocument();
  });

  it("envia um aviso para todos os nutricionistas", async () => {
    const { toast } = await import("sonner");
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await screen.findByText("Manutenção programada");
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Manutenção programada" },
    });
    fireEvent.change(screen.getByLabelText("Mensagem"), {
      target: { value: "Sistema fora do ar no sábado." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar aviso" }));

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/notificacoes",
        expect.objectContaining({
          method: "POST",
          data: {
            titulo: "Manutenção programada",
            mensagem: "Sistema fora do ar no sábado.",
            destino: { tipo: "todos" },
          },
        })
      )
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Aviso enviado para 2 nutricionistas."
    );
  });

  it("exibe o aviso de e-mail não configurado com o formulário bloqueado", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "E-mail" }));
    expect(
      await screen.findByText(/ainda não está configurado/)
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Assunto")).toBeDisabled();
    expect(screen.getByLabelText("Texto")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Enviar e-mail (em breve)" })
    ).toBeDisabled();
  });

  it("mostra só a aba Usuários por padrão e troca para Notificações e E-mail", async () => {
    renderPage();

    await screen.findByText("Ana Souza");
    // A central carrega, mas fica oculta enquanto a aba não está ativa.
    expect(screen.queryByText("Manutenção programada")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/ainda não está configurado/)
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(
      await screen.findByText("Manutenção programada")
    ).toBeInTheDocument();
    expect(screen.queryByText("Ana Souza")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "E-mail" }));
    expect(
      await screen.findByText(/ainda não está configurado/)
    ).toBeInTheDocument();
    expect(screen.queryByText("Manutenção programada")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Usuários" }));
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
  });

  it("trocar de aba não perde o que foi digitado no formulário de aviso", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await screen.findByText("Manutenção programada");
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Aviso de teste de aba" },
    });

    fireEvent.click(screen.getByRole("button", { name: "E-mail" }));
    await screen.findByText(/ainda não está configurado/);

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    expect(screen.getByLabelText("Título")).toHaveValue(
      "Aviso de teste de aba"
    );
  });

  it("Ver inadimplentes leva para a aba Usuários com o filtro aplicado", async () => {
    renderPage();

    await screen.findByText("Ana Souza");
    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await screen.findByText("Manutenção programada");

    fireEvent.click(screen.getByText("Ver inadimplentes"));

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios",
        expect.objectContaining({
          params: expect.objectContaining({
            statusPagamento: "inadimplente",
          }),
        })
      )
    );
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
    expect(screen.queryByText("Manutenção programada")).not.toBeInTheDocument();
  });
});

describe("AdminPage — não admin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: nutritionistUser, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") return { nutricionista: nutritionistUser };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("mostra acesso restrito e não busca usuários", async () => {
    renderPage();

    await waitFor(() =>
      expect(screen.getByText("Acesso restrito")).toBeInTheDocument()
    );

    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/admin/usuarios",
      expect.anything()
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/admin/metricas",
      expect.anything()
    );
  });
});
