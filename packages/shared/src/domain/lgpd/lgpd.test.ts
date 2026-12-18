import { describe, expect, it } from "vitest";
import {
  TERMO_SECOES,
  TERMO_VERSAO_ATUAL,
  avaliarPedidoLgpdInputSchema,
  consentimentoInputSchema,
  textoTermo,
} from "./index.js";

describe("termo LGPD vigente", () => {
  it("é a versão 1 e cobre encarregado, direitos e retenção decididos", () => {
    expect(TERMO_VERSAO_ATUAL).toBe("1");
    const texto = textoTermo();
    expect(texto).toContain("AxiosLab");
    expect(texto).toContain("encarregado");
    expect(texto).toContain("Termos e direitos");
    // Retenção decidida em 2026-12-18.
    expect(texto).toContain("1 ano");
    expect(texto).toContain("5 anos");
    expect(texto).toContain("anonimizada");
    expect(texto).toContain("6 meses");
    expect(TERMO_SECOES.length).toBeGreaterThanOrEqual(6);
    for (const secao of TERMO_SECOES) {
      expect(secao.titulo.length).toBeGreaterThan(0);
      expect(secao.paragrafos.length).toBeGreaterThan(0);
    }
  });

  it("consentimento exige o checkbox marcado (aceito true)", () => {
    expect(
      consentimentoInputSchema.safeParse({ versaoTermo: "1", aceito: true })
        .success,
    ).toBe(true);
    expect(
      consentimentoInputSchema.safeParse({ versaoTermo: "1", aceito: false })
        .success,
    ).toBe(false);
    expect(
      consentimentoInputSchema.safeParse({ versaoTermo: "1" }).success,
    ).toBe(false);
  });

  it("recusa de pedido pelo admin exige motivo; confirmar não", () => {
    expect(
      avaliarPedidoLgpdInputSchema.safeParse({ acao: "confirmar" }).success,
    ).toBe(true);
    expect(
      avaliarPedidoLgpdInputSchema.safeParse({ acao: "recusar" }).success,
    ).toBe(false);
    expect(
      avaliarPedidoLgpdInputSchema.safeParse({
        acao: "recusar",
        observacao: "Pedido duplicado.",
      }).success,
    ).toBe(true);
  });
});
