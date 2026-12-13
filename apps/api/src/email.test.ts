import { afterEach, describe, expect, it } from "vitest";
import { emailSuporte } from "./email.js";

describe("emailSuporte", () => {
  const previous = process.env.EMAIL_SUPORTE;

  afterEach(() => {
    if (previous === undefined) delete process.env.EMAIL_SUPORTE;
    else process.env.EMAIL_SUPORTE = previous;
  });

  it("usa o endereço real como padrão sem a variável", () => {
    delete process.env.EMAIL_SUPORTE;
    expect(emailSuporte()).toBe("suporte@axioslab.com.br");
  });

  it("usa EMAIL_SUPORTE quando definida", () => {
    process.env.EMAIL_SUPORTE = "ajuda@example.com";
    expect(emailSuporte()).toBe("ajuda@example.com");
  });

  it("volta ao padrão com a variável vazia", () => {
    process.env.EMAIL_SUPORTE = "  ";
    expect(emailSuporte()).toBe("suporte@axioslab.com.br");
  });
});
