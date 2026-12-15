import { describe, expect, it } from "vitest";
import {
  dataVencimentoRecorrencia,
  derivarStatusLancamento,
  hojeNoFuso,
  horaNoFuso,
  intervaloDoMes,
  listarMeses,
  mesAnterior,
  mesAtual,
  ultimoDiaDoMes,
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

describe("dataVencimentoRecorrencia", () => {
  it("usa o dia configurado quando o mês tem o dia", () => {
    expect(dataVencimentoRecorrencia("2026-12", 10)).toBe("2026-12-10");
    expect(dataVencimentoRecorrencia("2026-12", 31)).toBe("2026-12-31");
  });

  it("limita ao último dia em meses mais curtos", () => {
    expect(dataVencimentoRecorrencia("2026-02", 31)).toBe("2026-02-28");
    expect(dataVencimentoRecorrencia("2028-02", 31)).toBe("2028-02-29");
    expect(dataVencimentoRecorrencia("2026-04", 31)).toBe("2026-04-30");
  });

  it("ultimoDiaDoMes cobre fevereiro bissexto e comum", () => {
    expect(ultimoDiaDoMes("2028-02")).toBe(29);
    expect(ultimoDiaDoMes("2026-02")).toBe(28);
    expect(ultimoDiaDoMes("2026-12")).toBe(31);
  });
});

describe("mesAnterior e listarMeses", () => {
  it("volta um mês, virando o ano", () => {
    expect(mesAnterior("2026-12")).toBe("2026-11");
    expect(mesAnterior("2026-01")).toBe("2025-12");
  });

  it("lista os últimos N meses do mais antigo ao mais recente", () => {
    expect(listarMeses("2026-12", 3)).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(listarMeses("2026-01", 3)).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
    ]);
    expect(listarMeses("2026-12", 1)).toEqual(["2026-12"]);
  });
});

describe("horaNoFuso", () => {
  it("devolve HH:MM no fuso informado", () => {
    // 2026-12-09T15:30:00Z = 12:30 em America/Sao_Paulo (UTC-3).
    expect(horaNoFuso("America/Sao_Paulo", new Date("2026-12-09T15:30:00Z"))).toBe(
      "12:30"
    );
    expect(horaNoFuso("UTC", new Date("2026-12-09T15:30:00Z"))).toBe("15:30");
  });

  it("usa America/Sao_Paulo como padrão", () => {
    expect(horaNoFuso(undefined, new Date("2026-12-09T15:30:00Z"))).toBe(
      "12:30"
    );
  });
});

import {
  iniciaisPacienteRecibo,
  normalizarCodigoVerificadorRecibo,
} from "./helpers.js";

describe("normalizarCodigoVerificadorRecibo", () => {
  const canonico = "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP";

  it("aceita a forma canônica, minúsculas, sem hífens e sem prefixo", () => {
    expect(normalizarCodigoVerificadorRecibo(canonico)).toBe(canonico);
    expect(normalizarCodigoVerificadorRecibo(canonico.toLowerCase())).toBe(
      canonico,
    );
    expect(normalizarCodigoVerificadorRecibo("SALG7K2PQX4ABCDEFGHJKMNP")).toBe(
      canonico,
    );
    expect(normalizarCodigoVerificadorRecibo("7k2p qx4a bcde fghj kmnp")).toBe(
      canonico,
    );
  });

  it("recusa formato inválido (curto, longo, caractere fora do base32)", () => {
    expect(normalizarCodigoVerificadorRecibo("SALG-7K2P-QX4A")).toBeNull();
    expect(
      normalizarCodigoVerificadorRecibo("SALG-7K2P-QX4A-BCDE-FGHJ-KMNP-PQRS"),
    ).toBeNull();
    // 0, 1, 8 e 9 não existem no alfabeto base32 usado.
    expect(
      normalizarCodigoVerificadorRecibo("SALG-7K2P-QX4A-BCDE-FGHJ-KMN0"),
    ).toBeNull();
    expect(normalizarCodigoVerificadorRecibo("")).toBeNull();
    expect(normalizarCodigoVerificadorRecibo("recibo-123")).toBeNull();
  });
});

describe("iniciaisPacienteRecibo", () => {
  it("mostra só as iniciais do primeiro e do último nome", () => {
    expect(iniciaisPacienteRecibo("Maria Clara Silva")).toBe("M. S.");
    expect(iniciaisPacienteRecibo("Maria")).toBe("M.");
    expect(iniciaisPacienteRecibo(null)).toBeNull();
    expect(iniciaisPacienteRecibo("  ")).toBeNull();
  });
});
