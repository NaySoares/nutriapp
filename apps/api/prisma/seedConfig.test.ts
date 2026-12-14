import { describe, expect, it } from "vitest";
import {
  assertSeedAllowed,
  generateSeedPassword,
  resolveSeedPasswords,
} from "./seedConfig.js";

describe("assertSeedAllowed (guarda do seed — C1)", () => {
  it("recusa sem ALLOW_SEED=true, mesmo em development", () => {
    expect(() => assertSeedAllowed({ NODE_ENV: "development" })).toThrow(/ALLOW_SEED=true/);
    expect(() => assertSeedAllowed({ ALLOW_SEED: "false", NODE_ENV: "development" })).toThrow(
      /ALLOW_SEED=true/,
    );
    expect(() => assertSeedAllowed({ ALLOW_SEED: "1", NODE_ENV: "development" })).toThrow(
      /ALLOW_SEED=true/,
    );
  });

  it("recusa com NODE_ENV ausente, mesmo com ALLOW_SEED=true", () => {
    expect(() => assertSeedAllowed({ ALLOW_SEED: "true" })).toThrow(/NODE_ENV/);
    expect(() => assertSeedAllowed({ ALLOW_SEED: "true", NODE_ENV: "" })).toThrow(/NODE_ENV/);
  });

  it("recusa em production e em qualquer outro NODE_ENV", () => {
    expect(() => assertSeedAllowed({ ALLOW_SEED: "true", NODE_ENV: "production" })).toThrow(
      /NODE_ENV/,
    );
    expect(() => assertSeedAllowed({ ALLOW_SEED: "true", NODE_ENV: "staging" })).toThrow(
      /NODE_ENV/,
    );
  });

  it("permite só development/test com ALLOW_SEED=true", () => {
    expect(() => assertSeedAllowed({ ALLOW_SEED: "true", NODE_ENV: "development" })).not.toThrow();
    expect(() => assertSeedAllowed({ ALLOW_SEED: "true", NODE_ENV: "test" })).not.toThrow();
  });
});

describe("resolveSeedPasswords (senhas do seed — C1)", () => {
  it("usa as variáveis de ambiente quando definidas, sem gerar", () => {
    const passwords = resolveSeedPasswords(
      { SEED_DEMO_PASSWORD: "senha-demo-do-env-123", SEED_ADMIN_PASSWORD: "senha-admin-do-env-123" },
      () => {
        throw new Error("não deveria gerar");
      },
    );
    expect(passwords).toEqual({
      demoPassword: "senha-demo-do-env-123",
      adminPassword: "senha-admin-do-env-123",
      demoPasswordFromEnv: true,
      adminPasswordFromEnv: true,
    });
  });

  it("gera senhas aleatórias distintas sem as variáveis", () => {
    let counter = 0;
    const passwords = resolveSeedPasswords({}, () => `gerada-${++counter}-com-mais-de-12`);
    expect(passwords.demoPassword).not.toBe(passwords.adminPassword);
    expect(passwords.demoPasswordFromEnv).toBe(false);
    expect(passwords.adminPasswordFromEnv).toBe(false);
  });

  it("trata variável vazia ou só com espaços como ausente", () => {
    const passwords = resolveSeedPasswords(
      { SEED_DEMO_PASSWORD: "   ", SEED_ADMIN_PASSWORD: "" },
      () => "gerada-com-mais-de-12-caracteres",
    );
    expect(passwords.demoPasswordFromEnv).toBe(false);
    expect(passwords.adminPasswordFromEnv).toBe(false);
  });

  it("recusa senha de ambiente curta demais", () => {
    expect(() => resolveSeedPasswords({ SEED_DEMO_PASSWORD: "curta" })).toThrow(
      /SEED_DEMO_PASSWORD/,
    );
    expect(() => resolveSeedPasswords({ SEED_ADMIN_PASSWORD: "curta" })).toThrow(
      /SEED_ADMIN_PASSWORD/,
    );
  });

  it("generateSeedPassword gera senhas longas, com as 4 classes e sem repetir", () => {
    const first = generateSeedPassword();
    const second = generateSeedPassword();
    expect(first).not.toBe(second);
    for (const password of [first, second]) {
      expect(password.length).toBeGreaterThanOrEqual(32);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[0-9]/);
      expect(password).toMatch(/[^A-Za-z0-9]/);
    }
  });
});
