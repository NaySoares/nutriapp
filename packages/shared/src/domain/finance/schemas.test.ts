import { describe, expect, it } from "vitest";
import {
  codigoVerificadorReciboSchema,
  lancamentoCreateSchema,
  lancamentoUpdateSchema,
} from "./schemas.js";

const base = {
  tipo: "receita" as const,
  descricao: "Consulta",
  valor: 220,
  data: "2026-12-05",
  categoria: "Consulta",
};

describe("NFS-e opcional no lançamento", () => {
  it("aceita número e link http/https, com trim", () => {
    const parsed = lancamentoCreateSchema.parse({
      ...base,
      nfseNumero: " 000123 ",
      nfseUrl: " https://nfse.exemplo.gov.br/consulta/000123 ",
    });
    expect(parsed.nfseNumero).toBe("000123");
    expect(parsed.nfseUrl).toBe(
      "https://nfse.exemplo.gov.br/consulta/000123",
    );
  });

  it("texto vazio vira null (limpar o campo na edição)", () => {
    const parsed = lancamentoUpdateSchema.parse({
      nfseNumero: "",
      nfseUrl: "",
    });
    expect(parsed.nfseNumero).toBeNull();
    expect(parsed.nfseUrl).toBeNull();
  });

  it("recusa link que não é http/https ou é inválido", () => {
    expect(
      lancamentoCreateSchema.safeParse({
        ...base,
        nfseUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false);
    expect(
      lancamentoCreateSchema.safeParse({ ...base, nfseUrl: "não é url" })
        .success,
    ).toBe(false);
  });
});

describe("codigoVerificadorReciboSchema", () => {
  it("aceita só a forma canônica agrupada", () => {
    expect(
      codigoVerificadorReciboSchema.safeParse(
        "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
      ).success,
    ).toBe(true);
    expect(
      codigoVerificadorReciboSchema.safeParse("SALG-7K2P-QX4A").success,
    ).toBe(false);
  });
});
