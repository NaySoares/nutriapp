import { afterEach, describe, expect, it, vi } from "vitest";
import {
  montarUrlVerificacaoRecibo,
  montarVerificacaoRecibo,
} from "./recibo-verificavel";

const CODIGO = "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("montarUrlVerificacaoRecibo", () => {
  it("usa a origem atual quando NEXT_PUBLIC_APP_URL não está definida", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(
      montarUrlVerificacaoRecibo(CODIGO, "https://app.exemplo.com.br/"),
    ).toBe(
      `https://app.exemplo.com.br/verificar-recibo/?codigo=${CODIGO}`,
    );
  });

  it("NEXT_PUBLIC_APP_URL do build manda sobre a origem", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://salgaapp.exemplo.com.br/");
    expect(
      montarUrlVerificacaoRecibo(CODIGO, "http://localhost:3000"),
    ).toBe(
      `https://salgaapp.exemplo.com.br/verificar-recibo/?codigo=${CODIGO}`,
    );
  });
});

describe("montarVerificacaoRecibo", () => {
  it("gera o QR code da URL pública como data URL PNG", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    const verificacao = await montarVerificacaoRecibo(
      CODIGO,
      "https://app.exemplo.com.br",
    );
    expect(verificacao.codigo).toBe(CODIGO);
    expect(verificacao.url).toContain("/verificar-recibo/?codigo=");
    expect(verificacao.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(verificacao.qrDataUrl.length).toBeGreaterThan(500);
  });
});
