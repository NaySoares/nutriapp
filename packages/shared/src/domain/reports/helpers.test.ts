import { describe, expect, it } from "vitest";
import {
  calcularEvolucaoClinica,
  calcularPacientesEmRisco,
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

describe("calcularEvolucaoClinica", () => {
  it("retorna zeros e null sem medições", () => {
    expect(calcularEvolucaoClinica([])).toEqual({
      pacientesComMedicoes: 0,
      pacientesComEvolucao: 0,
      variacaoMediaPesoKg: null,
      variacaoMediaImc: null,
    });
  });

  it("conta o paciente com uma só medição, sem evolução", () => {
    expect(
      calcularEvolucaoClinica([
        { pacienteId: "p1", data: "2026-12-05", pesoKg: 80, imc: 27.7 },
      ]),
    ).toEqual({
      pacientesComMedicoes: 1,
      pacientesComEvolucao: 0,
      variacaoMediaPesoKg: null,
      variacaoMediaImc: null,
    });
  });

  it("calcula a variação entre a primeira e a última medição do período", () => {
    expect(
      calcularEvolucaoClinica([
        { pacienteId: "p1", data: "2026-12-05", pesoKg: 80, imc: 27.7 },
        { pacienteId: "p1", data: "2026-12-20", pesoKg: 78.5, imc: 27.2 },
      ]),
    ).toEqual({
      pacientesComMedicoes: 1,
      pacientesComEvolucao: 1,
      variacaoMediaPesoKg: -1.5,
      variacaoMediaImc: -0.5,
    });
  });

  it("ordena por data e faz a média só dos pacientes com evolução", () => {
    expect(
      calcularEvolucaoClinica([
        { pacienteId: "p1", data: "2026-12-20", pesoKg: 78.5, imc: 27.2 },
        { pacienteId: "p1", data: "2026-12-05", pesoKg: 80, imc: 27.7 },
        { pacienteId: "p1", data: "2026-12-12", pesoKg: 79, imc: 27.4 },
        { pacienteId: "p2", data: "2026-12-10", pesoKg: 65, imc: 24 },
        { pacienteId: "p3", data: "2026-12-08", pesoKg: 90, imc: 30 },
        { pacienteId: "p3", data: "2026-12-28", pesoKg: 90.3, imc: 30.1 },
      ]),
    ).toEqual({
      pacientesComMedicoes: 3,
      pacientesComEvolucao: 2,
      variacaoMediaPesoKg: -0.6,
      variacaoMediaImc: -0.2,
    });
  });
});

describe("calcularPacientesEmRisco", () => {
  const pacientes = [
    { id: "p1", nome: "Nunca atendida", contato: "nunca" },
    { id: "p2", nome: "Retorno atrasado", contato: "atrasado" },
    { id: "p3", nome: "Retorno agendado", contato: "agendado" },
    { id: "p4", nome: "Dentro do intervalo", contato: "ok" },
  ];
  const atividade = new Map([
    ["p1", { ultimaConcluida: null, proximoAgendamento: null }],
    ["p2", { ultimaConcluida: "2026-10-01", proximoAgendamento: null }],
    ["p3", { ultimaConcluida: "2026-10-01", proximoAgendamento: "2026-12-15" }],
    ["p4", { ultimaConcluida: "2026-12-01", proximoAgendamento: null }],
  ]);

  it("marca quem nunca foi atendido e quem passou do intervalo sem retorno agendado", () => {
    const resultado = calcularPacientesEmRisco(
      pacientes,
      atividade,
      30,
      "2026-12-09"
    );
    expect(resultado.map((item) => item.id)).toEqual(["p1", "p2"]);
    expect(resultado[0]).toEqual({
      id: "p1",
      nome: "Nunca atendida",
      contato: "nunca",
      ultimaConsulta: null,
      diasSemConsulta: null,
      motivo: "nunca_atendido",
    });
    expect(resultado[1]?.motivo).toBe("sem_retorno");
    expect(resultado[1]?.diasSemConsulta).toBe(69);
  });

  it("não marca quem tem retorno agendado nem quem está dentro do intervalo", () => {
    const resultado = calcularPacientesEmRisco(
      pacientes,
      atividade,
      90,
      "2026-12-09"
    );
    expect(resultado.map((item) => item.id)).toEqual(["p1"]);
  });

  it("ordena quem nunca foi atendido primeiro, depois pelo maior tempo sem consulta", () => {
    const resultado = calcularPacientesEmRisco(
      [
        { id: "a", nome: "A", contato: "a" },
        { id: "b", nome: "B", contato: "b" },
        { id: "c", nome: "C", contato: "c" },
      ],
      new Map([
        ["a", { ultimaConcluida: "2026-11-01", proximoAgendamento: null }],
        ["b", { ultimaConcluida: null, proximoAgendamento: null }],
        ["c", { ultimaConcluida: "2026-09-01", proximoAgendamento: null }],
      ]),
      30,
      "2026-12-09"
    );
    expect(resultado.map((item) => item.id)).toEqual(["b", "c", "a"]);
  });
});
