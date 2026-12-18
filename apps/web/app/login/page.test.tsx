// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import LoginPage from "./page";

// O formulário só aparece depois da conferência de sessão (GET /me
// assíncrono na abertura), então quase todo teste espera com
// findBy*/waitFor. O timeout padrão dessas esperas é 1000 ms — o
// testTimeout de 15 s do vitest.config não cobre isso — e em runner
// de CI carregado (suíte inteira em paralelo) 1000 ms estoura de
// forma intermitente mesmo com o código correto: uma run quality
// verde e outra vermelha no mesmo commit. 5000 ms dá folga sem
// enfraquecer nenhuma asserção (mesmo padrão de
// planos-paciente.test.tsx e forms-plan.test.tsx).
configure({ asyncUtilTimeout: 5000 });

const { apiMock, FakeApiError } = vi.hoisted(() => {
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
  };
});

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: FakeApiError,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

const { navigationMock } = vi.hoisted(() => ({
  navigationMock: { searchParams: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => navigationMock.searchParams,
}));

const locationOriginal = window.location;
const replaceMock = vi.fn();

const sessaoValida = {
  nutricionista: {
    id: "nutri-1",
    email: "ana@example.com",
    nome: "Ana Souza",
    role: "NUTRICIONISTA",
  },
  acesso: {
    bloqueado: false,
    assinaturaCancelada: false,
    deveTrocarSenha: false,
    somenteLeitura: false,
  },
};

/** Sem sessão: o GET /me da abertura responde 401 (expirada ou nunca
 * logado) e o formulário aparece. É o padrão dos testes do formulário;
 * cada teste troca o comportamento das outras rotas. */
function semSessao() {
  apiMock.apiRequest.mockImplementation(async (path: string) => {
    if (path === "/me") {
      throw new FakeApiError("Sessão expirada.", 401, {
        codigo: "NAO_AUTENTICADO",
      });
    }
    throw new Error(`rota não mockada: ${path}`);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  navigationMock.searchParams = new URLSearchParams();
  // jsdom não navega de verdade: troca o location para conferir o
  // redirecionamento de quem já está logado (replace) e o do login
  // com sucesso (href).
  Object.defineProperty(window, "location", {
    value: { href: "", replace: replaceMock },
    writable: true,
    configurable: true,
  });
  semSessao();
});

afterEach(() => {
  Object.defineProperty(window, "location", {
    value: locationOriginal,
    writable: true,
    configurable: true,
  });
});

async function submitLogin() {
  render(<LoginPage />);
  fireEvent.change(await screen.findByLabelText("E-mail"), {
    target: { value: "ana@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), {
    target: { value: "senha-certa" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
}

describe("LoginPage — já logado vai direto para o dashboard", () => {
  it("com sessão válida, mostra só o carregamento neutro e redireciona sem piscar o formulário", async () => {
    let resolverMe: (valor: typeof sessaoValida) => void = () => {};
    apiMock.apiRequest.mockImplementation(
      (path: string) =>
        new Promise((resolve, reject) => {
          if (path === "/me") resolverMe = resolve;
          else reject(new Error(`rota não mockada: ${path}`));
        })
    );

    render(<LoginPage />);

    // Enquanto confere: carregamento neutro, nenhum campo do formulário.
    expect(screen.getByText("Verificando sua sessão…")).toBeInTheDocument();
    expect(screen.queryByLabelText("E-mail")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Senha")).not.toBeInTheDocument();

    await act(async () => resolverMe(sessaoValida));

    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/app/dashboard/")
    );
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/me",
      expect.objectContaining({ schema: expect.anything(), skipPersona: true })
    );
    // O formulário nunca aparece no caminho do redirecionamento.
    expect(screen.queryByLabelText("E-mail")).not.toBeInTheDocument();
  });

  it("deslogado (401 no /me) vê o formulário e não é redirecionado", async () => {
    render(<LoginPage />);

    expect(await screen.findByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByLabelText("Senha")).toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("sessão expirada ou conta deletada (401 no /me) libera o formulário sem loop", async () => {
    render(<LoginPage />);

    expect(await screen.findByLabelText("E-mail")).toBeInTheDocument();
    // Uma única conferência por abertura: nada de vai-e-vem.
    expect(
      apiMock.apiRequest.mock.calls.filter(([path]) => path === "/me")
    ).toHaveLength(1);
    expect(replaceMock).not.toHaveBeenCalled();
    expect(window.location.href).toBe("");
  });

  it("conta bloqueada (403 no /me) vê o formulário e não é redirecionada", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") {
        throw new FakeApiError("Sua conta está bloqueada.", 403, {
          codigo: "USUARIO_BLOQUEADO",
        });
      }
      throw new Error(`rota não mockada: ${path}`);
    });

    render(<LoginPage />);

    expect(await screen.findByLabelText("E-mail")).toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("falha de rede ao conferir a sessão libera o formulário (não prende no carregamento)", async () => {
    apiMock.apiRequest.mockRejectedValue(new Error("sem rede"));

    render(<LoginPage />);

    expect(await screen.findByLabelText("E-mail")).toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("com ?conta=deletada, não confere a sessão nem redireciona: mostra o aviso e o formulário", async () => {
    navigationMock.searchParams = new URLSearchParams("conta=deletada");
    // Mesmo se ainda houvesse uma sessão residual, ela não manda a
    // pessoa de volta para dentro depois de encerrar a conta.
    apiMock.apiRequest.mockResolvedValue(sessaoValida);

    render(<LoginPage />);

    expect(
      screen.getByText(/Sua conta foi encerrada e suas sessões foram desconectadas/)
    ).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me",
      expect.anything()
    );
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("com ?conta=restaurada, não redireciona: a pessoa entra com a senha nova", async () => {
    navigationMock.searchParams = new URLSearchParams("conta=restaurada");
    apiMock.apiRequest.mockResolvedValue(sessaoValida);

    render(<LoginPage />);

    expect(
      screen.getByText(/Conta restaurada\. Entre com a senha nova/)
    ).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });
});

describe("LoginPage — mostrar/esconder senha", () => {
  it("senha escondida por padrão e visível ao clicar em Mostrar", async () => {
    render(<LoginPage />);

    const senha = await screen.findByLabelText("Senha");
    expect(senha).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect(senha).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: "Esconder senha" }));
    expect(senha).toHaveAttribute("type", "password");
  });
});

describe("LoginPage — conta bloqueada", () => {
  it("mostra o modal do bloqueio sem o motivo e não redireciona", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") {
        throw new FakeApiError("Sessão expirada.", 401, {
          codigo: "NAO_AUTENTICADO",
        });
      }
      throw new FakeApiError("Sua conta está bloqueada.", 403, {
        codigo: "USUARIO_BLOQUEADO",
        mensagem: "Sua conta está bloqueada.",
      });
    });

    await submitLogin();

    expect(await screen.findByText("Conta bloqueada")).toBeInTheDocument();
    expect(screen.queryByText(/Motivo:/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "suporte@axioslab.com.br" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ir para a página inicial" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("mostra o erro de credenciais inválidas (sem modal)", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") {
        throw new FakeApiError("Sessão expirada.", 401, {
          codigo: "NAO_AUTENTICADO",
        });
      }
      throw new Error("E-mail ou senha inválidos.");
    });

    await submitLogin();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "E-mail ou senha inválidos."
    );
    expect(screen.queryByText("Conta bloqueada")).not.toBeInTheDocument();
  });

  it("login com sucesso chama o login e valida a resposta", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") {
        throw new FakeApiError("Sessão expirada.", 401, {
          codigo: "NAO_AUTENTICADO",
        });
      }
      return sessaoValida;
    });

    await submitLogin();

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/auth/login",
        expect.objectContaining({
          method: "POST",
          schema: expect.anything(),
        })
      )
    );
    // Espera também o fim do submit (redirect): o teste não termina
    // com a continuação assíncrona ainda pendente.
    await waitFor(() =>
      expect(window.location.href).toBe("/app/dashboard/")
    );
  });
});

describe("LoginPage — e-mail não confirmado", () => {
  it("mostra o botão de reenvio e reenvia o link para o e-mail digitado", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") {
        throw new FakeApiError("Sessão expirada.", 401, {
          codigo: "NAO_AUTENTICADO",
        });
      }
      if (path === "/auth/login") {
        throw new FakeApiError("Confirme seu e-mail antes de entrar.", 403, {
          codigo: "EMAIL_NAO_VERIFICADO",
          mensagem: "Confirme seu e-mail antes de entrar.",
        });
      }
      return { status: "ok" };
    });

    await submitLogin();

    expect(
      await screen.findByText("Confirme seu e-mail antes de entrar. Enviamos um link de confirmação para o seu e-mail.")
    ).toBeInTheDocument();
    const botao = screen.getByRole("button", { name: "Reenviar e-mail de confirmação" });
    fireEvent.click(botao);

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/auth/resend-verification",
        expect.objectContaining({
          method: "POST",
          data: { email: "ana@example.com" },
        })
      )
    );
    expect(
      await screen.findByText("Se o e-mail estiver cadastrado e ainda não confirmado, enviaremos um novo link de confirmação.")
    ).toBeInTheDocument();
  });
});

describe("LoginPage — vindo do cadastro", () => {
  it("com ?cadastro=ok, mostra o aviso de confirmar o e-mail (sem afirmar a criação da conta) e não redireciona", () => {
    navigationMock.searchParams = new URLSearchParams("cadastro=ok");
    apiMock.apiRequest.mockResolvedValue(sessaoValida);
    render(<LoginPage />);

    expect(
      screen.getByText(/Se o e-mail ainda não tiver conta, enviaremos um link de confirmação/)
    ).toBeInTheDocument();
    expect(screen.getByText(/confirme antes de entrar/)).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me",
      expect.anything()
    );
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("sem o parâmetro, não mostra o aviso do cadastro", async () => {
    render(<LoginPage />);

    expect(await screen.findByLabelText("E-mail")).toBeInTheDocument();
    expect(
      screen.queryByText(/Se o e-mail ainda não tiver conta/)
    ).not.toBeInTheDocument();
  });
});
