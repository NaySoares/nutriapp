// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import VerificarEmailPage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

const searchParamsState = { value: "" };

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

beforeEach(() => {
  vi.clearAllMocks();
  searchParamsState.value = "";
});

describe("VerificarEmailPage", () => {
  it("confirma o token da URL e mostra o sucesso", async () => {
    searchParamsState.value = "token=token-valido";
    apiMock.apiRequest.mockResolvedValue({ status: "ok" });

    render(<VerificarEmailPage />);

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/auth/verify-email",
        expect.objectContaining({
          method: "POST",
          data: { token: "token-valido" },
        })
      )
    );
    expect(
      await screen.findByText("E-mail confirmado. Você já pode entrar.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ir para o login" })
    ).toBeInTheDocument();
  });

  it("mostra o erro quando o token é inválido ou expirou", async () => {
    searchParamsState.value = "token=token-expirado";
    apiMock.apiRequest.mockRejectedValue(new Error("Token inválido."));

    render(<VerificarEmailPage />);

    expect(
      await screen.findByText("O link de confirmação é inválido ou expirou.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ir para o login" })
    ).toBeInTheDocument();
  });

  it("mostra o erro quando não há token na URL", async () => {
    render(<VerificarEmailPage />);

    expect(
      await screen.findByText("O link de confirmação é inválido ou expirou.")
    ).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalled();
  });
});
