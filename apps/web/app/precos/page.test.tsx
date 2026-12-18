// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import PricingPage from "./page";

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

describe("Página pública de preços — plano único de R$ 35", () => {
  it("mostra um só plano, o Único de R$ 35/mês, com os recursos do catálogo", () => {
    render(<PricingPage />);

    expect(screen.getByText("Plano Único")).toBeInTheDocument();
    expect(screen.getByText("R$ 35/mês")).toBeInTheDocument();
    expect(screen.getByText("Acesso a tudo no sistema.")).toBeInTheDocument();
    for (const recurso of [
      "Pacientes e histórico",
      "Medições e evolução",
      "Planos alimentares",
      "Agenda",
      "Financeiro do consultório",
      "Relatórios",
      "Biblioteca de alimentos",
      "Modelos reutilizáveis de planos",
    ]) {
      expect(screen.getByText(recurso)).toBeInTheDocument();
    }
    expect(screen.getByText("Pacientes ilimitados")).toBeInTheDocument();
  });

  it("não mostra os três planos antigos nem a alternância mensal/anual", () => {
    const { container } = render(<PricingPage />);

    expect(screen.queryByText("Essencial")).not.toBeInTheDocument();
    expect(screen.queryByText("Profissional")).not.toBeInTheDocument();
    expect(screen.queryByText("Clínica")).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/R\$ 49|R\$ 89|R\$ 149/);
    expect(screen.queryByRole("button", { name: "Mensal" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Anual/ })).not.toBeInTheDocument();
  });

  it("o botão do plano leva ao cadastro sem o parâmetro ?plano=", () => {
    render(<PricingPage />);

    const botao = screen.getAllByRole("link", { name: "Testar 15 dias grátis" })[0];
    expect(botao).toHaveAttribute("href", "/cadastro");
  });

  it("o FAQ oferece os 15 dias gratuitos e não promete aplicativo móvel incluído", () => {
    const { container } = render(<PricingPage />);

    expect(container.textContent).toMatch(/15 dias gratuitos/);
    expect(container.textContent).not.toMatch(/demonstração completa/);
    expect(container.textContent).not.toMatch(/aplicativo móvel é incluído/);
    expect(screen.getByText("Posso conhecer a plataforma antes de pagar?")).toBeInTheDocument();
    expect(screen.getByText("O que está incluído no plano único?")).toBeInTheDocument();
    expect(screen.getByText("Posso cancelar quando quiser?")).toBeInTheDocument();
    expect(screen.getByText("Como pago?")).toBeInTheDocument();
    expect(container.textContent).toMatch(/cartão, Pix ou boleto/);
    expect(container.textContent).not.toMatch(/quando a cobrança estiver disponível/);
    expect(container.textContent).not.toMatch(/Pix Automático/);
  });
});
