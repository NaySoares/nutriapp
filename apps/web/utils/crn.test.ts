import { describe, it, expect } from "vitest";
import { somenteDigitos } from "./crn";

describe("somenteDigitos", () => {
  it("descarta o prefixo CRN com região", () => {
    expect(somenteDigitos("CRN-1 12345")).toBe("12345");
    expect(somenteDigitos("CRN 12345")).toBe("12345");
  });

  it("aceita colar o formato completo com 6 dígitos", () => {
    expect(somenteDigitos("CRN-1 123456")).toBe("123456");
  });

  it("remove letras e símbolos digitados", () => {
    expect(somenteDigitos("abc123def")).toBe("123");
    expect(somenteDigitos("12.345-6")).toBe("123456");
  });

  it("trunca em 6 dígitos", () => {
    expect(somenteDigitos("1234567")).toBe("123456");
    expect(somenteDigitos("CRN-1 1234567")).toBe("123456");
  });

  it("mantém só dígitos e vazio", () => {
    expect(somenteDigitos("123456")).toBe("123456");
    expect(somenteDigitos("")).toBe("");
  });
});
