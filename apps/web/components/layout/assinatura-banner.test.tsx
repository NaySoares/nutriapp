// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AcessoUsuario } from "@salgaapp/shared";
import { AssinaturaBanner } from "./assinatura-banner";
import { useAuthStore } from "../../stores/auth-store";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

function acesso(parcial: Partial<AcessoUsuario>): AcessoUsuario {
  return {
    bloqueado: false,
    assinaturaCancelada: false,
    deveTrocarSenha: false,
    somenteLeitura: false,
    acessoAssinatura: "liberado",
    motivoSomenteLeitura: null,
    toleranciaAteEm: null,
    diasRestantesTolerancia: null,
    acessoAteEm: null,
    ...parcial,
  };
}

describe("AssinaturaBanner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ acesso: null });
  });

  it("não renderiza nada sem acesso carregado", () => {
    render(<AssinaturaBanner />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("não renderiza nada liberado", () => {
    useAuthStore.setState({ acesso: acesso({}) });
    render(<AssinaturaBanner />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("tolerância mostra os dias restantes, a data e leva para o Plano", () => {
    useAuthStore.setState({
      acesso: acesso({
        acessoAssinatura: "tolerancia",
        diasRestantesTolerancia: 4,
        toleranciaAteEm: "2026-12-22T00:00:00.000Z",
      }),
    });
    render(<AssinaturaBanner />);
    expect(screen.getByRole("status")).toHaveTextContent("Pagamento em atraso");
    expect(screen.getByRole("status")).toHaveTextContent("por 4 dias");
    expect(screen.getByRole("status")).toHaveTextContent("até 22/12/2026");
    expect(screen.getByRole("status")).toHaveClass("assinatura-banner");
    fireEvent.click(screen.getByRole("button", { name: "Regularizar agora" }));
    expect(pushMock).toHaveBeenCalledWith("/app/configuracoes?aba=Plano");
  });

  it("somente leitura explica o motivo e oferece assinar", () => {
    useAuthStore.setState({
      acesso: acesso({
        somenteLeitura: true,
        acessoAssinatura: "somente_leitura",
        motivoSomenteLeitura: "teste_expirado",
      }),
    });
    render(<AssinaturaBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Conta somente para conferência",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "período de teste terminou",
    );
    expect(
      screen.getByRole("button", { name: "Assinar um plano" }),
    ).toBeInTheDocument();
  });

  it("cancelamento agendado mostra até quando o acesso vale", () => {
    useAuthStore.setState({
      acesso: acesso({
        assinaturaCancelada: true,
        acessoAssinatura: "cancelamento_agendado",
        acessoAteEm: "2027-01-10T00:00:00.000Z",
      }),
    });
    render(<AssinaturaBanner />);
    expect(screen.getByRole("status")).toHaveTextContent("Renovação cancelada");
    expect(screen.getByRole("status")).toHaveTextContent("até 10/01/2027");
  });
});
