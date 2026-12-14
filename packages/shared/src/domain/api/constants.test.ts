import { describe, expect, it } from "vitest";
import { csrfCookieName } from "./constants.js";

describe("nome do cookie CSRF (B5)", () => {
  it("com Secure usa o prefixo __Host-, igual aos cookies de sessão", () => {
    expect(csrfCookieName(true)).toBe("__Host-nutri_csrf");
  });

  it("sem Secure (dev HTTP) usa o nome de sempre", () => {
    expect(csrfCookieName(false)).toBe("nutri_csrf");
  });
});
