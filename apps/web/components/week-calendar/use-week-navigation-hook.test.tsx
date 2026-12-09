// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { DEFAULT_SETTINGS } from "@salgaapp/shared";
import { useWeekNavigation } from "./use-week-navigation";
import { useSettingsStore } from "../../stores/settings-store";

// Sem rede nos testes: o carregamento das configurações falha e o hook usa
// os padrões (primeiro dia domingo).
vi.mock("../../lib/api", () => ({
  apiRequest: vi.fn(async () => {
    throw new Error("sem rede");
  }),
}));

// "Hoje" fixo: 06/12/2026 (domingo), 15h30 UTC.
const FIXED_NOW = new Date(Date.UTC(2026, 11, 6, 15, 30, 0));

describe("useWeekNavigation.goToDate", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
    // Sem hook montado aqui: resetar fora do afterEach evita atualizar um
    // componente ainda montado fora de act().
    useSettingsStore.setState({ settings: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("começa na semana atual com o dia de hoje selecionado", () => {
    const { result } = renderHook(() => useWeekNavigation());

    expect(result.current.today).toBe("2026-12-06");
    expect(result.current.selectedDate).toBe("2026-12-06");
    expect(result.current.weekDates).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
  });

  it("move a semana exibida para a semana da data e a seleciona", () => {
    const { result } = renderHook(() => useWeekNavigation());

    act(() => {
      result.current.goToDate("2026-12-20");
    });

    expect(result.current.selectedDate).toBe("2026-12-20");
    expect(result.current.weekDates).toContain("2026-12-20");
    expect(result.current.weekDates[0]).toBe("2026-12-20");
  });

  it("volta semanas para uma data passada", () => {
    const { result } = renderHook(() => useWeekNavigation());

    act(() => {
      result.current.goToDate("2026-11-29");
    });

    expect(result.current.selectedDate).toBe("2026-11-29");
    expect(result.current.weekDates[0]).toBe("2026-11-29");
    expect(result.current.weekDates).toContain("2026-12-05");
  });

  it("não muda a semana quando a data já está nela", () => {
    const { result } = renderHook(() => useWeekNavigation());

    act(() => {
      result.current.goToDate("2026-12-09");
    });

    expect(result.current.selectedDate).toBe("2026-12-09");
    expect(result.current.weekDates[0]).toBe("2026-12-06");
  });

  it("começa a semana na segunda quando as configurações pedem segunda", () => {
    // Hoje é domingo (06/12/2026): com o primeiro dia na segunda, a semana
    // exibida começa na segunda anterior (30/11/2026), não no domingo.
    useSettingsStore.setState({
      settings: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "segunda" },
    });
    const { result } = renderHook(() => useWeekNavigation());

    expect(result.current.weekDates).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
  });
});
