import { describe, expect, it } from "vitest";
import {
  coordenadasGraficoPeso,
  ordenarPontosEvolucaoPeso,
  resumirEvolucaoPeso,
} from "./evolucao.js";
import {
  documentoPacienteInputSchema,
  registroSaudeInputSchema,
} from "./schemas.js";

describe("registro de saúde do paciente", () => {
  it("aceita anotação só com peso e normaliza os vazios para null", () => {
    const resultado = registroSaudeInputSchema.parse({
      data: "2026-12-18",
      pesoKg: 72.4,
      sintomas: "  ",
    });
    expect(resultado.pesoKg).toBe(72.4);
    expect(resultado.cinturaCm).toBeNull();
    expect(resultado.sintomas).toBeNull();
  });

  it("aceita bem-estar sem peso (sono e disposição)", () => {
    const resultado = registroSaudeInputSchema.parse({
      data: "2026-12-18",
      sonoHoras: 7.5,
      qualidadeSono: 4,
      disposicao: 3,
    });
    expect(resultado.qualidadeSono).toBe(4);
  });

  it("recusa anotação vazia com mensagem acolhedora", () => {
    const resultado = registroSaudeInputSchema.safeParse({
      data: "2026-12-18",
    });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.message).toContain(
        "Anote pelo menos uma coisa",
      );
    }
  });

  it("recusa data futura, peso fora da faixa e nível fora de 1–5", () => {
    expect(
      registroSaudeInputSchema.safeParse({ data: "2999-01-01", pesoKg: 70 })
        .success,
    ).toBe(false);
    expect(
      registroSaudeInputSchema.safeParse({ data: "2026-12-18", pesoKg: 900 })
        .success,
    ).toBe(false);
    expect(
      registroSaudeInputSchema.safeParse({
        data: "2026-12-18",
        disposicao: 6,
      }).success,
    ).toBe(false);
    expect(
      registroSaudeInputSchema.safeParse({
        data: "2026-12-18",
        sonoHoras: 30,
      }).success,
    ).toBe(false);
  });
});

describe("documento do paciente", () => {
  it("exige título e assume exame como tipo padrão", () => {
    const resultado = documentoPacienteInputSchema.parse({
      titulo: "  Exame de sangue  ",
    });
    expect(resultado.titulo).toBe("Exame de sangue");
    expect(resultado.tipo).toBe("exame");
    expect(resultado.dataDocumento).toBeNull();
    expect(documentoPacienteInputSchema.safeParse({ titulo: " " }).success).toBe(
      false,
    );
  });
});

describe("evolução de peso", () => {
  const pontos = [
    { data: "2026-12-10", pesoKg: 74, origem: "consulta" as const },
    { data: "2026-11-20", pesoKg: 76.25, origem: "paciente" as const },
    { data: "2026-12-10", pesoKg: 74.6, origem: "paciente" as const },
  ];

  it("ordena por data e põe a consulta depois no mesmo dia", () => {
    expect(
      ordenarPontosEvolucaoPeso(pontos).map(
        (ponto) => `${ponto.data}:${ponto.origem}`,
      ),
    ).toEqual([
      "2026-11-20:paciente",
      "2026-12-10:paciente",
      "2026-12-10:consulta",
    ]);
  });

  it("resume último peso e variação desde o primeiro ponto", () => {
    expect(resumirEvolucaoPeso(pontos)).toEqual({
      ultimoPesoKg: 74,
      ultimaData: "2026-12-10",
      variacaoKg: -2.25,
      desdeData: "2026-11-20",
      totalPontos: 3,
    });
  });

  it("sem pontos ou com um ponto só, não inventa variação", () => {
    expect(resumirEvolucaoPeso([]).variacaoKg).toBeNull();
    const um = resumirEvolucaoPeso([pontos[0]!]);
    expect(um.ultimoPesoKg).toBe(74);
    expect(um.variacaoKg).toBeNull();
  });

  it("coordenadas do gráfico ficam dentro da área, com folga", () => {
    const coordenadas = coordenadasGraficoPeso(pontos, 300, 120);
    expect(coordenadas).toHaveLength(3);
    for (const { x, y } of coordenadas) {
      expect(x).toBeGreaterThanOrEqual(8);
      expect(x).toBeLessThanOrEqual(292);
      expect(y).toBeGreaterThan(8);
      expect(y).toBeLessThan(112);
    }
    // Peso maior fica mais alto no gráfico (y menor).
    expect(coordenadas[0]!.y).toBeLessThan(coordenadas[2]!.y);
    expect(coordenadasGraficoPeso([], 300, 120)).toEqual([]);
    expect(coordenadasGraficoPeso([pontos[0]!], 300, 120)[0]?.x).toBe(150);
  });
});
