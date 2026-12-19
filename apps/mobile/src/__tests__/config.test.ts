import { describe, expect, it } from "vitest";

import { API_URL_PADRAO, normalizarApiUrl } from "../config";

describe("normalizarApiUrl", () => {
  it("sem variável, usa a API local de desenvolvimento", () => {
    expect(normalizarApiUrl(undefined)).toBe(API_URL_PADRAO);
    expect(normalizarApiUrl("")).toBe(API_URL_PADRAO);
    expect(normalizarApiUrl("   ")).toBe(API_URL_PADRAO);
  });

  it("aceita endereço válido e tira espaços e barra final", () => {
    expect(normalizarApiUrl("https://api.exemplo.com.br")).toBe(
      "https://api.exemplo.com.br",
    );
    expect(normalizarApiUrl("  http://192.168.0.10:3001/  ")).toBe(
      "http://192.168.0.10:3001",
    );
    expect(normalizarApiUrl("http://localhost:3001///")).toBe(
      "http://localhost:3001",
    );
  });

  it("valor inválido ou protocolo estranho cai no padrão", () => {
    expect(normalizarApiUrl("não é endereço")).toBe(API_URL_PADRAO);
    expect(normalizarApiUrl("ftp://exemplo.com")).toBe(API_URL_PADRAO);
    expect(normalizarApiUrl("javascript:alert(1)")).toBe(API_URL_PADRAO);
  });
});
