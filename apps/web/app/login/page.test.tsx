// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import LoginPage from "./page";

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

beforeEach(() => {
  vi.clearAllMocks();
  navigationMock.searchParams = new URLSearchParams();
});

async function submitLogin() {
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText("E-mail"), {
    target: { value: "ana@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), {
    target: { value: "senha-certa" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
}

describe("LoginPage — mostrar/esconder senha", () => {
  it("senha escondida por padrão e visível ao clicar em Mostrar", () => {
    render(<LoginPage />);

    const senha = screen.getByLabelText("Senha");
    expect(senha).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect(senha).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: "Esconder senha" }));
    expect(senha).toHaveAttribute("type", "password");
  });
});

describe("LoginPage — conta bloqueada", () => {
  it("mostra o modal do bloqueio sem o motivo e não redireciona", async () => {
    apiMock.apiRequest.mockRejectedValue(
      new FakeApiError("Sua conta está bloqueada.", 403, {
        codigo: "USUARIO_BLOQUEADO",
        mensagem: "Sua conta está bloqueada.",
      })
    );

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
    apiMock.apiRequest.mockRejectedValue(new Error("E-mail ou senha inválidos."));

    await submitLogin();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "E-mail ou senha inválidos."
    );
    expect(screen.queryByText("Conta bloqueada")).not.toBeInTheDocument();
  });

  it("login com sucesso chama o login e valida a resposta", async () => {
    apiMock.apiRequest.mockResolvedValue({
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
      },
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
  });
});

describe("LoginPage — e-mail não confirmado", () => {
  it("mostra o botão de reenvio e reenvia o link para o e-mail digitado", async () => {
    apiMock.apiRequest
      .mockRejectedValueOnce(
        new FakeApiError("Confirme seu e-mail antes de entrar.", 403, {
          codigo: "EMAIL_NAO_VERIFICADO",
          mensagem: "Confirme seu e-mail antes de entrar.",
        })
      )
      .mockResolvedValueOnce({ status: "ok" });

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
  it("com ?cadastro=ok, mostra o aviso de confirmar o e-mail (sem afirmar a criação da conta)", () => {
    navigationMock.searchParams = new URLSearchParams("cadastro=ok");
    render(<LoginPage />);

    expect(
      screen.getByText(/Se o e-mail ainda não tiver conta, enviaremos um link de confirmação/)
    ).toBeInTheDocument();
    expect(screen.getByText(/confirme antes de entrar/)).toBeInTheDocument();
  });

  it("sem o parâmetro, não mostra o aviso do cadastro", () => {
    render(<LoginPage />);

    expect(
      screen.queryByText(/Se o e-mail ainda não tiver conta/)
    ).not.toBeInTheDocument();
  });
});
