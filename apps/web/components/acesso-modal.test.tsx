// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AvisoAcessoModal } from "./acesso-modal";

const { routerPushMock } = vi.hoisted(() => ({
  routerPushMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock, replace: vi.fn() }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AvisoAcessoModal — assinatura cancelada", () => {
  it("avisa e leva para a aba Plano das Configurações", () => {
    render(<AvisoAcessoModal tipo="sem-assinatura" onFechar={() => {}} />);

    expect(screen.getByText("Assinatura cancelada")).toBeInTheDocument();
    expect(
      screen.getByText(/não possui mais uma assinatura ativa/)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver assinatura" }));
    expect(routerPushMock).toHaveBeenCalledWith(
      "/app/configuracoes?aba=Plano"
    );
  });

  it("fecha com Continuar", () => {
    const onFechar = vi.fn();
    render(<AvisoAcessoModal tipo="sem-assinatura" onFechar={onFechar} />);

    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(onFechar).toHaveBeenCalled();
  });
});

describe("AvisoAcessoModal — conta bloqueada", () => {
  it("mostra o motivo e só sai para a página inicial", () => {
    const originalHref = window.location.href;
    render(
      <AvisoAcessoModal
        tipo="bloqueado"
        motivo="Uso indevido da conta."
      />
    );

    expect(screen.getByText("Conta bloqueada")).toBeInTheDocument();
    expect(
      screen.getByText("Motivo: Uso indevido da conta.")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Ver assinatura" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Continuar" })
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Ir para a página inicial" })
    );
    // jsdom não navega de verdade: o href continua o mesmo, mas o
    // clique não pode lançar erro.
    expect(window.location.href).toBe(originalHref);
  });

  it("não mostra linha de motivo quando não há motivo", () => {
    render(<AvisoAcessoModal tipo="bloqueado" motivo={null} />);

    expect(screen.queryByText(/Motivo:/)).not.toBeInTheDocument();
  });
});
