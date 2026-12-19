import { describe, expect, it } from "vitest";

import appJson from "../../app.json";
import easJson from "../../eas.json";
import packageJson from "../../package.json";

/**
 * Trava a identidade e a estrutura da base: se alguém trocar nome, slug,
 * scheme ou identificador sem querer, o teste aponta antes do build.
 */
describe("identidade do aplicativo (app.json)", () => {
  it("nome, slug e scheme são os do SalgaApp", () => {
    expect(appJson.expo.name).toBe("SalgaApp");
    expect(appJson.expo.slug).toBe("salgaapp");
    expect(appJson.expo.scheme).toBe("salgaapp");
  });

  it("identificadores das lojas estão declarados e iguais nas duas plataformas", () => {
    expect(appJson.expo.ios.bundleIdentifier).toBe("br.com.axioslab.salgaapp");
    expect(appJson.expo.android.package).toBe("br.com.axioslab.salgaapp");
  });

  it("fundo de abertura usa o fundo claro do tema", () => {
    expect(appJson.expo.splash.backgroundColor).toBe("#f6f8f5");
    expect(appJson.expo.android.adaptiveIcon.backgroundColor).toBe("#f6f8f5");
  });

  it("versão do aplicativo acompanha a do pacote", () => {
    expect(appJson.expo.version).toBe(packageJson.version);
  });
});

describe("perfis de build (eas.json)", () => {
  it("tem development, preview e production", () => {
    expect(Object.keys(easJson.build).sort()).toEqual([
      "development",
      "preview",
      "production",
    ]);
  });

  it("development gera cliente de desenvolvimento interno", () => {
    expect(easJson.build.development.developmentClient).toBe(true);
    expect(easJson.build.development.distribution).toBe("internal");
  });
});

describe("sessão segura e contratos", () => {
  it("plugin do armazenamento seguro está declarado", () => {
    expect(appJson.expo.plugins).toContain("expo-secure-store");
    expect(packageJson.dependencies).toHaveProperty("expo-secure-store");
  });

  it("plugin de notificações está declarado (pacote 10)", () => {
    expect(appJson.expo.plugins).toContain("expo-notifications");
    expect(packageJson.dependencies).toHaveProperty("expo-notifications");
  });

  it("usa os contratos do shared do monorepo", () => {
    expect(packageJson.dependencies).toHaveProperty("@salgaapp/shared");
  });
});

describe("pacote no monorepo", () => {
  it("entrada é o expo-router e os scripts do CI existem", () => {
    expect(packageJson.main).toBe("expo-router/entry");
    for (const script of ["lint", "test", "build", "typecheck"]) {
      expect(packageJson.scripts).toHaveProperty(script);
    }
  });
});
