// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import DownloadPage from "./page";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe("Página pública /baixar — aplicativo do paciente em breve", () => {
  it("comunica o aplicativo em breve com confiança e acolhe o paciente, sem lojas nem data", () => {
    const { container } = render(<DownloadPage />);

    expect(
      screen.getByRole("heading", {
        name: "O aplicativo do paciente está a caminho.",
      }),
    ).toBeInTheDocument();
    expect(container.textContent).toMatch(
      /o aplicativo do paciente chega em breve/,
    );
    expect(container.textContent).toMatch(
      /Você é paciente\? Seu plano já chega até você em PDF, direto do seu nutricionista/,
    );
    expect(container.textContent).toMatch(
      /sem cadastro e sem aplicativo para baixar/,
    );
    expect(container.textContent).not.toMatch(
      /Peça o plano ao seu nutricionista|Ainda não há aplicativo|não foi lançado/,
    );
    expect(container.textContent).not.toMatch(/App Store|Google Play/);
    expect(container.innerHTML).not.toMatch(/example\.com/);
    expect(
      screen.getByRole("link", { name: "Testar 15 dias grátis" }),
    ).toHaveAttribute("href", "/cadastro");
  });

  it("o rodapé liga AxiosLab para axioslab.com.br e os termos para /termos", () => {
    render(<DownloadPage />);

    expect(screen.getByRole("link", { name: "AxiosLab" })).toHaveAttribute(
      "href",
      "https://axioslab.com.br",
    );
    expect(
      screen.getByRole("link", { name: "Termos e privacidade" }),
    ).toHaveAttribute("href", "/termos");
    expect(
      screen.getAllByRole("link", { name: "Baixar app" }).length,
    ).toBeGreaterThan(0);
  });
});
