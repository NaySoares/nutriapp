import { describe, expect, it } from "vitest";
import { measurementCreateSchema, measurementUpdateSchema } from "./schemas.js";

function amanhaIso(): string {
  const amanha = new Date();
  amanha.setUTCDate(amanha.getUTCDate() + 1);
  return amanha.toISOString().slice(0, 10);
}

function hojeIso(): string {
  return new Date().toISOString().slice(0, 10);
}

describe("measurementCreateSchema", () => {
  const base = {
    data: hojeIso(),
    pesoKg: 70,
    alturaCm: 165,
    nivelAtividade: "moderado" as const,
  };

  it("aceita uma medição válida com circunferências e dobras", () => {
    expect(
      measurementCreateSchema.safeParse({
        ...base,
        circunferencias: { cintura: 78, quadril: 102 },
        dobrasCutaneas: { tricipital: 20, subescapular: 18 },
        observacao: "Primeira avaliação.",
      }).success,
    ).toBe(true);
  });

  it("rejeita data futura", () => {
    const result = measurementCreateSchema.safeParse({
      ...base,
      data: amanhaIso(),
    });
    expect(result.success).toBe(false);
  });

  it("aceita a data de hoje", () => {
    expect(measurementCreateSchema.safeParse(base).success).toBe(true);
  });

  it("rejeita peso e altura fora das faixas", () => {
    expect(
      measurementCreateSchema.safeParse({ ...base, pesoKg: 1 }).success,
    ).toBe(false);
    expect(
      measurementCreateSchema.safeParse({ ...base, alturaCm: 251 }).success,
    ).toBe(false);
  });
});

describe("measurementUpdateSchema", () => {
  it("exige ao menos um campo", () => {
    expect(measurementUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("aceita atualização parcial e consultaId null para desvincular", () => {
    expect(
      measurementUpdateSchema.safeParse({ pesoKg: 69, consultaId: null })
        .success,
    ).toBe(true);
  });

  it("rejeita data futura na atualização", () => {
    expect(
      measurementUpdateSchema.safeParse({ data: amanhaIso() }).success,
    ).toBe(false);
  });
});
