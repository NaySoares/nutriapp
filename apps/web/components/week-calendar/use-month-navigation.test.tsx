// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { DEFAULT_SETTINGS } from "@salgaapp/shared";
import {
  addMonths,
  rotuloMes,
  useMonthNavigation,
} from "./use-month-navigation";
import { useSettingsStore } from "../../stores/settings-store";

// Sem rede nos testes: o carregamento das configurações falha e o hook usa
// os padrões (primeiro dia domingo, fuso America/Sao_Paulo).
vi.mock("../../lib/api", () => ({
  apiRequest: vi.fn(async () => {
    throw new Error("sem rede");
  }),
}));

// "Hoje" fixo: 06/12/2026 (domingo), 15h30 UTC — 12h30 no fuso do consultório.
const FIXED_NOW = new Date(Date.UTC(2026, 11, 6, 15, 30, 0));

describe("addMonths", () => {
  it("soma meses dentro do mesmo ano", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", 11)).toBe("2026-12");
  });

  it("subtrai meses com valor negativo", () => {
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-12", -12)).toBe("2025-12");
  });

  it("não altera o mês com zero", () => {
    expect(addMonths("2026-12", 0)).toBe("2026-12");
  });

  it("atravessa a virada de ano nos dois sentidos", () => {
    expect(addMonths("2026-12", 2)).toBe("2027-02");
    expect(addMonths("2027-01", -2)).toBe("2026-11");
  });
});

describe("rotuloMes", () => {
  it("formata como 'Dezembro de 2026'", () => {
    expect(rotuloMes("2026-12")).toBe("Dezembro de 2026");
    expect(rotuloMes("2027-01")).toBe("Janeiro de 2027");
  });

  it("devolve vazio para mês inválido", () => {
    expect(rotuloMes("")).toBe("");
  });
});

describe("useMonthNavigation", () => {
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

  it("começa no mês atual, com a grade de dezembro de 2026", () => {
    const { result } = renderHook(() => useMonthNavigation());

    expect(result.current.today).toBe("2026-12-06");
    expect(result.current.displayedMonth).toBe("2026-12");
    expect(result.current.monthLabel).toBe("Dezembro de 2026");
    expect(result.current.monthWeeks).toHaveLength(5);
    expect(result.current.monthWeeks[0]![0]).toBe("2026-11-29");
    expect(result.current.monthWeeks[4]![6]).toBe("2027-01-02");
    expect(result.current.weekdayHeaders).toEqual([
      "Dom",
      "Seg",
      "Ter",
      "Qua",
      "Qui",
      "Sex",
      "Sáb",
    ]);
  });

  it("avança e volta meses, e 'Hoje' retorna ao mês atual", () => {
    const { result } = renderHook(() => useMonthNavigation());

    act(() => {
      result.current.goToNextMonth();
    });
    expect(result.current.displayedMonth).toBe("2027-01");
    expect(result.current.monthLabel).toBe("Janeiro de 2027");

    act(() => {
      result.current.goToPreviousMonth();
      result.current.goToPreviousMonth();
    });
    expect(result.current.displayedMonth).toBe("2026-11");
    expect(result.current.monthLabel).toBe("Novembro de 2026");

    act(() => {
      result.current.goToToday();
    });
    expect(result.current.displayedMonth).toBe("2026-12");
  });

  it("ordena o cabeçalho a partir de segunda quando configurado", () => {
    useSettingsStore.setState({
      settings: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "segunda" },
    });
    const { result } = renderHook(() => useMonthNavigation());

    expect(result.current.weekdayHeaders).toEqual([
      "Seg",
      "Ter",
      "Qua",
      "Qui",
      "Sex",
      "Sáb",
      "Dom",
    ]);
    expect(result.current.monthWeeks[0]![0]).toBe("2026-11-30");
  });
});
