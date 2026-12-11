import { describe, expect, it } from "vitest";
import {
  alergicoCreateSchema,
  alergicoIdSchema,
  alergicoListQuerySchema,
} from "./schemas.js";

describe("alergicoCreateSchema", () => {
  it("aceita um nome válido", () => {
    expect(alergicoCreateSchema.safeParse({ nome: "Amendoim" }).success).toBe(
      true,
    );
  });

  it("rejeita nome vazio ou só com espaços", () => {
    expect(alergicoCreateSchema.safeParse({ nome: "" }).success).toBe(false);
    expect(alergicoCreateSchema.safeParse({ nome: "   " }).success).toBe(
      false,
    );
  });

  it("rejeita nome com mais de 120 caracteres", () => {
    expect(
      alergicoCreateSchema.safeParse({ nome: "a".repeat(121) }).success,
    ).toBe(false);
  });

  it("remove os espaços das pontas", () => {
    const result = alergicoCreateSchema.safeParse({ nome: "  Glúten  " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.nome).toBe("Glúten");
  });
});

describe("alergicoIdSchema", () => {
  it("aceita uuid e rejeita texto livre", () => {
    expect(
      alergicoIdSchema.safeParse("123e4567-e89b-12d3-a456-426614174000")
        .success,
    ).toBe(true);
    expect(alergicoIdSchema.safeParse("amendoim").success).toBe(false);
  });
});

describe("alergicoListQuerySchema", () => {
  it("aplica os padrões de paginação sem parâmetros", () => {
    const result = alergicoListQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.page).toBe(1);
      expect(result.data.pageSize).toBe(50);
    }
  });

  it("rejeita pageSize acima de 100", () => {
    expect(alergicoListQuerySchema.safeParse({ pageSize: 101 }).success).toBe(
      false,
    );
  });
});
