// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  AdminMetricasResponse,
  AdminUsuariosResponse,
  User,
} from "@salgaapp/shared";
import { useAuthStore } from "../../../stores/auth-store";
import { usePersonaStore } from "../../../stores/persona-store";
import AdminPage from "./page";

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
        bloqueado: false,
        bloqueioMotivo: null,
        cancelamentoMotivo: null,
        deveTrocarSenha: false,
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
        bloqueado: false,
        bloqueioMotivo: null,
        cancelamentoMotivo: null,
        deveTrocarSenha: false,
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
        bloqueado: false,
        bloqueioMotivo: null,
        cancelamentoMotivo: null,
        deveTrocarSenha: false,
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
        todosReceberam: false,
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
    window.localStorage.clear();
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    usePersonaStore.setState({ persona: null });
    apiMock.apiRequest.mockImplementation(
      async (
        path: string,
        config?: { method?: string; data?: { senhaPadrao?: string } }
      ) => {
        if (path === "/admin/configuracoes/senha-padrao") {
          if (config?.method === "PATCH") {
            return {
              senhaPadrao: config.data?.senhaPadrao ?? "senha-padrao-123",
            };
          }
          return { senhaPadrao: "senha-padrao-123" };
        }
        if (path === "/me") return { nutricionista: adminUser };
        if (path === "/admin/metricas") return metricasResponse;
        if (path === "/admin/usuarios") return usuariosResponse;
        if (path === "/admin/persona") {
          return {
            persona: {
              nutricionistaId: "nutri-1",
              nome: "Ana Souza",
              email: "ana@example.com",
            },
          };
        }
        if (path.startsWith("/admin/usuarios/")) {
          if (path.endsWith("/senha/reset")) {
            return {
              usuario: {
                ...usuariosResponse.usuarios.items[1],
                deveTrocarSenha: true,
              },
            };
          }
          if (path.endsWith("/assinatura/cancelar")) {
            return {
              usuario: {
                ...usuariosResponse.usuarios.items[1],
                statusPagamento: "cancelada",
                cancelamentoMotivo: "Inadimplência reiterada.",
              },
            };
          }
          if (path.endsWith("/bloquear")) {
            return {
              usuario: {
                ...usuariosResponse.usuarios.items[1],
                bloqueado: true,
                bloqueioMotivo: "Uso indevido da conta.",
              },
            };
          }
          if (path.endsWith("/desbloquear")) {
            return {
              usuario: {
                ...usuariosResponse.usuarios.items[1],
                bloqueado: false,
                bloqueioMotivo: null,
              },
            };
          }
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
        if (
          path.startsWith("/admin/notificacoes/") &&
          config?.method === "DELETE"
        ) {
          return {
            aviso: {
              loteId: "lote-1",
              titulo: "Manutenção programada",
              removidas: 2,
            },
          };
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

  it("exibe a senha padrão e salva a alteração", async () => {
    renderPage();

    const campo = (await screen.findByDisplayValue(
      "senha-padrao-123"
    )) as HTMLInputElement;
    expect(campo.type).toBe("password");
    expect(
      screen.getByText("Senha padrão do reset")
    ).toBeInTheDocument();

    fireEvent.change(campo, { target: { value: "outra-senha-padrao" } });
    fireEvent.click(screen.getByText("Salvar senha padrão"));

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/configuracoes/senha-padrao",
        expect.objectContaining({
          method: "PATCH",
          data: { senhaPadrao: "outra-senha-padrao" },
        })
      )
    );
  });

  it("reseta a senha de um usuário após confirmar no modal", async () => {
    renderPage();

    await waitFor(() =>
      expect(
        screen.getAllByRole("button", { name: "Resetar senha" })
      ).toHaveLength(3)
    );

    // O primeiro botão é o do próprio admin (desabilitado); o segundo é o da Ana.
    fireEvent.click(
      screen.getAllByRole("button", { name: "Resetar senha" })[1]!
    );

    const modal = screen.getByRole("dialog", { name: "Resetar senha" });
    expect(
      within(modal).getByText(/será redefinida para a senha padrão atual/)
    ).toBeInTheDocument();
    expect(within(modal).getByText("senha-padrao-123")).toBeInTheDocument();

    fireEvent.click(
      within(modal).getByRole("button", { name: "Resetar senha" })
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios/nutri-1/senha/reset",
        expect.objectContaining({ method: "POST" })
      )
    );
    await waitFor(() =>
      expect(screen.getByText("Troca de senha pendente")).toBeInTheDocument()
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

  it("exibe a tag Todos receberam quando todos os destinatários receberam", async () => {
    const item = avisosResponse.avisos.items[0]!;
    item.todosReceberam = true;
    item.lidas = 2;
    try {
      renderPage();

      fireEvent.click(screen.getByRole("button", { name: "Notificações" }));

      expect(
        await screen.findByText("Todos receberam")
      ).toBeInTheDocument();
      expect(screen.getByText(/2 leram/)).toBeInTheDocument();
    } finally {
      item.todosReceberam = false;
      item.lidas = 1;
    }
  });

  it("mostra o nome do nutricionista quando o aviso tem um só destinatário", async () => {
    const item = avisosResponse.avisos.items[0]!;
    const original = {
      total: item.total,
      lidas: item.lidas,
      todosReceberam: item.todosReceberam,
      destinatarios: item.destinatarios,
    };
    item.total = 1;
    item.lidas = 1;
    item.todosReceberam = true;
    item.destinatarios = [
      { nutricionistaId: "nutri-1", nome: "Ana Souza", lida: true },
    ];
    try {
      renderPage();

      fireEvent.click(screen.getByRole("button", { name: "Notificações" }));

      expect(
        await screen.findByText(/Para Ana Souza/)
      ).toBeInTheDocument();
      expect(screen.getByText(/1 destinatário/)).toBeInTheDocument();
      expect(screen.getByText("Todos receberam")).toBeInTheDocument();
    } finally {
      item.total = original.total;
      item.lidas = original.lidas;
      item.todosReceberam = original.todosReceberam;
      item.destinatarios = original.destinatarios;
    }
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

  it("exclui um aviso enviado após confirmar no modal", async () => {
    const { toast } = await import("sonner");
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await screen.findByText("Manutenção programada");
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    expect(screen.getByText("Excluir aviso?")).toBeInTheDocument();
    // O "2 destinatários" aparece na lista e no modal.
    expect(screen.getAllByText(/2 destinatários/)).toHaveLength(2);
    expect(
      screen.getByText(/some do sino de todos os destinatários/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/não pode ser desfeita/)
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Excluir aviso" })
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/notificacoes/lote-1",
        expect.objectContaining({ method: "DELETE" })
      )
    );
    expect(toast.success).toHaveBeenCalledWith("Aviso excluído.");
    await waitFor(() =>
      expect(
        screen.queryByText("Manutenção programada")
      ).not.toBeInTheDocument()
    );
  });

  it("voltar no modal de excluir não exclui o aviso", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Notificações" }));
    await screen.findByText("Manutenção programada");
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    expect(screen.getByText("Excluir aviso?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));

    expect(screen.queryByText("Excluir aviso?")).not.toBeInTheDocument();
    expect(screen.getByText("Manutenção programada")).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/admin/notificacoes/lote-1",
      expect.objectContaining({ method: "DELETE" })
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

  it("busca o nutricionista por nome ou e-mail e entra no modo ao escolher uma sugestão", async () => {
    renderPage();

    await screen.findByText("Ana Souza");
    expect(screen.getByText("Modo persona")).toBeInTheDocument();

    const campo = screen.getByPlaceholderText("Busque por nome ou e-mail");
    expect(campo).toBeInTheDocument();
    const entrar = screen.getByRole("button", { name: "Entrar no modo persona" });
    expect(entrar).toBeDisabled();

    fireEvent.change(campo, { target: { value: "Ana" } });

    // A busca vai ao backend (a lista da aba é paginada): casa nome ou
    // e-mail, só nutricionistas.
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios",
        expect.objectContaining({
          params: expect.objectContaining({
            busca: "Ana",
            papel: "NUTRICIONISTA",
          }),
        })
      )
    );

    // O próprio admin nunca é sugestão (não é alvo de persona).
    const sugestao = await screen.findByRole(
      "button",
      { name: "Ana Souza (ana@example.com)" },
      { timeout: 5000 }
    );
    expect(
      screen.queryByRole("button", { name: /Admin \(admin@salgaapp.local\)/ })
    ).not.toBeInTheDocument();

    fireEvent.click(sugestao);
    expect(entrar).not.toBeDisabled();
    fireEvent.click(entrar);

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/persona",
        expect.objectContaining({
          method: "POST",
          data: { nutricionistaId: "nutri-1" },
        })
      )
    );
    expect(
      await screen.findByText(/Você está agindo como/)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ver agenda de Ana Souza" })
    ).toBeInTheDocument();
  });

  it("não habilita o botão sem escolher uma sugestão e limpa o alvo ao editar o texto", async () => {
    renderPage();

    await screen.findByText("Ana Souza");
    const campo = screen.getByPlaceholderText("Busque por nome ou e-mail");
    const entrar = screen.getByRole("button", { name: "Entrar no modo persona" });

    fireEvent.change(campo, { target: { value: "Ana" } });
    await screen.findByRole(
      "button",
      { name: "Ana Souza (ana@example.com)" },
      { timeout: 5000 }
    );
    expect(entrar).toBeDisabled();

    fireEvent.click(
      screen.getByRole("button", { name: "Ana Souza (ana@example.com)" })
    );
    expect(entrar).not.toBeDisabled();

    // Editar o texto depois de selecionar limpa o alvo.
    fireEvent.change(campo, {
      target: { value: "Ana Souza (ana@example.com) " },
    });
    expect(entrar).toBeDisabled();
  });

  it("sai do modo persona e volta para a seleção", async () => {
    usePersonaStore.setState({
      persona: {
        nutricionistaId: "nutri-1",
        nome: "Ana Souza",
        email: "ana@example.com",
      },
    });
    renderPage();

    await screen.findByText(/Você está agindo como/);
    fireEvent.click(
      screen.getByRole("button", { name: "Sair do modo persona" })
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/persona",
        expect.objectContaining({
          method: "DELETE",
          data: { nutricionistaId: "nutri-1" },
        })
      )
    );
    expect(
      await screen.findByRole("button", { name: "Entrar no modo persona" })
    ).toBeInTheDocument();
  });

  it("o botão da agenda leva para a agenda do nutricionista-alvo", async () => {
    usePersonaStore.setState({
      persona: {
        nutricionistaId: "nutri-1",
        nome: "Ana Souza",
        email: "ana@example.com",
      },
    });
    renderPage();

    await screen.findByText(/Você está agindo como/);
    fireEvent.click(
      screen.getByRole("button", { name: "Ver agenda de Ana Souza" })
    );

    expect(routerPushMock).toHaveBeenCalledWith("/app/agenda");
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

describe("AdminPage — cancelar assinatura e bloquear usuário", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    usePersonaStore.setState({ persona: null });
    apiMock.apiRequest.mockImplementation(
      async (path: string, config?: { method?: string }) => {
        if (path === "/me") return { nutricionista: adminUser };
        if (path === "/admin/metricas") return metricasResponse;
        if (path === "/admin/usuarios") return usuariosResponse;
        if (path.endsWith("/assinatura/cancelar")) {
          return {
            usuario: {
              ...usuariosResponse.usuarios.items[1],
              statusPagamento: "cancelada",
              cancelamentoMotivo: "Inadimplência reiterada.",
            },
          };
        }
        if (path.endsWith("/assinatura/vip/revogar")) {
          return {
            usuario: {
              ...usuariosResponse.usuarios.items[1],
              statusPagamento: "cancelada",
              cancelamentoMotivo: "Fim da parceria.",
            },
          };
        }
        if (path.endsWith("/assinatura/vip")) {
          return {
            usuario: {
              ...usuariosResponse.usuarios.items[1],
              statusPagamento: "vip",
            },
          };
        }
        if (path.endsWith("/bloquear")) {
          return {
            usuario: {
              ...usuariosResponse.usuarios.items[1],
              bloqueado: true,
              bloqueioMotivo: "Uso indevido da conta.",
            },
          };
        }
        if (path.endsWith("/desbloquear")) {
          return {
            usuario: {
              ...usuariosResponse.usuarios.items[1],
              bloqueado: false,
              bloqueioMotivo: null,
            },
          };
        }
        if (path === "/admin/notificacoes") return avisosResponse;
        if (path === "/admin/email/status") return { configurado: false };
        throw new Error(`rota não mockada: ${path}`);
      }
    );
  });

  async function abrirAcao(botao: string) {
    renderPage();
    await screen.findByText("Ana Souza");
    // O primeiro botão com o texto pode ser o do próprio admin
    // (desabilitado) — clica no primeiro habilitado (o da Ana).
    const botoes = screen.getAllByText(botao);
    const habilitado = botoes.find(
      (elemento) =>
        elemento.closest("button") &&
        !(elemento.closest("button") as HTMLButtonElement).disabled
    );
    fireEvent.click(habilitado!);
    return screen.getByRole("dialog");
  }

  it("cancela a assinatura com o motivo obrigatório", async () => {
    const dialog = await abrirAcao("Cancelar assinatura");

    expect(
      within(dialog).getByText(/será cancelada no sistema/)
    ).toBeInTheDocument();
    const confirmar = within(dialog).getByRole("button", {
      name: "Cancelar assinatura",
    });
    expect(confirmar).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText("Observações (motivo)"), {
      target: { value: "Inadimplência reiterada." },
    });
    expect(confirmar).not.toBeDisabled();
    fireEvent.click(confirmar);

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios/nutri-1/assinatura/cancelar",
        expect.objectContaining({
          method: "POST",
          data: { observacoes: "Inadimplência reiterada." },
        })
      )
    );
    await waitFor(() =>
      expect(
        screen.getByText("Cancelamento: Inadimplência reiterada.")
      ).toBeInTheDocument()
    );
    // "Cancelada" aparece na <option> do filtro e no selo da linha.
    expect(screen.getAllByText("Cancelada")).toHaveLength(2);
  });

  it("bloqueia com o motivo obrigatório e mostra o motivo na linha", async () => {
    const dialog = await abrirAcao("Bloquear");

    expect(
      within(dialog).getByText(/não consegue mais usar o sistema/)
    ).toBeInTheDocument();
    const confirmar = within(dialog).getByRole("button", {
      name: "Bloquear usuário",
    });
    expect(confirmar).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText("Observações (motivo)"), {
      target: { value: "Uso indevido da conta." },
    });
    fireEvent.click(confirmar);

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios/nutri-1/bloquear",
        expect.objectContaining({
          method: "POST",
          data: { observacoes: "Uso indevido da conta." },
        })
      )
    );
    await waitFor(() =>
      expect(
        screen.getByText("Bloqueado: Uso indevido da conta.")
      ).toBeInTheDocument()
    );
    expect(screen.getAllByText("Bloqueado").length).toBeGreaterThan(0);
  });

  it("cancelar e bloquear são independentes: cancelar não bloqueia", async () => {
    const dialog = await abrirAcao("Cancelar assinatura");
    fireEvent.change(within(dialog).getByLabelText("Observações (motivo)"), {
      target: { value: "Inadimplência reiterada." },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Cancelar assinatura" })
    );

    await waitFor(() =>
      expect(
        screen.getByText("Cancelamento: Inadimplência reiterada.")
      ).toBeInTheDocument()
    );
    expect(screen.queryByText(/Bloqueado:/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Cancelada")).toHaveLength(2);
  });

  it("concede o VIP com o motivo obrigatório", async () => {
    const dialog = await abrirAcao("Conceder VIP");

    expect(
      within(dialog).getByText(/sem cobrança/),
    ).toBeInTheDocument();
    const confirmar = within(dialog).getByRole("button", {
      name: "Conceder VIP",
    });
    expect(confirmar).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText("Observações (motivo)"), {
      target: { value: "Parceira do lançamento." },
    });
    expect(confirmar).not.toBeDisabled();
    fireEvent.click(confirmar);

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios/nutri-1/assinatura/vip",
        expect.objectContaining({
          method: "POST",
          data: { observacoes: "Parceira do lançamento." },
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getAllByText("VIP").length).toBeGreaterThan(0),
    );
  });

  it("revoga o VIP de quem tem VIP", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") return { nutricionista: adminUser };
      if (path === "/admin/metricas") return metricasResponse;
      if (path === "/admin/usuarios") {
        return {
          usuarios: {
            ...usuariosResponse.usuarios,
            items: [
              {
                ...usuariosResponse.usuarios.items[1]!,
                statusPagamento: "vip",
              },
            ],
            total: 1,
          },
        };
      }
      if (path.endsWith("/assinatura/vip/revogar")) {
        return {
          usuario: {
            ...usuariosResponse.usuarios.items[1],
            statusPagamento: "cancelada",
            cancelamentoMotivo: "Fim da parceria.",
          },
        };
      }
      if (path === "/admin/notificacoes") return avisosResponse;
      if (path === "/admin/email/status") return { configurado: false };
      throw new Error(`rota não mockada: ${path}`);
    });

    renderPage();
    await screen.findByText("Ana Souza");
    expect(screen.getByText("VIP")).toBeInTheDocument();
    expect(screen.queryByText("Conceder VIP")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Revogar VIP"));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(/a assinatura fica cancelada/),
    ).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Observações (motivo)"), {
      target: { value: "Fim da parceria." },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Revogar VIP" }),
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios/nutri-1/assinatura/vip/revogar",
        expect.objectContaining({
          method: "POST",
          data: { observacoes: "Fim da parceria." },
        }),
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByText("Cancelamento: Fim da parceria."),
      ).toBeInTheDocument(),
    );
  });

  it("não mostra o botão de cancelar para quem não tem assinatura", async () => {
    renderPage();
    await screen.findByText("Ana Souza");

    // Só Ana (ativa) e Bruno (inadimplente) têm assinatura cancelável;
    // o admin (sem plano) não tem o botão.
    expect(screen.getAllByText("Cancelar assinatura")).toHaveLength(2);
  });

  it("desbloqueia um usuário bloqueado", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") return { nutricionista: adminUser };
      if (path === "/admin/metricas") return metricasResponse;
      if (path === "/admin/usuarios") {
        return {
          usuarios: {
            ...usuariosResponse.usuarios,
            items: [
              {
                ...usuariosResponse.usuarios.items[1]!,
                bloqueado: true,
                bloqueioMotivo: "Uso indevido da conta.",
              },
            ],
            total: 1,
          },
        };
      }
      if (path.endsWith("/desbloquear")) {
        return {
          usuario: {
            ...usuariosResponse.usuarios.items[1],
            bloqueado: false,
            bloqueioMotivo: null,
          },
        };
      }
      if (path === "/admin/notificacoes") return avisosResponse;
      if (path === "/admin/email/status") return { configurado: false };
      throw new Error(`rota não mockada: ${path}`);
    });

    renderPage();
    await screen.findByText("Bloqueado: Uso indevido da conta.");
    expect(screen.getByText("Bloqueado")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Desbloquear"));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Observações (motivo)"), {
      target: { value: "Regularizado." },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Desbloquear usuário" })
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/admin/usuarios/nutri-1/desbloquear",
        expect.objectContaining({
          method: "POST",
          data: { observacoes: "Regularizado." },
        })
      )
    );
    await waitFor(() =>
      expect(
        screen.queryByText("Bloqueado: Uso indevido da conta.")
      ).not.toBeInTheDocument()
    );
  });

  it("Voltar no modal não chama a API", async () => {
    const dialog = await abrirAcao("Bloquear");
    fireEvent.change(within(dialog).getByLabelText("Observações (motivo)"), {
      target: { value: "Uso indevido da conta." },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/bloquear"),
      expect.anything()
    );
  });
});
