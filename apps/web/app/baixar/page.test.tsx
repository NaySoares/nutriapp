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

describe("Página pública /baixar — aplicativo do paciente ainda não lançado", () => {
  it("diz com clareza que ainda não há aplicativo, sem botões de loja nem links mortos", () => {
    const { container } = render(<DownloadPage />);

    expect(
      screen.getByRole("heading", {
        name: "Ainda não há aplicativo para baixar.",
      }),
    ).toBeInTheDocument();
    expect(container.textContent).toMatch(/plano alimentar chega ao paciente em PDF por e-mail/);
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
      screen.queryByRole("link", { name: /App do paciente|App para pacientes/ }),
    ).not.toBeInTheDocument();
  });
});
