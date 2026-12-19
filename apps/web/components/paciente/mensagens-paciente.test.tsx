// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { MensagensResponse } from "@salgaapp/shared";
import { MensagensPacienteTab } from "./mensagens-paciente";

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

function caixa(overrides: Partial<MensagensResponse> = {}): MensagensResponse {
  return {
    mensagens: [
      {
        id: "123e4567-e89b-12d3-a456-426614174002",
        autor: "paciente",
        texto: "Posso trocar o jantar de sexta?",
        lidaEm: "2026-12-19T15:00:00.000Z",
        criadoEm: "2026-12-19T14:00:00.000Z",
      },
    ],
    naoLidas: 1,
    ...overrides,
  };
}

beforeEach(() => {
  apiMock.apiRequest.mockReset();
});

describe("aba de mensagens na ficha", () => {
  it("mostra histórico, selo de nova e aviso de não urgência; responder envia", async () => {
    apiMock.apiRequest.mockImplementation(
      async (_path: string, config?: { method?: string; data?: unknown }) => {
        if (config?.method === "POST") {
          return caixa({
            naoLidas: 0,
            mensagens: [
              ...caixa().mensagens,
              {
                id: "123e4567-e89b-12d3-a456-426614174003",
                autor: "nutricionista",
                texto: "Pode sim, Maria.",
                lidaEm: null,
                criadoEm: "2026-12-19T15:05:00.000Z",
              },
            ],
          });
        }
        return caixa();
      },
    );
    render(<MensagensPacienteTab pacienteId={PACIENTE_ID} />);

    expect(
      await screen.findByText("Posso trocar o jantar de sexta?"),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 mensagem nova/)).toBeInTheDocument();
    expect(screen.getByText(/não é para urgências/)).toBeInTheDocument();

    // Enviar vazio fica desabilitado com o motivo visível.
    const botao = screen.getByRole("button", { name: /Enviar mensagem/ });
    expect(botao).toBeDisabled();
    expect(
      screen.getByText("Escreva a resposta para poder enviar."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Responder ao paciente"), {
      target: { value: "Pode sim, Maria." },
    });
    expect(botao).toBeEnabled();
    fireEvent.click(botao);

    expect(await screen.findByText("Pode sim, Maria.")).toBeInTheDocument();
    expect(
      screen.getByText("Ainda não lida pelo paciente"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        `/patients/${PACIENTE_ID}/mensagens`,
        expect.objectContaining({
          method: "POST",
          data: { texto: "Pode sim, Maria." },
        }),
      ),
    );
  });

  it("caixa vazia orienta e erro de carregar tem tentar de novo", async () => {
    apiMock.apiRequest.mockResolvedValueOnce(
      caixa({ mensagens: [], naoLidas: 0 }),
    );
    const { unmount } = render(
      <MensagensPacienteTab pacienteId={PACIENTE_ID} />,
    );
    expect(
      await screen.findByText(/Nenhuma mensagem ainda/),
    ).toBeInTheDocument();
    unmount();

    apiMock.apiRequest.mockRejectedValueOnce(
      new Error("Não foi possível carregar as mensagens."),
    );
    apiMock.apiRequest.mockResolvedValueOnce(caixa());
    render(<MensagensPacienteTab pacienteId={PACIENTE_ID} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    expect(
      await screen.findByText("Posso trocar o jantar de sexta?"),
    ).toBeInTheDocument();
  });
});
