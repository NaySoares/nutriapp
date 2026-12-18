// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { User } from "@salgaapp/shared";
import { AuthBoundary } from "./auth-boundary";
import { useAuthStore } from "../stores/auth-store";

const { apiMock, FakeApiError, routerPushMock, routerReplaceMock, pathnameMock } =
  vi.hoisted(() => {
  class FakeApiError extends Error {
    status?: number;
    payload?: unknown;
    constructor(message: string, status?: number, payload?: unknown) {
      super(message);
      this.status = status;
      this.payload = payload;
    }
  }
  return {
    apiMock: { apiRequest: vi.fn() },
    FakeApiError,
    routerPushMock: vi.fn(),
    routerReplaceMock: vi.fn(),
    pathnameMock: { atual: "/app/dashboard" },
  };
});

vi.mock("../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: FakeApiError,
  setSessionExpiredHandler: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: routerReplaceMock, push: routerPushMock }),
  usePathname: () => pathnameMock.atual,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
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

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.getState().clearUser();
});

describe("AuthBoundary", () => {
  it("repõe o usuário logado com GET /me quando o store está vazio (reload)", async () => {
    apiMock.apiRequest.mockResolvedValue({
      nutricionista: user,
      acesso: {
        bloqueado: false,
        assinaturaCancelada: false,
        deveTrocarSenha: false,
        somenteLeitura: false,
      },
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );
    expect(screen.getByText("conteúdo")).toBeInTheDocument();

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me",
        expect.objectContaining({ schema: expect.anything() })
      );
      expect(useAuthStore.getState().user).toEqual(user);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });
  });

  it("não busca /me quando o usuário já está no store", async () => {
    useAuthStore.getState().setUser(user);

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    await waitFor(() => {
      expect(screen.getByText("conteúdo")).toBeInTheDocument();
    });
    // /me não é buscado de novo; só a checagem do consentimento
    // LGPD (/me/termos) roda ao entrar, mesmo com o usuário no store.
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me",
      expect.anything(),
    );
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/me/termos",
      expect.objectContaining({ schema: expect.anything() }),
    );
  });

  it("mostra o modal de consentimento quando o termo está pendente", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/termos") {
        return {
          versaoAtual: "1",
          consentimentoPendente: true,
          aceite: null,
        };
      }
      return {
        nutricionista: user,
        acesso: {
          bloqueado: false,
          assinaturaCancelada: false,
          deveTrocarSenha: false,
          somenteLeitura: false,
        },
      };
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    expect(
      await screen.findByRole("dialog", {
        name: "Termos de uso e privacidade",
      }),
    ).toBeInTheDocument();
  });

  it("não desloga quando o /me falha (ex.: rede fora)", async () => {
    apiMock.apiRequest.mockRejectedValue(new Error("sem rede"));

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me",
        expect.objectContaining({ schema: expect.anything() })
      );
    });
    expect(useAuthStore.getState().user).toBeNull();
    expect(screen.getByText("conteúdo")).toBeInTheDocument();
  });

  it("cancelamento agendado não abre modal e guarda o acesso para o banner", async () => {
    pathnameMock.atual = "/app/dashboard";
    apiMock.apiRequest.mockResolvedValue({
      nutricionista: user,
      acesso: {
        bloqueado: false,
        assinaturaCancelada: true,
        deveTrocarSenha: false,
        somenteLeitura: false,
        acessoAssinatura: "cancelamento_agendado",
        motivoSomenteLeitura: null,
        toleranciaAteEm: null,
        diasRestantesTolerancia: null,
        acessoAteEm: "2027-01-10T00:00:00.000Z",
      },
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    await waitFor(() =>
      expect(useAuthStore.getState().acesso?.acessoAssinatura).toBe(
        "cancelamento_agendado",
      ),
    );
    expect(screen.queryByText("Assinatura cancelada")).not.toBeInTheDocument();
    expect(routerReplaceMock).not.toHaveBeenCalled();
  });

  it("tolerância de atraso não abre modal nem redireciona", async () => {
    pathnameMock.atual = "/app/dashboard";
    apiMock.apiRequest.mockResolvedValue({
      nutricionista: user,
      acesso: {
        bloqueado: false,
        assinaturaCancelada: false,
        deveTrocarSenha: false,
        somenteLeitura: false,
        acessoAssinatura: "tolerancia",
        motivoSomenteLeitura: null,
        toleranciaAteEm: "2026-12-22T00:00:00.000Z",
        diasRestantesTolerancia: 4,
        acessoAteEm: null,
      },
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    await waitFor(() =>
      expect(useAuthStore.getState().acesso?.diasRestantesTolerancia).toBe(4),
    );
    expect(
      screen.queryByText("Conta somente para conferência"),
    ).not.toBeInTheDocument();
    expect(routerReplaceMock).not.toHaveBeenCalled();
  });

  it("mostra o modal de bloqueio sem o motivo quando o /me responde 403", async () => {
    apiMock.apiRequest.mockRejectedValue(
      new FakeApiError("Sua conta está bloqueada.", 403, {
        codigo: "USUARIO_BLOQUEADO",
        mensagem: "Sua conta está bloqueada.",
      })
    );

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    expect(await screen.findByText("Conta bloqueada")).toBeInTheDocument();
    expect(screen.queryByText(/Motivo:/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "suporte@axioslab.com.br" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ir para a página inicial" })
    ).toBeInTheDocument();
  });
  it("mostra o modal de troca obrigatória quando o /me diz que a senha foi resetada", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") {
        return {
          nutricionista: user,
          acesso: {
            bloqueado: false,
            assinaturaCancelada: false,
            deveTrocarSenha: true,
            somenteLeitura: false,
          },
        };
      }
      if (path === "/me/password") return { status: "ok" };
      throw new Error(`rota não mockada: ${path}`);
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    expect(
      await screen.findByText("Troque sua senha para continuar")
    ).toBeInTheDocument();
    // Sem saída: o modal não tem botão de fechar nem de voltar.
    expect(
      screen.queryByRole("button", { name: /Fechar|Voltar|Continuar/ })
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Senha atual/), {
      target: { value: "senha-padrao-123" },
    });
    fireEvent.change(screen.getByLabelText(/^Senha nova$/), {
      target: { value: "senha-nova-12345" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar senha nova"), {
      target: { value: "senha-nova-12345" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Alterar senha e continuar" })
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/password",
        expect.objectContaining({
          method: "POST",
          data: { senhaAtual: "senha-padrao-123", senhaNova: "senha-nova-12345" },
        })
      )
    );
    await waitFor(() =>
      expect(
        screen.queryByText("Troque sua senha para continuar")
      ).not.toBeInTheDocument()
    );
  });

  it("modal de troca obrigatória recusa senha nova curta sem chamar a API", async () => {
    apiMock.apiRequest.mockResolvedValue({
      nutricionista: user,
      acesso: {
        bloqueado: false,
        assinaturaCancelada: false,
        deveTrocarSenha: true,
        somenteLeitura: false,
      },
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    expect(
      await screen.findByText("Troque sua senha para continuar")
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Senha atual/), {
      target: { value: "senha-padrao-123" },
    });
    fireEvent.change(screen.getByLabelText(/^Senha nova$/), {
      target: { value: "curta" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar senha nova"), {
      target: { value: "curta" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Alterar senha e continuar" })
    );

    expect(
      await screen.findByText("A nova senha deve ter ao menos 8 caracteres.")
    ).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me/password",
      expect.anything()
    );
  });


  it("somente-leitura por assinatura: modal e ida para Configurações > Plano", async () => {
    pathnameMock.atual = "/app/dashboard";
    apiMock.apiRequest.mockResolvedValue({
      nutricionista: user,
      acesso: {
        bloqueado: false,
        assinaturaCancelada: true,
        deveTrocarSenha: false,
        somenteLeitura: true,
      },
    });

    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );

    await waitFor(() => {
      expect(
        screen.getByText("Conta somente para conferência"),
      ).toBeInTheDocument();
    });
    expect(routerReplaceMock).toHaveBeenCalledWith(
      "/app/configuracoes?aba=Plano",
    );
    // Fechar mantém a conferência dos dados.
    fireEvent.click(screen.getByText("Só conferir os dados"));
    await waitFor(() => {
      expect(
        screen.queryByText("Conta somente para conferência"),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText("conteúdo")).toBeInTheDocument();
  });

  // Tour de boas-vindas (onboarding): só depois do consentimento,
  // uma vez; quem já viu não recebe de novo e somente-leitura não é
  // travada pelo passeio.
  function mockComTour({
    consentimentoPendente = false,
    mostrarAutomaticamente = true,
    somenteLeitura = false,
  } = {}) {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/termos") {
        return {
          versaoAtual: "1",
          consentimentoPendente,
          aceite: consentimentoPendente
            ? null
            : { versaoTermo: "1", aceitoEm: "2026-12-18T12:00:00.000Z", ip: "127.0.0.1" },
        };
      }
      if (path === "/me/tour") {
        return { visto: !mostrarAutomaticamente, mostrarAutomaticamente };
      }
      if (path === "/me/tour/visto") return { status: "ok", visto: true };
      if (path === "/me/consentimento") {
        return { status: "ok", versaoTermo: "1", aceitoEm: "2026-12-18T12:00:00.000Z" };
      }
      return {
        nutricionista: user,
        acesso: {
          bloqueado: false,
          assinaturaCancelada: false,
          deveTrocarSenha: false,
          somenteLeitura,
        },
      };
    });
  }

  it("tour aparece na primeira vez, depois do consentimento já dado", async () => {
    mockComTour();
    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );
    expect(
      await screen.findByRole("dialog", { name: "Tour de boas-vindas" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Boas-vindas ao SalgaApp")).toBeInTheDocument();
  });

  it("tour só aparece depois de consentir os termos no primeiro login", async () => {
    mockComTour({ consentimentoPendente: true });
    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );
    expect(
      await screen.findByRole("dialog", {
        name: "Termos de uso e privacidade",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Tour de boas-vindas" }),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByLabelText(/Li e aceito os termos de uso e privacidade/),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Consentir e continuar" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Tour de boas-vindas" }),
    ).toBeInTheDocument();
  });

  it("quem já viu o tour não recebe de novo", async () => {
    mockComTour({ mostrarAutomaticamente: false });
    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/tour",
        expect.objectContaining({ skipPersona: true }),
      ),
    );
    expect(
      screen.queryByRole("dialog", { name: "Tour de boas-vindas" }),
    ).not.toBeInTheDocument();
  });

  it("conta somente-leitura não recebe o tour (não trava quem precisa assinar)", async () => {
    pathnameMock.atual = "/app/configuracoes";
    mockComTour({ somenteLeitura: true });
    render(
      <AuthBoundary>
        <div>conteúdo</div>
      </AuthBoundary>,
    );
    expect(
      await screen.findByText("Conta somente para conferência"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Só conferir os dados"));
    await waitFor(() =>
      expect(
        screen.queryByText("Conta somente para conferência"),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("dialog", { name: "Tour de boas-vindas" }),
    ).not.toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me/tour",
      expect.anything(),
    );
  });
});
