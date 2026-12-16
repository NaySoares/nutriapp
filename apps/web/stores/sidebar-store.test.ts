// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  SIDEBAR_STORAGE_KEY,
  resolveInitialSidebar,
  useSidebarStore,
} from "./sidebar-store";

describe("resolveInitialSidebar", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("começa expandida sem preferência salva", () => {
    expect(resolveInitialSidebar()).toBe(false);
  });

  it("usa a preferência recolhida salva", () => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, "recolhida");
    expect(resolveInitialSidebar()).toBe(true);
  });

  it("ignora valor salvo inválido e começa expandida", () => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, "talvez");
    expect(resolveInitialSidebar()).toBe(false);
  });
});

describe("useSidebarStore", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-sidebar");
    useSidebarStore.setState({ recolhida: false });
  });

  it("initSidebar aplica a preferência salva no <html>", () => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, "recolhida");
    useSidebarStore.getState().initSidebar();
    expect(useSidebarStore.getState().recolhida).toBe(true);
    expect(document.documentElement.getAttribute("data-sidebar")).toBe(
      "recolhida",
    );
  });

  it("alternarRecolhida recolhe, persiste e reflete no <html>", () => {
    useSidebarStore.getState().alternarRecolhida();
    expect(useSidebarStore.getState().recolhida).toBe(true);
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe(
      "recolhida",
    );
    expect(document.documentElement.getAttribute("data-sidebar")).toBe(
      "recolhida",
    );

    useSidebarStore.getState().alternarRecolhida();
    expect(useSidebarStore.getState().recolhida).toBe(false);
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe(
      "expandida",
    );
    expect(document.documentElement.getAttribute("data-sidebar")).toBe(
      "expandida",
    );
  });
});
