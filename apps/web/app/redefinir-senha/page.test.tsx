// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import ResetPasswordPage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

const searchParamsState = vi.hoisted(() => ({ value: "" }));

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

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamsState.value),
}));

const TOKEN = "token-valido-com-mais-de-32-caracteres-1234567890";

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  searchParamsState.value = "";
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ResetPasswordPage — token da URL", () => {
  it("sem token na URL mostra erro claro e não exibe campo de token nem de senha", () => {
    render(<ResetPasswordPage />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Link inválido ou expirado."
    );
    expect(screen.queryByLabelText(/token/i)).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Nova senha (mínimo de 8 caracteres)")
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solicitar novo link" })).toBeInTheDocument();
  });

  it("com token na URL pede só a nova senha e envia token + novaSenha", async () => {
    searchParamsState.value = `token=${TOKEN}`;
    apiMock.apiRequest.mockResolvedValue({});
    render(<ResetPasswordPage />);

    expect(screen.queryByLabelText(/token/i)).not.toBeInTheDocument();
    const novaSenha = screen.getByLabelText("Nova senha (mínimo de 8 caracteres)");
    expect(novaSenha).toHaveAttribute("type", "password");

    fireEvent.change(novaSenha, { target: { value: "nova-senha-secreta1" } });
    fireEvent.click(screen.getByRole("button", { name: "Redefinir senha" }));

    // O apiRequest é chamado de forma síncrona no submit; só o
    // setState de sucesso depende da resolução da promise.
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/auth/reset-password",
      expect.objectContaining({
        method: "POST",
        data: { token: TOKEN, novaSenha: "nova-senha-secreta1" },
      })
    );
  });

  it("após o sucesso mostra contagem regressiva para o login", async () => {
    searchParamsState.value = `token=${TOKEN}`;
    apiMock.apiRequest.mockResolvedValue({});
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText("Nova senha (mínimo de 8 caracteres)"), {
      target: { value: "nova-senha-secreta1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Redefinir senha" }));

    // Descarrega as microtasks da promise resolvida (fake timers:
    // waitFor/findBy não avançam sozinhos).
    await act(async () => {});
    expect(
      screen.getByText("Senha redefinida. Você já pode entrar.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Indo para o login em 5s…" })
    ).toBeInTheDocument();

    // Avança em passos de 1s: cada tick agenda o próximo timeout no
    // re-render, então o flush do act precisa acontecer entre os passos.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(
      screen.getByRole("button", { name: "Indo para o login em 4s…" })
    ).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(
      screen.getByRole("button", { name: "Indo para o login em 3s…" })
    ).toBeInTheDocument();
  });

  // Regressão: a validação da regra rodava depois do setLoading(true)
  // e o return antecipado nunca liberava o botão — ele ficava em
  // "Salvando..." desabilitado para sempre, mesmo com a mensagem de
  // erro visível, e a pessoa não conseguia corrigir a senha.
  it.each([
    ["sem número", "abcdefgh!", "A nova senha deve ter ao menos um número."],
    [
      "sem símbolo",
      "abcdefgh1",
      "A nova senha deve ter ao menos um símbolo (como !, @, # ou $).",
    ],
    ["curta demais", "abc1!", "A nova senha deve ter ao menos 8 caracteres."],
  ])(
    "senha %s mostra a mensagem da regra e libera o botão para corrigir",
    async (_caso, senhaFraca, mensagem) => {
      searchParamsState.value = `token=${TOKEN}`;
      apiMock.apiRequest.mockResolvedValue({});
      render(<ResetPasswordPage />);

      const campo = screen.getByLabelText(
        "Nova senha (mínimo de 8 caracteres)"
      );
      fireEvent.change(campo, { target: { value: senhaFraca } });
      fireEvent.click(screen.getByRole("button", { name: "Redefinir senha" }));

      expect(screen.getByRole("alert")).toHaveTextContent(mensagem);
      expect(apiMock.apiRequest).not.toHaveBeenCalled();
      const botao = screen.getByRole("button", { name: "Redefinir senha" });
      expect(botao).toBeEnabled();
      expect(screen.queryByText("Salvando...")).not.toBeInTheDocument();

      // Corrigindo a senha, o mesmo botão volta a enviar normalmente.
      fireEvent.change(campo, { target: { value: "nova-senha-secreta1" } });
      fireEvent.click(botao);
      await act(async () => {});
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/auth/reset-password",
        expect.objectContaining({
          method: "POST",
          data: { token: TOKEN, novaSenha: "nova-senha-secreta1" },
        })
      );
      expect(
        screen.getByText("Senha redefinida. Você já pode entrar.")
      ).toBeInTheDocument();
    }
  );

  it("erro da API também libera o botão (não fica em 'Salvando...')", async () => {
    searchParamsState.value = `token=${TOKEN}`;
    apiMock.apiRequest.mockRejectedValue(new Error("Token inválido ou expirado."));
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText("Nova senha (mínimo de 8 caracteres)"), {
      target: { value: "nova-senha-secreta1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Redefinir senha" }));

    await act(async () => {});
    expect(screen.getByRole("button", { name: "Redefinir senha" })).toBeEnabled();
    expect(screen.queryByText("Salvando...")).not.toBeInTheDocument();
  });

  it("token inválido na API mostra 'Link inválido ou expirado.'", async () => {
    searchParamsState.value = `token=${TOKEN}`;
    apiMock.apiRequest.mockRejectedValue(new Error("Token inválido ou expirado."));
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText("Nova senha (mínimo de 8 caracteres)"), {
      target: { value: "nova-senha-secreta1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Redefinir senha" }));

    await act(async () => {});
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Token inválido ou expirado."
    );
  });
});
