// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { TourOnboarding, PASSOS_TOUR } from "./tour-onboarding";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.apiRequest.mockResolvedValue({ status: "ok", visto: true });
  // jsdom não implementa matchMedia nem scrollIntoView.
  window.matchMedia =
    window.matchMedia ??
    ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    }) as MediaQueryList);
  Element.prototype.scrollIntoView = vi.fn();
});

describe("TourOnboarding", () => {
  it("percorre os passos com Próximo e Concluir grava o visto", async () => {
    const onFechar = vi.fn();
    render(<TourOnboarding onFechar={onFechar} />);

    expect(
      screen.getByRole("dialog", { name: "Tour de boas-vindas" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Boas-vindas ao SalgaApp")).toBeInTheDocument();
    expect(
      screen.getByText(`Passo 1 de ${PASSOS_TOUR.length}`),
    ).toBeInTheDocument();

    for (let passo = 1; passo < PASSOS_TOUR.length; passo += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
      expect(
        screen.getByText(PASSOS_TOUR[passo]?.titulo ?? ''),
      ).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "Concluir" }));
    await waitFor(() => expect(onFechar).toHaveBeenCalled());
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/me/tour/visto",
      expect.objectContaining({ method: "POST", skipPersona: true }),
    );
  });

  it("Pular grava o visto e fecha", async () => {
    const onFechar = vi.fn();
    render(<TourOnboarding onFechar={onFechar} />);

    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    await waitFor(() => expect(onFechar).toHaveBeenCalled());
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/me/tour/visto",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("ESC fecha como pular, gravando o visto", async () => {
    const onFechar = vi.fn();
    render(<TourOnboarding onFechar={onFechar} />);

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(onFechar).toHaveBeenCalled());
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/me/tour/visto",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("falha ao gravar não prende a pessoa no tour", async () => {
    apiMock.apiRequest.mockRejectedValue(new Error("sem rede"));
    const onFechar = vi.fn();
    render(<TourOnboarding onFechar={onFechar} />);

    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    await waitFor(() => expect(onFechar).toHaveBeenCalled());
  });

  it("sem o elemento do passo na tela, mostra o cartão simples", async () => {
    render(<TourOnboarding onFechar={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(screen.getByText("Visão geral")).toBeInTheDocument();
    expect(document.querySelector(".tour-destaque")).not.toBeInTheDocument();
  });

  it("destaca o item do menu do passo quando ele está visível", async () => {
    render(
      <>
        <button type="button" data-tour="visao-geral">
          Visão geral
        </button>
        <TourOnboarding onFechar={vi.fn()} />
      </>,
    );
    const item = screen.getByRole("button", { name: "Visão geral" });
    item.getBoundingClientRect = () =>
      ({
        top: 100,
        left: 16,
        right: 228,
        bottom: 144,
        width: 212,
        height: 44,
        x: 16,
        y: 100,
        toJSON: () => ({}),
      }) as DOMRect;

    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    await waitFor(() =>
      expect(document.querySelector(".tour-destaque")).toBeInTheDocument(),
    );
  });
});
