// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { THEME_STORAGE_KEY, useThemeStore } from "../stores/theme-store";
import { ThemeToggle } from "./theme-toggle";

describe("ThemeToggle", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    useThemeStore.setState({ theme: "light" });
  });

  it("mostra o botão para o modo escuro quando está claro", () => {
    render(<ThemeToggle />);
    expect(
      screen.getByRole("button", { name: "Alternar para modo escuro" }),
    ).toBeInTheDocument();
  });

  it("ao clicar, alterna para escuro e persiste a preferência", () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("button", { name: "Alternar para modo escuro" }));
    expect(useThemeStore.getState().theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(
      screen.getByRole("button", { name: "Alternar para modo claro" }),
    ).toBeInTheDocument();
  });
});
