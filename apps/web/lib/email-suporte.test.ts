import { afterEach, describe, expect, it, vi } from "vitest";

describe("EMAIL_SUPORTE", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("usa o endereço real como padrão sem a variável", async () => {
    vi.stubEnv("NEXT_PUBLIC_EMAIL_SUPORTE", "");
    const { EMAIL_SUPORTE } = await import("./email-suporte");
    expect(EMAIL_SUPORTE).toBe("suporte@axioslab.com.br");
  });

  it("usa NEXT_PUBLIC_EMAIL_SUPORTE quando definida", async () => {
    vi.stubEnv("NEXT_PUBLIC_EMAIL_SUPORTE", "ajuda@example.com");
    const { EMAIL_SUPORTE } = await import("./email-suporte");
    expect(EMAIL_SUPORTE).toBe("ajuda@example.com");
  });
});
