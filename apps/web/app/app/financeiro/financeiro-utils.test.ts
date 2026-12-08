import { describe, expect, it } from "vitest";
import {
  agruparReceitasPorSemana,
  formatarData,
  hojeLocal,
  mesAtualLocal,
  rotuloMes,
  ultimosMeses,
  iniciaisDoNome,
} from "./financeiro-utils";

describe("mesAtualLocal e rotuloMes", () => {
  it("formata o mês atual e o rótulo em pt-BR", () => {
    expect(mesAtualLocal(new Date(2026, 11, 8))).toBe("2026-12");
    expect(rotuloMes("2026-12")).toBe("Dezembro de 2026");
    expect(rotuloMes("2026-01")).toBe("Janeiro de 2026");
  });
});

describe("ultimosMeses", () => {
  it("lista os últimos meses do mais recente ao mais antigo, virando o ano", () => {
    const meses = ultimosMeses(3, new Date(2026, 0, 15));
    expect(meses.map((mes) => mes.value)).toEqual([
      "2026-01",
      "2025-12",
      "2025-11",
    ]);
    expect(meses[0]?.label).toBe("Janeiro de 2026");
  });
});

describe("agruparReceitasPorSemana", () => {
  it("soma só receitas pagas, por semana do mês", () => {
    const faixas = agruparReceitasPorSemana(
      [
        {
          data: "2026-12-02",
          valor: 220,
          tipo: "receita",
          status: "pago",
        },
        {
          data: "2026-12-05",
          valor: 100,
          tipo: "receita",
          status: "pendente",
        },
        {
          data: "2026-12-10",
          valor: 150,
          tipo: "receita",
          status: "pago",
        },
        {
          data: "2026-12-12",
          valor: 500,
          tipo: "despesa",
          status: "pago",
        },
        {
          data: "2026-12-25",
          valor: 80,
          tipo: "receita",
          status: "pago",
        },
      ],
      "2026-12",
    );
    expect(faixas).toEqual([
      { rotulo: "01–07", valor: 220 },
      { rotulo: "08–14", valor: 150 },
      { rotulo: "15–21", valor: 0 },
      { rotulo: "22–31", valor: 80 },
    ]);
  });
});

describe("formatarData e iniciaisDoNome", () => {
  it("formata data e iniciais", () => {
    expect(formatarData("2026-12-08")).toBe("08/12/2026");
    expect(iniciaisDoNome("Maria Silva")).toBe("MS");
    expect(iniciaisDoNome("Ana")).toBe("A");
    expect(iniciaisDoNome(null)).toBe("—");
  });

  it("hojeLocal usa o relógio local", () => {
    expect(hojeLocal(new Date(2026, 11, 8, 10, 30))).toBe("2026-12-08");
  });
});
