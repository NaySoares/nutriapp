import { describe, expect, it } from "vitest";
import {
  contarSemRetornoMaisDe7Dias,
  detalheRisco,
  formatarEixoGrafico,
  formatarMoeda,
  formatarVariacaoPercentual,
  hojeLocal,
  intervaloDoMes,
  rotuloMes,
  rotuloMesCurto,
  rotulosEixoGrafico,
  variacaoPercentual,
} from "./dashboard-utils";

describe("dashboard-utils", () => {
  it("hojeLocal e intervaloDoMes cobrem do dia 1 até hoje", () => {
    expect(hojeLocal(new Date(2026, 11, 9))).toBe("2026-12-09");
    expect(intervaloDoMes("2026-12-09")).toEqual({
      inicio: "2026-12-01",
      fim: "2026-12-09",
    });
  });

  it("rotula meses em pt-BR", () => {
    expect(rotuloMes("2026-12")).toBe("Dezembro de 2026");
    expect(rotuloMes("2026-01")).toBe("Janeiro de 2026");
    expect(rotuloMesCurto("2026-12")).toBe("dez/26");
    expect(rotuloMesCurto("2026-01")).toBe("jan/26");
  });

  it("formata moeda sem centavos", () => {
    expect(formatarMoeda(8450)).toBe("R$ 8.450");
    expect(formatarMoeda(0)).toBe("R$ 0");
  });

  it("variação percentual é null sem base no mês anterior", () => {
    expect(variacaoPercentual(8450, 7520)).toBeCloseTo(0.1237, 4);
    expect(variacaoPercentual(7000, 7520)).toBeCloseTo(-0.0691, 4);
    expect(variacaoPercentual(8450, 0)).toBeNull();
    expect(variacaoPercentual(0, 0)).toBeNull();
    expect(formatarVariacaoPercentual(0.124)).toBe("+12,4%");
    expect(formatarVariacaoPercentual(-0.031)).toBe("-3,1%");
    expect(formatarVariacaoPercentual(null)).toBe("—");
  });

  it("conta sem retorno há mais de 7 dias (nunca atendido não conta)", () => {
    const emRisco = [
      {
        id: "1",
        nome: "A",
        contato: "a@example.com",
        ultimaConsulta: "2026-11-20",
        diasSemConsulta: 19,
        motivo: "sem_retorno",
      },
      {
        id: "2",
        nome: "B",
        contato: "b@example.com",
        ultimaConsulta: "2026-12-05",
        diasSemConsulta: 4,
        motivo: "sem_retorno",
      },
      {
        id: "3",
        nome: "C",
        contato: "c@example.com",
        ultimaConsulta: null,
        diasSemConsulta: null,
        motivo: "nunca_atendido",
      },
    ] as const;
    expect(contarSemRetornoMaisDe7Dias([...emRisco])).toBe(1);
  });

  it("detalhe do risco mostra a última consulta ou nunca atendido", () => {
    expect(
      detalheRisco({
        id: "1",
        nome: "A",
        contato: "a@example.com",
        ultimaConsulta: "2026-11-20",
        diasSemConsulta: 19,
        motivo: "sem_retorno",
      }),
    ).toEqual({ detalhe: "Última consulta em 20/11/2026", dias: "19 dias" });
    expect(
      detalheRisco({
        id: "3",
        nome: "C",
        contato: "c@example.com",
        ultimaConsulta: null,
        diasSemConsulta: null,
        motivo: "nunca_atendido",
      }),
    ).toEqual({ detalhe: "Nunca atendido", dias: "—" });
  });

  it("rótulos do eixo do gráfico são compactos e ordenados", () => {
    expect(formatarEixoGrafico(12000)).toBe("12k");
    expect(formatarEixoGrafico(850)).toBe("850");
    expect(formatarEixoGrafico(0)).toBe("0");
    expect(rotulosEixoGrafico(12000)).toEqual(["12k", "8k", "4k", "0"]);
    expect(rotulosEixoGrafico(0)).toEqual(["0", "0", "0", "0"]);
  });
});
