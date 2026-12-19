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
import { AcessoAplicativoPaciente } from "./acesso-aplicativo";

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

function mockEstado(estado: AcessoPacienteApp) {
  apiMock.apiRequest.mockImplementation(async (path: string) => {
    if (path.endsWith("/acesso-app")) return { acesso: estado };
    return { acesso: estado };
  });
}

beforeEach(() => {
  apiMock.apiRequest.mockReset();
});

describe("bloco de acesso ao aplicativo na ficha", () => {
  it("não liberado: mostra estado e libera com confirmação (ESC fecha sem chamar a API)", async () => {
    mockEstado(acesso());
    apiMock.apiRequest.mockImplementation(
      async (path: string, config?: { method?: string }) => {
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
      <AcessoAplicativoPaciente
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );

    expect(await screen.findByText("Não liberado")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Liberar acesso ao aplicativo/ }),
    );
    expect(
      await screen.findByText(/Liberar acesso de Maria Silva/),
    ).toBeInTheDocument();

    // ESC fecha o modal sem executar.
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByText(/Liberar acesso de Maria Silva/),
      ).not.toBeInTheDocument(),
    );
    expect(
      apiMock.apiRequest.mock.calls.some(
        ([, config]) => config?.method === "POST",
      ),
    ).toBe(false);

    fireEvent.click(
      screen.getByRole("button", { name: /Liberar acesso ao aplicativo/ }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Liberar acesso" }),
    );
    expect(await screen.findByText("Liberado")).toBeInTheDocument();
    expect(screen.getByText(/maria@example.com/)).toBeInTheDocument();
    expect(
      screen.getByText(/Ainda não trocou a senha padrão/),
    ).toBeInTheDocument();
  });

  it("sem e-mail na ficha: botão desabilitado com o motivo visível", async () => {
    mockEstado(acesso({ emailFicha: null }));
    render(
      <AcessoAplicativoPaciente
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );
    expect(
      await screen.findByText(/não tem e-mail cadastrado/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Liberar acesso ao aplicativo/ }),
    ).toBeDisabled();
  });

  it("sem senha padrão do sistema: orienta o caminho do administrador", async () => {
    mockEstado(acesso({ senhaPadraoConfigurada: false }));
    render(
      <AcessoAplicativoPaciente
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );
    expect(
      await screen.findByText(/senha padrão do sistema ainda não foi definida/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Administração/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Liberar acesso ao aplicativo/ }),
    ).toBeDisabled();
  });

  it("liberado: resetar e revogar pedem confirmação e chamam a rota certa", async () => {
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
          return {
            acesso: { ...liberado, deveTrocarSenha: true },
          };
        }
        return { acesso: liberado };
      },
    );
    render(
      <AcessoAplicativoPaciente
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );

    expect(await screen.findByText("Liberado")).toBeInTheDocument();
    expect(screen.getByText(/Último acesso em/)).toBeInTheDocument();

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

    fireEvent.click(screen.getByRole("button", { name: /Revogar acesso/ }));
    // Bloco e modal têm o mesmo rótulo: confirma no modal (o último).
    const botoesRevogar = await screen.findAllByRole("button", {
      name: "Revogar acesso",
    });
    fireEvent.click(botoesRevogar[botoesRevogar.length - 1]!);
    expect(await screen.findByText("Revogado")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Liberar acesso ao aplicativo/ }),
    ).toBeEnabled();
  });

  it("erro ao carregar mostra a mensagem e permite tentar de novo", async () => {
    apiMock.apiRequest
      .mockRejectedValueOnce(new Error("Falha de rede simulada."))
      .mockResolvedValue({ acesso: acesso() });
    render(
      <AcessoAplicativoPaciente
        pacienteId={PACIENTE_ID}
        pacienteNome="Maria Silva"
      />,
    );
    expect(await screen.findByText("Falha de rede simulada.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Não liberado")).toBeInTheDocument();
  });
});
