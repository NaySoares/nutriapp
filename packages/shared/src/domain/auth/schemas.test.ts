import { describe, expect, it } from "vitest";
import {
  acessoUsuarioSchema,
  loginBloqueadoResponseSchema,
  loginResponseSchema,
  meResponseSchema,
} from "./schemas.js";

const NUTRI_ID = "00000000-0000-4000-8000-000000000010";

describe("acesso do usuário — login e /me", () => {
  it("aceita acesso limpo (sem bloqueio, assinatura ativa)", () => {
    expect(
      acessoUsuarioSchema.safeParse({
        bloqueado: false,
        assinaturaCancelada: false,
        deveTrocarSenha: false,
        somenteLeitura: false,
        acessoAssinatura: "liberado",
        motivoSomenteLeitura: null,
        toleranciaAteEm: null,
        diasRestantesTolerancia: null,
        acessoAteEm: null,
      }).success
    ).toBe(true);
  });

  it("aceita acesso bloqueado (sem motivo — ele não viaja na resposta)", () => {
    const parsed = acessoUsuarioSchema.safeParse({
      bloqueado: true,
      assinaturaCancelada: false,
      deveTrocarSenha: false,
      somenteLeitura: false,
      acessoAssinatura: "liberado",
      motivoSomenteLeitura: null,
      toleranciaAteEm: null,
      diasRestantesTolerancia: null,
      acessoAteEm: null,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        bloqueado: true,
        assinaturaCancelada: false,
        deveTrocarSenha: false,
        somenteLeitura: false,
        acessoAssinatura: "liberado",
        motivoSomenteLeitura: null,
        toleranciaAteEm: null,
        diasRestantesTolerancia: null,
        acessoAteEm: null,
      });
    }
  });

  it("aceita acesso com assinatura cancelada", () => {
    expect(
      acessoUsuarioSchema.safeParse({
        bloqueado: false,
        assinaturaCancelada: true,
        deveTrocarSenha: false,
        somenteLeitura: false,
        acessoAssinatura: "liberado",
        motivoSomenteLeitura: null,
        toleranciaAteEm: null,
        diasRestantesTolerancia: null,
        acessoAteEm: null,
      }).success
    ).toBe(true);

    expect(
      acessoUsuarioSchema.safeParse({
        bloqueado: false,
        assinaturaCancelada: false,
        deveTrocarSenha: true,
        somenteLeitura: false,
        acessoAssinatura: "liberado",
        motivoSomenteLeitura: null,
        toleranciaAteEm: null,
        diasRestantesTolerancia: null,
        acessoAteEm: null,
      }).success
    ).toBe(true);
  });

  it("aceita tolerância e somente-leitura do bloqueio sem pagar", () => {
    const tolerancia = acessoUsuarioSchema.safeParse({
      bloqueado: false,
      assinaturaCancelada: false,
      deveTrocarSenha: false,
      somenteLeitura: false,
      acessoAssinatura: "tolerancia",
      motivoSomenteLeitura: null,
      toleranciaAteEm: "2026-12-22T00:00:00.000Z",
      diasRestantesTolerancia: 4,
      acessoAteEm: null,
    });
    expect(tolerancia.success).toBe(true);
    const somenteLeitura = acessoUsuarioSchema.safeParse({
      bloqueado: false,
      assinaturaCancelada: true,
      deveTrocarSenha: false,
      somenteLeitura: true,
      acessoAssinatura: "somente_leitura",
      motivoSomenteLeitura: "cancelada",
      toleranciaAteEm: null,
      diasRestantesTolerancia: null,
      acessoAteEm: null,
    });
    expect(somenteLeitura.success).toBe(true);
  });

  it("valida a resposta do login com o acesso", () => {
    expect(
      loginResponseSchema.safeParse({
        nutricionista: {
          id: NUTRI_ID,
          email: "ana@example.com",
          nome: "Ana Souza",
          prefixoNome: "dra",
          role: "NUTRICIONISTA",
        },
        acesso: {
          bloqueado: false,
          assinaturaCancelada: true,
          deveTrocarSenha: false,
          somenteLeitura: false,
          acessoAssinatura: "liberado",
          motivoSomenteLeitura: null,
          toleranciaAteEm: null,
          diasRestantesTolerancia: null,
          acessoAteEm: null,
        },
      }).success
    ).toBe(true);
  });

  it("valida a resposta do login bloqueado (sem sessão, sem motivo)", () => {
    expect(
      loginBloqueadoResponseSchema.safeParse({
        codigo: "USUARIO_BLOQUEADO",
        mensagem: "Sua conta está bloqueada.",
      }).success
    ).toBe(true);
    expect(
      loginBloqueadoResponseSchema.safeParse({
        codigo: "CREDENCIAIS_INVALIDAS",
        mensagem: "E-mail ou senha inválidos.",
      }).success
    ).toBe(false);
  });

  it("valida a resposta do /me com o acesso", () => {
    expect(
      meResponseSchema.safeParse({
        nutricionista: {
          id: NUTRI_ID,
          nome: "Ana Souza",
          prefixoNome: null,
          email: "ana@example.com",
          role: "NUTRICIONISTA",
          crn: null,
          logoPath: null,
        },
        acesso: {
          bloqueado: false,
          assinaturaCancelada: false,
          deveTrocarSenha: false,
          somenteLeitura: false,
          acessoAssinatura: "liberado",
          motivoSomenteLeitura: null,
          toleranciaAteEm: null,
          diasRestantesTolerancia: null,
          acessoAteEm: null,
        },
      }).success
    ).toBe(true);
  });
});
