// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import RegisterPage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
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

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom não navega de verdade: troca o location por um objeto
  // simples para conferir o redirect pós-cadastro.
  Object.defineProperty(window, "location", {
    value: { href: "" },
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  Object.defineProperty(window, "location", {
    value: locationOriginal,
    writable: true,
    configurable: true,
  });
});

function preencherFormulario(senha: string, confirmarSenha: string) {
  render(<RegisterPage />);
  fireEvent.change(screen.getByLabelText("Nome completo"), {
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
    preencherFormulario("senha-secreta-123", "senha-diferente-123");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "As senhas não coincidem."
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalled();
    expect(window.location.href).toBe("");
  });

  it("envia só nome/email/senha (sem a confirmação) quando as senhas batem", async () => {
    apiMock.apiRequest.mockResolvedValue({});
    preencherFormulario("senha-secreta-123", "senha-secreta-123");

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
    expect(apiMock.apiRequest.mock.calls[0]![1].data).not.toHaveProperty(
      "confirmarSenha"
    );
  });

  it("após enviar, redireciona sem afirmar que a conta foi criada nem que o e-mail já existia (A2)", async () => {
    apiMock.apiRequest.mockResolvedValue({});
    preencherFormulario("senha-secreta-123", "senha-secreta-123");

    // A mensagem genérica condicional aparece no login
    // (`?cadastro=ok`, coberta no teste do login); aqui nada afirma
    // criação nem existência da conta.
    await waitFor(() =>
      expect(window.location.href).toBe("/login/?cadastro=ok")
    );
    expect(screen.queryByText(/Conta criada/)).not.toBeInTheDocument();
    expect(screen.queryByText(/já existe/i)).not.toBeInTheDocument();
  });

  it("senhas escondidas por padrão, com mostrar/esconder nos dois campos", () => {
    render(<RegisterPage />);

    const senha = screen.getByLabelText("Senha (mínimo de 8 caracteres)");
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
    apiMock.apiRequest.mockResolvedValue({});
    preencherFormulario("senha-secreta-123", "senha-secreta-123");

    await waitFor(() =>
      expect(window.location.href).toBe("/login/?cadastro=ok")
    );
  });

  it("erro no cadastro mostra a mensagem e não redireciona", async () => {
    apiMock.apiRequest.mockRejectedValue(
      new Error("Não foi possível criar sua conta.")
    );
    preencherFormulario("senha-secreta-123", "senha-secreta-123");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível criar sua conta."
    );
    expect(window.location.href).toBe("");
  });
});
