// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import CancelEmailChangePage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: class ApiError extends Error {},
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

const searchParamsState = vi.hoisted(() => ({ value: "" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamsState.value),
}));

const TOKEN = "a".repeat(43);

beforeEach(() => {
  vi.clearAllMocks();
  searchParamsState.value = `token=${TOKEN}`;
});

describe("CancelEmailChangePage", () => {
  it("cancela a troca com o token da URL e mostra o e-mail restaurado", async () => {
    apiMock.apiRequest.mockResolvedValue({ email: "ana@example.com" });

    render(<CancelEmailChangePage />);

    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/me/email/cancel",
      expect.objectContaining({ method: "POST", data: { token: TOKEN } }),
    );
    expect(
      await screen.findByText(
        "Troca cancelada. O e-mail da sua conta voltou a ser ana@example.com. Todas as sessões foram encerradas — entre de novo com esse e-mail e a sua senha.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para o login" })).toHaveAttribute(
      "href",
      "/login/",
    );
  });

  it("mostra erro quando o token é inválido ou expirado", async () => {
    apiMock.apiRequest.mockRejectedValue(new Error("O link é inválido ou expirou."));

    render(<CancelEmailChangePage />);

    expect(
      await screen.findByText("O link é inválido ou expirou."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/O link de cancelamento vale por 24 horas/),
    ).toBeInTheDocument();
  });

  it("mostra erro sem chamar a API quando não há token na URL", async () => {
    searchParamsState.value = "";

    render(<CancelEmailChangePage />);

    expect(apiMock.apiRequest).not.toHaveBeenCalled();
    expect(
      await screen.findByText("Link inválido: falta o token de cancelamento."),
    ).toBeInTheDocument();
  });
});
