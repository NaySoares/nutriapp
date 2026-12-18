// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ConsentimentoModal } from "./consentimento-modal";

const { apiMock, routerReplaceMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  routerReplaceMock: vi.fn(),
}));

vi.mock("../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: class FakeApiError extends Error {},
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: routerReplaceMock, push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.apiRequest.mockResolvedValue({
    status: "ok",
    versaoTermo: "1",
    aceitoEm: "2026-12-18T13:00:00.000Z",
  });
});

describe("ConsentimentoModal", () => {
  it("mostra o termo, o encarregado e só consente com o checkbox marcado", async () => {
    const onConsentido = vi.fn();
    render(<ConsentimentoModal versaoAtual="1" onConsentido={onConsentido} />);

    expect(
      screen.getByRole("dialog", { name: "Termos de uso e privacidade" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/AxiosLab/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1 ano/).length).toBeGreaterThan(0);

    const botao = screen.getByRole("button", {
      name: "Consentir e continuar",
    });
    expect(botao).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox"));
    expect(botao).toBeEnabled();
    fireEvent.click(botao);

    await waitFor(() => expect(onConsentido).toHaveBeenCalledTimes(1));
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/me/consentimento",
      expect.objectContaining({
        method: "POST",
        data: { versaoTermo: "1", aceito: true },
      }),
    );
  });

  it("ESC desloga e volta ao login (não libera o uso sem consentir)", async () => {
    render(<ConsentimentoModal versaoAtual="1" onConsentido={vi.fn()} />);
    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() =>
      expect(routerReplaceMock).toHaveBeenCalledWith("/login"),
    );
    expect(apiMock.apiRequest).toHaveBeenCalledWith("/auth/logout", {
      method: "POST",
      data: {},
    });
  });

  it("botão Sair desloga sem consentir", async () => {
    const onConsentido = vi.fn();
    render(<ConsentimentoModal versaoAtual="1" onConsentido={onConsentido} />);
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() =>
      expect(routerReplaceMock).toHaveBeenCalledWith("/login"),
    );
    expect(onConsentido).not.toHaveBeenCalled();
  });
});
