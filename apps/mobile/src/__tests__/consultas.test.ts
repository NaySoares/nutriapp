import { describe, expect, it } from "vitest";

import { diasParaEscolher, rotuloDataConsulta } from "../consultas";
import { textosConsultas } from "../textos";

// 2026-12-21 é segunda-feira.
describe("dias para escolher consulta", () => {
  it("oferece só dias de atendimento, a partir de hoje", () => {
    const dias = diasParaEscolher({
      diasAtendimento: [1, 3, 5],
      horizonteDias: 60,
      quantidade: 4,
      hoje: "2026-12-21",
    });
    expect(dias.map((dia) => dia.data)).toEqual([
      "2026-12-21",
      "2026-12-23",
      "2026-12-25",
      "2026-12-28",
    ]);
    expect(dias[0]).toMatchObject({ hoje: true, diaSemana: "seg" });
  });

  it("sem dias de atendimento não oferece botão morto", () => {
    expect(
      diasParaEscolher({
        diasAtendimento: [],
        horizonteDias: 60,
        hoje: "2026-12-21",
      }),
    ).toEqual([]);
  });

  it("respeita o horizonte de marcação", () => {
    const dias = diasParaEscolher({
      diasAtendimento: [0, 1, 2, 3, 4, 5, 6],
      horizonteDias: 2,
      quantidade: 14,
      hoje: "2026-12-21",
    });
    expect(dias.map((dia) => dia.data)).toEqual([
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
    ]);
  });
});

describe("rótulo da data da consulta", () => {
  it("hoje, amanhã e data por extenso", () => {
    expect(rotuloDataConsulta("2026-12-21", "2026-12-21")).toBe("Hoje");
    expect(rotuloDataConsulta("2026-12-22", "2026-12-21")).toBe("Amanhã");
    expect(rotuloDataConsulta("2026-12-23", "2026-12-21")).toBe(
      "quarta-feira, 23 de dezembro",
    );
  });
});

describe("textos das consultas", () => {
  it("pausa acolhe sem expor motivo financeiro e mantém o cancelar", () => {
    const todos = [
      textosConsultas.pausadoTitulo,
      textosConsultas.pausadoDescricao,
      textosConsultas.dentroDoPrazo(24),
    ].join(" ");
    expect(todos).not.toMatch(/assinatura|pagamento|fatura|plano vencido/i);
    expect(textosConsultas.pausadoDescricao).toContain("cancelar segue");
    expect(textosConsultas.pausadoDescricao).toContain("já marcadas");
  });

  it("antecedência 0 e 1 hora têm texto próprio, sem '0 horas'", () => {
    expect(textosConsultas.form.antecedencia(0)).toContain(
      "próximo horário livre",
    );
    expect(textosConsultas.form.antecedencia(1)).toContain("1 hora de");
    expect(textosConsultas.form.antecedencia(48)).toContain("48 horas de");
    expect(textosConsultas.form.prazo(1)).toContain("1 hora de");
    expect(textosConsultas.dentroDoPrazo(1)).toContain("menos de 1 hora");
  });

  it("não promete aviso push no aparelho", () => {
    const todos = JSON.stringify(textosConsultas);
    expect(todos).not.toMatch(/push|notificação no celular|avisaremos/i);
    expect(textosConsultas.lembrete(24)).toContain("24 horas antes");
  });
});
