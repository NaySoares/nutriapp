// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { HeaderApp } from "./header";
import { useHeaderStore } from "../../stores/header-store";

const apiMock = vi.hoisted(() => ({
  apiRequest: vi.fn(),
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

beforeEach(() => {
  // jsdom não implementa matchMedia; o ThemeToggle lê a preferência do
  // sistema na montagem (initTheme) quando não há tema salvo.
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
  // O sino carrega as notificações ao montar; sem API o erro é absorvido
  // pelo componente (só o contador fica vazio) e o teste segue.
  apiMock.apiRequest.mockRejectedValue(new Error("sem API"));
  useHeaderStore.getState().setConfig({
    title: "Ficha do paciente",
    subtitle: "João Silva",
    actions: <button type="button">Imprimir plano</button>,
  });
});

afterEach(() => {
  useHeaderStore.getState().reset();
  vi.clearAllMocks();
});

describe("HeaderApp (layout responsivo)", () => {
  it("renderiza título, subtítulo e ações", () => {
    const { unmount } = render(<HeaderApp onMenuClick={() => {}} />);
    expect(screen.getByText("Ficha do paciente")).toBeInTheDocument();
    expect(screen.getByText("João Silva")).toBeInTheDocument();
    expect(screen.getByText("Imprimir plano")).toBeInTheDocument();
    unmount();
  });

  it("o grupo do título ocupa o espaço livre e pode encolher (não empurra as ações para fora)", () => {
    const { container, unmount } = render(<HeaderApp onMenuClick={() => {}} />);
    const header = container.querySelector("header.topbar");
    expect(header).not.toBeNull();
    const titleGroup = header?.children[0];
    expect(titleGroup).toHaveClass("min-w-0");
    expect(titleGroup).toHaveClass("flex-1");
    unmount();
  });

  it("o grupo de ações nunca encolhe e pode quebrar de linha (o header cresce em altura em telas pequenas)", () => {
    const { container, unmount } = render(<HeaderApp onMenuClick={() => {}} />);
    const header = container.querySelector("header.topbar");
    expect(header).not.toBeNull();
    const actionsGroup = header?.children[1];
    expect(actionsGroup).toHaveClass("shrink-0");
    expect(actionsGroup).toHaveClass("flex-wrap");
    expect(actionsGroup).toHaveClass("ml-auto");
    unmount();
  });

  it("o botão de menu e os botões de tema/notificações nunca encolhem", () => {
    const { unmount } = render(<HeaderApp onMenuClick={() => {}} />);
    expect(screen.getByLabelText("Abrir menu")).toHaveClass("shrink-0");
    expect(screen.getByLabelText(/Alternar para modo/)).toHaveClass("shrink-0");
    expect(screen.getByLabelText("Notificações")).toHaveClass("shrink-0");
    unmount();
  });
});
