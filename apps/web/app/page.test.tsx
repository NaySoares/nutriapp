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
  it("anuncia o aplicativo do paciente em breve e mostra preço, teste e formas de pagamento", () => {
    const { container } = render(<HomePage />);

    expect(container.textContent).toMatch(
      /o aplicativo do paciente chega em breve/,
    );
    expect(container.textContent).toMatch(
      /o plano já chega ao paciente em PDF por e-mail, organizado e sem cadastro/,
    );
    expect(container.textContent).not.toMatch(
      /Ainda não há aplicativo para o paciente|Peça o plano ao seu nutricionista/,
    );
    expect(container.textContent).toMatch(/R\$ 35 por mês/);
    expect(container.textContent).toMatch(/15 dias grátis, sem cartão no cadastro/);
    expect(container.textContent).toMatch(/cartão, Pix ou boleto/);
    expect(container.textContent).not.toMatch(/Pix Automático/);
    expect(container.innerHTML).toMatch(/href="\/baixar"/);
    expect(
      screen.getAllByRole("link", { name: /Testar 15 dias grátis/ }).length,
    ).toBeGreaterThan(0);
  });
});
