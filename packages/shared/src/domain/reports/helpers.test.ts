import { describe, expect, it } from "vitest";
import {
  calcularTaxa,
  calcularTaxaOcupacao,
  diasDeAtendimentoNoPeriodo,
  diasEntre,
  mesesNoPeriodo,
  minutosExpedientePorDia,
} from "./helpers.js";

describe("diasEntre", () => {
  it("conta dias inteiros entre duas datas", () => {
    expect(diasEntre("2026-12-01", "2026-12-01")).toBe(0);
    expect(diasEntre("2026-11-01", "2026-12-01")).toBe(30);
    expect(diasEntre("2026-02-27", "2026-03-01")).toBe(2);
  });
});

describe("diasDeAtendimentoNoPeriodo", () => {
  it("conta só os dias da semana configurados (seg–sex)", () => {
    // 2026-12-07 é segunda; 2026-12-13 é domingo.
    expect(diasDeAtendimentoNoPeriodo("2026-12-07", "2026-12-13", [1, 2, 3, 4, 5])).toBe(5);
    expect(diasDeAtendimentoNoPeriodo("2026-12-07", "2026-12-13", [0, 6])).toBe(2);
    expect(diasDeAtendimentoNoPeriodo("2026-12-12", "2026-12-12", [1, 2, 3, 4, 5])).toBe(0);
  });
});

describe("minutosExpedientePorDia", () => {
  it("calcula a duração do expediente em minutos", () => {
    expect(minutosExpedientePorDia("08:00", "18:00")).toBe(600);
    expect(minutosExpedientePorDia("08:30", "12:00")).toBe(210);
  });

  it("retorna 0 quando o fim não é depois do início", () => {
    expect(minutosExpedientePorDia("18:00", "08:00")).toBe(0);
    expect(minutosExpedientePorDia("08:00", "08:00")).toBe(0);
  });
});

describe("calcularTaxa", () => {
  it("retorna a taxa com 1 casa decimal", () => {
    expect(calcularTaxa(1, 3)).toBe(33.3);
    expect(calcularTaxa(86, 100)).toBe(86);
  });

  it("retorna null sem base para o cálculo", () => {
    expect(calcularTaxa(0, 0)).toBeNull();
  });
});

describe("calcularTaxaOcupacao", () => {
  it("retorna null sem capacidade no período", () => {
    expect(calcularTaxaOcupacao(100, 0)).toBeNull();
  });
});

describe("mesesNoPeriodo", () => {
  it("lista os meses cobertos, inclusive", () => {
    expect(mesesNoPeriodo("2026-10-15", "2026-12-03")).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(mesesNoPeriodo("2026-12-01", "2026-12-31")).toEqual(["2026-12"]);
    expect(mesesNoPeriodo("2026-11-30", "2027-01-02")).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
    ]);
  });
});
