// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import RegisterPage from "./page";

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

const locationOriginal = window.location;
const replaceMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom não navega de verdade: troca o location por um objeto
  // simples para conferir o redirect pós-cadastro (href) e o de quem
  // já está logado (replace).
  Object.defineProperty(window, "location", {
    value: { href: "", replace: replaceMock },
    writable: true,
    configurable: true,
  });
  // Sem sessão por padrão: o GET /me da abertura responde 401 e o
  // formulário aparece. Cada teste troca o comportamento das outras
  // rotas; o cadastro em si continua respondendo o que o teste mandar.
  apiMock.apiRequest.mockImplementation(async (path: string) => {
    if (path === "/me") {
      throw new FakeApiError("Sessão expirada.", 401, {
        codigo: "NAO_AUTENTICADO",
      });
    }
    return {};
  });
});

afterEach(() => {
  Object.defineProperty(window, "location", {
    value: locationOriginal,
    writable: true,
    configurable: true,
  });
});

async function preencherFormulario(senha: string, confirmarSenha: string) {
  render(<RegisterPage />);
  fireEvent.change(await screen.findByLabelText("Nome completo"), {
    target: { value: "Ana Souza" },
  });
  fireEvent.change(screen.getByLabelText("E-mail profissional"), {
    target: { value: "ana@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha (mínimo de 8 caracteres)"), {
    target: { value: senha },
  });
  fireEvent.change(screen.getByLabelText("Confirme a senha"), {
    target: { value: confirmarSenha },
  });
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
}

describe("RegisterPage — confirmação de senha", () => {
  it("bloqueia o submit e mostra erro claro quando as senhas divergem", async () => {
    await preencherFormulario("senha-secreta-123", "senha-diferente-123");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "As senhas não coincidem."
    );
    // A única chamada é a conferência de sessão da abertura (/me);
    // o cadastro em si não é enviado com senhas divergentes.
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/auth/register",
      expect.anything()
    );
    expect(window.location.href).toBe("");
  });

  it("envia só nome/email/senha (sem a confirmação) quando as senhas batem", async () => {
    await preencherFormulario("senha-secreta-123", "senha-secreta-123");

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/auth/register",
        expect.objectContaining({
          method: "POST",
          data: {
            nome: "Ana Souza",
            email: "ana@example.com",
            senha: "senha-secreta-123",
          },
        })
      )
    );
    const chamadaRegister = apiMock.apiRequest.mock.calls.find(
      ([path]) => path === "/auth/register"
    );
    expect(chamadaRegister![1].data).not.toHaveProperty("confirmarSenha");
    // Espera também o fim do submit (redirect): o teste não termina
    // com a continuação assíncrona ainda pendente.
    await waitFor(() =>
      expect(window.location.href).toBe("/login/?cadastro=ok")
    );
  });

  it("após enviar, redireciona sem afirmar que a conta foi criada nem que o e-mail já existia (A2)", async () => {
    await preencherFormulario("senha-secreta-123", "senha-secreta-123");

    // A mensagem genérica condicional aparece no login
    // (`?cadastro=ok`, coberta no teste do login); aqui nada afirma
    // criação nem existência da conta.
    await waitFor(() =>
      expect(window.location.href).toBe("/login/?cadastro=ok")
    );
    expect(screen.queryByText(/Conta criada/)).not.toBeInTheDocument();
    expect(screen.queryByText(/já existe/i)).not.toBeInTheDocument();
  });

  it("senhas escondidas por padrão, com mostrar/esconder nos dois campos", async () => {
    render(<RegisterPage />);

    const senha = await screen.findByLabelText("Senha (mínimo de 8 caracteres)");
    const confirmar = screen.getByLabelText("Confirme a senha");
    expect(senha).toHaveAttribute("type", "password");
    expect(confirmar).toHaveAttribute("type", "password");

    const botoesMostrar = screen.getAllByRole("button", { name: "Mostrar senha" });
    expect(botoesMostrar).toHaveLength(2);

    fireEvent.click(botoesMostrar[0]!);
    expect(senha).toHaveAttribute("type", "text");
    expect(confirmar).toHaveAttribute("type", "password");

    fireEvent.click(botoesMostrar[1]!);
    expect(confirmar).toHaveAttribute("type", "text");
  });
});

describe("RegisterPage — redirect pós-cadastro", () => {
  it("ao terminar o cadastro, redireciona para o login com o aviso de confirmar o e-mail", async () => {
    await preencherFormulario("senha-secreta-123", "senha-secreta-123");

    await waitFor(() =>
      expect(window.location.href).toBe("/login/?cadastro=ok")
    );
  });

  it("erro no cadastro mostra a mensagem e não redireciona", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me") {
        throw new FakeApiError("Sessão expirada.", 401, {
          codigo: "NAO_AUTENTICADO",
        });
      }
      throw new Error("Não foi possível criar sua conta.");
    });
    await preencherFormulario("senha-secreta-123", "senha-secreta-123");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível criar sua conta."
    );
    expect(window.location.href).toBe("");
  });
});

describe("RegisterPage — já logado vai direto para o dashboard", () => {
  it("com sessão válida, mostra só o carregamento neutro e redireciona sem piscar o formulário", async () => {
    // Promessa controlada (mesmo padrão do teste do login): a
    // conferência só termina quando o teste resolve, então a
    // asserção do carregamento neutro não depende de a resolução
    // imediata do mock ainda não ter sido processada.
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
    let resolverMe: (valor: typeof sessaoValida) => void = () => {};
    apiMock.apiRequest.mockImplementation(
      (path: string) =>
        new Promise((resolve, reject) => {
          if (path === "/me") resolverMe = resolve;
          else reject(new Error(`rota não mockada: ${path}`));
        })
    );

    render(<RegisterPage />);

    expect(screen.getByText("Verificando sua sessão…")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nome completo")).not.toBeInTheDocument();

    await act(async () => resolverMe(sessaoValida));

    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/app/dashboard/")
    );
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/me",
      expect.objectContaining({ schema: expect.anything(), skipPersona: true })
    );
    expect(screen.queryByLabelText("Nome completo")).not.toBeInTheDocument();
  });

  it("deslogado (401 no /me) vê o formulário e não é redirecionado", async () => {
    render(<RegisterPage />);

    expect(await screen.findByLabelText("Nome completo")).toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });
});
