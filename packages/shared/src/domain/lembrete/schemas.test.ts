import { describe, expect, it } from "vitest";
import { lembreteCreateSchema, lembreteUpdateSchema } from "@salgaapp/shared";

describe("lembreteCreateSchema", () => {
  it("aceita título com data e sem data", () => {
    expect(
      lembreteCreateSchema.safeParse({
        titulo: "Revisar tolerância ao plano",
        data: "2026-12-20",
      }).success,
    ).toBe(true);
    expect(
      lembreteCreateSchema.safeParse({ titulo: "Ligar para a paciente" })
        .success,
    ).toBe(true);
  });

  it("rejeita título vazio, título longo demais e data inválida", () => {
    expect(lembreteCreateSchema.safeParse({ titulo: "  " }).success).toBe(
      false,
    );
    expect(
      lembreteCreateSchema.safeParse({ titulo: "x".repeat(121) }).success,
    ).toBe(false);
    expect(
      lembreteCreateSchema.safeParse({
        titulo: "Lembrete",
        data: "20/12/2026",
      }).success,
    ).toBe(false);
  });
});

describe("lembreteUpdateSchema", () => {
  it("aceita marcar e desmarcar concluído", () => {
    expect(lembreteUpdateSchema.safeParse({ concluido: true }).success).toBe(
      true,
    );
    expect(lembreteUpdateSchema.safeParse({ concluido: false }).success).toBe(
      true,
    );
  });

  it("rejeita objeto vazio", () => {
    expect(lembreteUpdateSchema.safeParse({}).success).toBe(false);
  });
});
