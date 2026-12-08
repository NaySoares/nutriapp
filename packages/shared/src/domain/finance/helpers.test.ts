import { describe, expect, it } from "vitest";
import {
  derivarStatusLancamento,
  hojeNoFuso,
  intervaloDoMes,
  mesAtual,
} from "./helpers.js";

describe("derivarStatusLancamento", () => {
  it("pago continua pago mesmo vencido", () => {
    expect(derivarStatusLancamento("pago", "2026-11-01", "2026-12-08")).toBe(
      "pago",
    );
  });

  it("pendente com vencimento passado é vencido", () => {
    expect(
      derivarStatusLancamento("pendente", "2026-12-07", "2026-12-08"),
    ).toBe("vencido");
  });

  it("pendente com vencimento hoje ainda é pendente", () => {
    expect(
      derivarStatusLancamento("pendente", "2026-12-08", "2026-12-08"),
    ).toBe("pendente");
  });

  it("pendente com vencimento futuro é pendente", () => {
    expect(
      derivarStatusLancamento("pendente", "2026-12-20", "2026-12-08"),
    ).toBe("pendente");
  });
});

describe("intervaloDoMes", () => {
  it("dezembro tem 31 dias", () => {
    expect(intervaloDoMes("2026-12")).toEqual({
      inicio: "2026-12-01",
      fim: "2026-12-31",
    });
  });

  it("fevereiro de ano bissexto tem 29 dias", () => {
    expect(intervaloDoMes("2028-02")).toEqual({
      inicio: "2028-02-01",
      fim: "2028-02-29",
    });
  });

  it("fevereiro de ano comum tem 28 dias", () => {
    expect(intervaloDoMes("2026-02")).toEqual({
      inicio: "2026-02-01",
      fim: "2026-02-28",
    });
  });
});

describe("hojeNoFuso e mesAtual", () => {
  it("usa o fuso do consultório (America/Sao_Paulo, UTC-3)", () => {
    // 2026-12-08 01:00 UTC ainda é 2026-12-07 em São Paulo.
    const agora = new Date("2026-12-08T01:00:00.000Z");
    expect(hojeNoFuso("America/Sao_Paulo", agora)).toBe("2026-12-07");
    expect(mesAtual("America/Sao_Paulo", agora)).toBe("2026-12");
  });
});
