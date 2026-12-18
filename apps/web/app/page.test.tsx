// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import HomePage from "./page";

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

describe("Landing pública — verdades do produto", () => {
  it("não promete aplicativo do paciente e mostra preço, teste e formas de pagamento", () => {
    const { container } = render(<HomePage />);

    expect(container.textContent).not.toMatch(/aplicativo do paciente aproxima|Conhecer o app do paciente/);
    expect(container.textContent).toMatch(/Ainda não há aplicativo para o paciente/);
    expect(container.textContent).toMatch(/R\$ 35 por mês/);
    expect(container.textContent).toMatch(/15 dias grátis, sem cartão no cadastro/);
    expect(container.textContent).toMatch(/cartão, Pix ou boleto/);
    expect(container.textContent).not.toMatch(/Pix Automático/);
    expect(container.innerHTML).not.toMatch(/href="\/baixar"/);
    expect(
      screen.getAllByRole("link", { name: /Testar 15 dias grátis/ }).length,
    ).toBeGreaterThan(0);
  });
});
