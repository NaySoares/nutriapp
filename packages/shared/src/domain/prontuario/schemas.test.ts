import { describe, expect, it } from "vitest";
import { prontuarioUpsertSchema } from "@salgaapp/shared";

describe("prontuarioUpsertSchema", () => {
  it("aceita o prontuário completo", () => {
    const result = prontuarioUpsertSchema.safeParse({
      nivelAtividade: "Moderadamente ativo",
      esporte: "Musculação",
      frequenciaSemanal: "4 vezes por semana",
      duracaoMediaMin: 60,
      tempoSentado: "8 horas",
      sonoHoras: 7,
      aguaLitros: 2.0,
      alergias: ["Leite e derivados"],
      medicamentos: "Nenhum medicamento informado.",
      precaucoes: "Investigar desconforto gastrointestinal.",
      anamnese: "Prefere refeições práticas.",
    });
    expect(result.success).toBe(true);
  });

  it("aceita parcial e null para limpar um campo", () => {
    const result = prontuarioUpsertSchema.safeParse({
      esporte: null,
      alergias: [],
    });
    expect(result.success).toBe(true);
  });

  it("rejeita nível de atividade fora da lista", () => {
    const result = prontuarioUpsertSchema.safeParse({
      nivelAtividade: "Super ativo",
    });
    expect(result.success).toBe(false);
  });

  it("rejeita sono fora de 0–24 h e água fora de 0–15 L", () => {
    expect(prontuarioUpsertSchema.safeParse({ sonoHoras: 25 }).success).toBe(
      false,
    );
    expect(prontuarioUpsertSchema.safeParse({ sonoHoras: -1 }).success).toBe(
      false,
    );
    expect(prontuarioUpsertSchema.safeParse({ aguaLitros: 16 }).success).toBe(
      false,
    );
  });

  it("rejeita mais de 20 alergias e alergia vazia", () => {
    expect(
      prontuarioUpsertSchema.safeParse({
        alergias: Array.from({ length: 21 }, (_, i) => `Alergia ${i}`),
      }).success,
    ).toBe(false);
    expect(
      prontuarioUpsertSchema.safeParse({ alergias: [""] }).success,
    ).toBe(false);
  });

  it("rejeita objeto vazio", () => {
    expect(prontuarioUpsertSchema.safeParse({}).success).toBe(false);
  });
});
