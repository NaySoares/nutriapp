// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  configure,
} from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AcessoPacienteApp } from "@salgaapp/shared";
import { BotaoAcessoAplicativoPaciente } from "./acesso-aplicativo";

configure({ asyncUtilTimeout: 5000 });

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: class ApiError extends Error {},
}));

vi.mock("../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const PACIENTE_ID = "123e4567-e89b-12d3-a456-426614174001";

function acesso(overrides: Partial<AcessoPacienteApp> = {}): AcessoPacienteApp {
  return {
    status: "nao_liberado",
    emailLogin: null,
    emailFicha: "maria@example.com",
    deveTrocarSenha: false,
    consentimentoPendente: false,
    liberadoEm: null,
    revogadoEm: null,
    ultimoLoginEm: null,
    senhaPadraoConfigurada: true,
    ...overrides,
  };
}

beforeEach(() => {
  apiMock.apiRequest.mockReset();
});

describe("botão de acesso ao aplicativo", () => {
  it("não liberado: botão libera com confirmação (ESC fecha sem chamar a API)", async () => {
    apiMock.apiRequest.mockImplementation(
      async (_path: string, config?: { method?: string }) => {
        if (config?.method === "POST") {
          return {
            acesso: acesso({
              status: "liberado",
              emailLogin: "maria@example.com",
              deveTrocarSenha: true,
              consentimentoPendente: true,
            }),
          };
        }
        return { acesso: acesso() };
      },
    );
    render(
      <BotaoAcessoAplicativoPaciente
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );

    const botao = await screen.findByRole("button", {
      name: "Liberar aplicativo",
    });
    fireEvent.click(botao);
    expect(
      await screen.findByText(/Liberar o aplicativo para Maria Silva/),
    ).toBeInTheDocument();
    expect(screen.getByText(/maria@example.com/)).toBeInTheDocument();

    // ESC fecha o modal sem executar.
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByText(/Liberar o aplicativo para Maria Silva/),
      ).not.toBeInTheDocument(),
    );
    expect(
      apiMock.apiRequest.mock.calls.some(
        ([, config]) => config?.method === "POST",
      ),
    ).toBe(false);

    fireEvent.click(
      screen.getByRole("button", { name: "Liberar aplicativo" }),
    );
    // Botão e confirmação têm o mesmo rótulo: confirma no modal.
    const botoes = await screen.findAllByRole("button", {
      name: "Liberar aplicativo",
    });
    fireEvent.click(botoes[botoes.length - 1]!);
    expect(
      await screen.findByRole("button", {
        name: /Aplicativo liberado — bloquear aplicativo/,
      }),
    ).toBeInTheDocument();
    // No hover o texto vira o bloqueio em vermelho.
    expect(screen.getByText("Bloquear aplicativo")).toBeInTheDocument();
    expect(
      apiMock.apiRequest.mock.calls.some(([path]) =>
        String(path).endsWith("/acesso-app/liberar"),
      ),
    ).toBe(true);
  });

  it("sem e-mail na ficha: o modal explica o caminho e não libera", async () => {
    apiMock.apiRequest.mockResolvedValue({
      acesso: acesso({ emailFicha: null }),
    });
    render(
      <BotaoAcessoAplicativoPaciente
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Liberar aplicativo" }),
    );
    expect(
      await screen.findByText(/não tem e-mail cadastrado/),
    ).toBeInTheDocument();
    expect(screen.getByText(/aba Anamnese, Dados pessoais/)).toBeInTheDocument();
    const botoes = screen.getAllByRole("button", {
      name: "Liberar aplicativo",
    });
    expect(botoes[botoes.length - 1]).toBeDisabled();
    expect(
      apiMock.apiRequest.mock.calls.some(
        ([, config]) => config?.method === "POST",
      ),
    ).toBe(false);
  });

  it("sem senha padrão do sistema: o modal orienta o caminho do administrador", async () => {
    apiMock.apiRequest.mockResolvedValue({
      acesso: acesso({ senhaPadraoConfigurada: false }),
    });
    render(
      <BotaoAcessoAplicativoPaciente
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Liberar aplicativo" }),
    );
    expect(
      await screen.findByText(/senha padrão do sistema ainda não foi definida/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Administração/)).toBeInTheDocument();
    const botoes = screen.getAllByRole("button", {
      name: "Liberar aplicativo",
    });
    expect(botoes[botoes.length - 1]).toBeDisabled();
  });

  it("paciente arquivado: o modal manda restaurar antes de liberar", async () => {
    apiMock.apiRequest.mockResolvedValue({ acesso: acesso() });
    render(
      <BotaoAcessoAplicativoPaciente
        pacienteArquivado
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Liberar aplicativo" }),
    );
    expect(
      await screen.findByText(/Restaure o paciente antes de liberar/),
    ).toBeInTheDocument();
  });

  it("liberado: bloquear e resetar vivem no modal de confirmação", async () => {
    const liberado = acesso({
      status: "liberado",
      emailLogin: "maria@example.com",
      ultimoLoginEm: "2026-12-19T12:00:00.000Z",
    });
    apiMock.apiRequest.mockImplementation(
      async (path: string, config?: { method?: string }) => {
        if (config?.method === "POST" && path.endsWith("/revogar")) {
          return {
            acesso: acesso({
              status: "revogado",
              emailLogin: "maria@example.com",
              revogadoEm: "2026-12-19T13:00:00.000Z",
            }),
          };
        }
        if (config?.method === "POST") {
          return { acesso: { ...liberado, deveTrocarSenha: true } };
        }
        return { acesso: liberado };
      },
    );
    render(
      <BotaoAcessoAplicativoPaciente
        mostrarEstado
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );

    // Estado atual ao lado do botão (modal da listagem).
    expect(await screen.findByText("Liberado")).toBeInTheDocument();
    expect(screen.getByText(/Último acesso em/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Aplicativo liberado — bloquear aplicativo/,
      }),
    );
    expect(
      await screen.findByText(/Bloquear o aplicativo de Maria Silva/),
    ).toBeInTheDocument();

    // Resetar continua acessível, dentro do mesmo modal.
    fireEvent.click(
      screen.getByRole("button", { name: /Resetar para a senha padrão/ }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Resetar senha" }),
    );
    await waitFor(() =>
      expect(
        apiMock.apiRequest.mock.calls.some(([path]) =>
          String(path).endsWith("/acesso-app/resetar-senha"),
        ),
      ).toBe(true),
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: /Aplicativo liberado — bloquear aplicativo/,
      }),
    );
    const botoesBloquear = await screen.findAllByRole("button", {
      name: "Bloquear aplicativo",
    });
    fireEvent.click(botoesBloquear[botoesBloquear.length - 1]!);
    expect(await screen.findByText("Revogado")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Liberar aplicativo" }),
    ).toBeEnabled();
    expect(
      apiMock.apiRequest.mock.calls.some(([path]) =>
        String(path).endsWith("/acesso-app/revogar"),
      ),
    ).toBe(true);
  });

  it("erro ao carregar: botão tenta de novo e recupera o estado", async () => {
    apiMock.apiRequest
      .mockRejectedValueOnce(new Error("Falha de rede simulada."))
      .mockResolvedValue({ acesso: acesso() });
    render(
      <BotaoAcessoAplicativoPaciente
        mostrarEstado
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );
    expect(
      await screen.findByText("Falha de rede simulada."),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Aplicativo: tentar de novo/ }),
    );
    expect(
      await screen.findByRole("button", { name: "Liberar aplicativo" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Não liberado")).toBeInTheDocument();
  });
});
