// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { THEME_STORAGE_KEY, resolveInitialTheme, useThemeStore } from "./theme-store";

function mockMatchMedia(dark: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: dark && query === "(prefers-color-scheme: dark)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("resolveInitialTheme", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockMatchMedia(false);
  });

  it("usa o tema salvo quando existe", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    expect(resolveInitialTheme()).toBe("dark");
  });

  it("sem tema salvo, segue a preferência do sistema (escuro)", () => {
    mockMatchMedia(true);
    expect(resolveInitialTheme()).toBe("dark");
  });

  it("sem tema salvo e sem preferência escura, volta claro", () => {
    expect(resolveInitialTheme()).toBe("light");
  });

  it("ignora valor salvo inválido e segue o sistema", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "azul");
    expect(resolveInitialTheme()).toBe("light");
  });
});

describe("useThemeStore", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockMatchMedia(false);
    document.documentElement.removeAttribute("data-theme");
    useThemeStore.setState({ theme: "light" });
  });

  it("começa claro", () => {
    expect(useThemeStore.getState().theme).toBe("light");
  });

  it("initTheme aplica o tema salvo no <html>", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    useThemeStore.getState().initTheme();
    expect(useThemeStore.getState().theme).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("setTheme persiste e aplica no <html>", () => {
    useThemeStore.getState().setTheme("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("toggleTheme alterna claro/escuro e persiste", () => {
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe("light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });
});
