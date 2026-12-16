// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { User } from "@salgaapp/shared";
import { toast } from "sonner";
import { useAuthStore } from "../../stores/auth-store";
import { SIDEBAR_STORAGE_KEY, useSidebarStore } from "../../stores/sidebar-store";
import { SideBar } from "./sidebar";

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

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn() },
}));

const subscriptionState = vi.hoisted(() => ({
  status: "ativa",
  shouldFail: false,
}));

const user: User = {
  id: "nutri-1",
  nome: "Ana Souza",
  prefixoNome: null,
  email: "ana@example.com",
  role: "NUTRICIONISTA",
  crn: "CRN-123",
  avatarUrl: null,
  logoPath: null,
};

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

function renderSidebar() {
  return render(<SideBar open={false} onClose={() => {}} />);
}

/** Responde /me/subscription conforme subscriptionState e { status: "ok" } nas demais rotas. */
function mockSubscriptionApi() {
  apiMock.apiRequest.mockImplementation(async (path: string) => {
    if (path === "/me/subscription") {
      if (subscriptionState.shouldFail) throw new Error("falha de rede");
      return {
        assinatura: {
          planoId: null,
          planoNome: null,
          status: subscriptionState.status,
          tipoPlano: null,
          inicioEm: null,
          renovacaoEm: null,
          cancelamentoAgendado: false,
          cobrancaConfigurada: false,
          trialInicioEm: null,
          trialFimEm: null,
          testeExpirado: false,
          proximaFormaPagamento: null,
          proximaCobranca: null,
          cobrancas: [],
        },
        planos: [],
      };
    }
    return { status: "ok" };
  });
}

async function waitForSubscriptionFetch() {
  await waitFor(() =>
    expect(
      apiMock.apiRequest.mock.calls.some(([path]) => path === "/me/subscription"),
    ).toBe(true),
  );
}

function logoutCalls() {
  return apiMock.apiRequest.mock.calls.filter(
    ([path]) => path === "/auth/logout",
  );
}

describe("SideBar — logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscriptionState.status = "ativa";
    subscriptionState.shouldFail = false;
    mockSubscriptionApi();
    useAuthStore.setState({ user, isAuthenticated: true });
  });

  it("exibe o botão Sair", () => {
    renderSidebar();
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
  });

  it("ao clicar em Sair chama POST /auth/logout, limpa a store e redireciona para /login", async () => {
    renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(logoutCalls()).toHaveLength(1));
    expect(apiMock.apiRequest).toHaveBeenCalledWith("/auth/logout", {
      method: "POST",
      data: {},
    });
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/login"));
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("limpa a store e redireciona mesmo quando a API falha", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/logout") throw new Error("falha de rede");
      if (path === "/me/subscription") return { assinatura: { status: "ativa" }, planos: [] };
      return { status: "ok" };
    });
    renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(logoutCalls()).toHaveLength(1));
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/login"));
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});

describe("SideBar — Auditoria (admin)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscriptionState.status = "ativa";
    subscriptionState.shouldFail = false;
    mockSubscriptionApi();
  });

  it("exibe o item Auditoria para administrador", () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();

    expect(
      screen.getByRole("button", { name: "Auditoria" })
    ).toBeInTheDocument();
  });

  it("exibe o item Administração para administrador", () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();

    expect(
      screen.getByRole("button", { name: "Administração" })
    ).toBeInTheDocument();
  });

  it("não exibe o item Auditoria para nutricionista comum", () => {
    useAuthStore.setState({ user, isAuthenticated: true });
    renderSidebar();

    expect(
      screen.queryByRole("button", { name: "Auditoria" })
    ).not.toBeInTheDocument();
  });

  it("não exibe o item Administração para nutricionista comum", () => {
    useAuthStore.setState({ user, isAuthenticated: true });
    renderSidebar();

    expect(
      screen.queryByRole("button", { name: "Administração" })
    ).not.toBeInTheDocument();
  });

  it("mostra o papel Administrador no rodapé para admin", () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();

    expect(screen.getByText("Administrador")).toBeInTheDocument();
  });

  it("mostra Nutricionista clínico no rodapé para nutricionista comum", () => {
    useAuthStore.setState({ user, isAuthenticated: true });
    renderSidebar();

    expect(screen.getByText("Nutricionista clínico")).toBeInTheDocument();
  });
});

describe("SideBar — rolagem e selo da Agenda", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscriptionState.status = "ativa";
    subscriptionState.shouldFail = false;
    mockSubscriptionApi();
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
  });

  it("envolve a navegação numa região rolável (.sidebar-nav)", () => {
    const { container } = renderSidebar();
    const nav = container.querySelector(".sidebar-nav");
    expect(nav).not.toBeNull();
    expect(
      within(nav as HTMLElement).getByRole("button", { name: "Pacientes" }),
    ).toBeInTheDocument();
  });

  it("não exibe selo com número fixo no item Agenda", () => {
    renderSidebar();
    const agenda = screen.getByRole("button", { name: "Agenda" });
    expect(within(agenda).queryByText("2")).not.toBeInTheDocument();
  });
});

describe("SideBar — categoria ADMINISTRAÇÃO", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscriptionState.status = "ativa";
    subscriptionState.shouldFail = false;
    mockSubscriptionApi();
  });

  it("exibe a categoria ADMINISTRAÇÃO para administrador, com Auditoria e Administração dentro", () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();

    expect(screen.getByText("ADMINISTRAÇÃO")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Auditoria" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Administração" })).toBeInTheDocument();
  });

  it("não exibe a categoria ADMINISTRAÇÃO (nem o título vazio) para nutricionista comum", () => {
    useAuthStore.setState({ user, isAuthenticated: true });
    renderSidebar();

    expect(screen.queryByText("ADMINISTRAÇÃO")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Auditoria" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Administração" })).not.toBeInTheDocument();
  });

  it("mantém Financeiro e Relatórios na categoria GESTÃO para os dois papéis", () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();
    expect(screen.getByText("GESTÃO")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Financeiro" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Relatórios" })).toBeInTheDocument();
  });

  it("leva o admin às telas exclusivas de financeiro e relatórios", () => {
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Financeiro" }));
    expect(routerMock.push).toHaveBeenCalledWith("/app/admin/financeiro");

    fireEvent.click(screen.getByRole("button", { name: "Relatórios" }));
    expect(routerMock.push).toHaveBeenCalledWith("/app/admin/relatorios");
  });

  it("leva o nutricionista às telas do consultório", () => {
    useAuthStore.setState({ user, isAuthenticated: true });
    renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Financeiro" }));
    expect(routerMock.push).toHaveBeenCalledWith("/app/financeiro");

    fireEvent.click(screen.getByRole("button", { name: "Relatórios" }));
    expect(routerMock.push).toHaveBeenCalledWith("/app/relatorios");
  });
});

describe("SideBar — card de pagamento da assinatura", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscriptionState.status = "ativa";
    subscriptionState.shouldFail = false;
    mockSubscriptionApi();
    useAuthStore.setState({ user, isAuthenticated: true });
  });

  it("não exibe o card com assinatura ativa", async () => {
    renderSidebar();
    await waitForSubscriptionFetch();
    expect(
      screen.queryByText("Pagamentos em atraso!"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Sem plano ativo")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Ir para a área de pagamentos" }),
    ).not.toBeInTheDocument();
  });

  it("exibe o card com assinatura inadimplente e o link leva à aba Plano das Configurações", async () => {
    subscriptionState.status = "inadimplente";
    renderSidebar();

    expect(
      await screen.findByText("Pagamentos em atraso!"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Ir para a área de pagamentos" }),
    );
    expect(routerMock.push).toHaveBeenCalledWith(
      "/app/configuracoes?aba=Plano",
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("exibe o card sem plano ativo, com texto próprio", async () => {
    subscriptionState.status = "sem_plano";
    renderSidebar();

    expect(await screen.findByText("Sem plano ativo")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Ir para a área de pagamentos" }),
    );
    expect(routerMock.push).toHaveBeenCalledWith(
      "/app/configuracoes?aba=Plano",
    );
  });

  it("ocultar esconde o card até remontar (próximo login)", async () => {
    subscriptionState.status = "inadimplente";
    const { unmount } = renderSidebar();

    expect(
      await screen.findByText("Pagamentos em atraso!"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Ocultar aviso de pagamento" }),
    );
    expect(
      screen.queryByText("Pagamentos em atraso!"),
    ).not.toBeInTheDocument();

    unmount();
    renderSidebar();
    expect(
      await screen.findByText("Pagamentos em atraso!"),
    ).toBeInTheDocument();
  });

  it("não exibe o card quando a assinatura não carrega", async () => {
    subscriptionState.shouldFail = true;
    renderSidebar();
    await waitForSubscriptionFetch();
    expect(
      screen.queryByText("Pagamentos em atraso!"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Ir para a área de pagamentos" }),
    ).not.toBeInTheDocument();
  });

  it("não exibe o card para administrador mesmo com assinatura inadimplente, e nem busca o status", async () => {
    subscriptionState.status = "inadimplente";
    useAuthStore.setState({ user: adminUser, isAuthenticated: true });
    renderSidebar();

    // Sem busca de /me/subscription para admin: aguarda um ciclo para
    // garantir que nenhum efeito tardio dispare a chamada.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      apiMock.apiRequest.mock.calls.some(([path]) => path === "/me/subscription"),
    ).toBe(false);
    expect(
      screen.queryByText("Pagamentos em atraso!"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Ir para a área de pagamentos" }),
    ).not.toBeInTheDocument();
  });
});

describe("SideBar — prefixo do nome", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSubscriptionApi();
  });

  it("mostra Dra. antes do nome quando o prefixo é dra", () => {
    useAuthStore.setState({
      user: { ...user, prefixoNome: "dra" as const },
      isAuthenticated: true,
    });
    renderSidebar();
    expect(screen.getByText("Dra. Ana Souza")).toBeInTheDocument();
  });

  it("não duplica quando o nome já começa com o prefixo escrito", () => {
    useAuthStore.setState({
      user: { ...user, nome: "Dra. Ana Souza", prefixoNome: "dra" as const },
      isAuthenticated: true,
    });
    renderSidebar();
    expect(screen.getByText("Dra. Ana Souza")).toBeInTheDocument();
    expect(screen.queryByText("Dra. Dra. Ana Souza")).not.toBeInTheDocument();
  });
});

describe("SideBar — recolhível (só ícones)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscriptionState.status = "ativa";
    subscriptionState.shouldFail = false;
    mockSubscriptionApi();
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-sidebar");
    useSidebarStore.setState({ recolhida: false });
    useAuthStore.setState({ user, isAuthenticated: true });
  });

  afterEach(() => {
    useSidebarStore.setState({ recolhida: false });
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-sidebar");
  });

  it("botão Recolher menu recolhe, persiste a preferência e vira Expandir", () => {
    renderSidebar();
    const recolher = screen.getByRole("button", {
      name: "Recolher menu lateral",
    });
    expect(recolher).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(recolher);

    expect(useSidebarStore.getState().recolhida).toBe(true);
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe(
      "recolhida",
    );
    expect(document.documentElement.getAttribute("data-sidebar")).toBe(
      "recolhida",
    );
    expect(
      screen.getByRole("button", { name: "Expandir menu lateral" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("recolhida, os itens mantêm o nome acessível (aria-label) e o ativo tem aria-current", () => {
    useSidebarStore.setState({ recolhida: true });
    renderSidebar();

    expect(
      screen.getByRole("button", { name: "Pacientes" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Configurações" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
    // usePathname mockado em /app/dashboard.
    expect(
      screen.getByRole("button", { name: "Visão geral" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("button", { name: "Pacientes" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("recolhida, o foco por teclado num ícone mostra o tooltip com o nome da seção", () => {
    useSidebarStore.setState({ recolhida: true });
    const { container } = renderSidebar();

    fireEvent.focus(screen.getByRole("button", { name: "Pacientes" }));

    const tooltip = container.querySelector('[role="tooltip"]');
    expect(tooltip).not.toBeNull();
    expect(tooltip).toHaveTextContent("Pacientes");
  });

  it("expandida, focar um item não mostra tooltip (o rótulo já está visível)", () => {
    const { container } = renderSidebar();

    fireEvent.focus(screen.getByRole("button", { name: "Pacientes" }));

    expect(container.querySelector('[role="tooltip"]')).toBeNull();
  });

  it("recolhida, o aviso de pagamento vira ícone que leva à área de pagamentos", async () => {
    subscriptionState.status = "inadimplente";
    useSidebarStore.setState({ recolhida: true });
    const { container } = renderSidebar();

    const icone = await screen.findByRole("button", {
      name: "Pagamentos em atraso! Ir para a área de pagamentos",
    });
    expect(container.querySelector(".sidebar-aviso-icone")).not.toBeNull();
    fireEvent.click(icone);
    expect(routerMock.push).toHaveBeenCalledWith(
      "/app/configuracoes?aba=Plano",
    );
  });
});
