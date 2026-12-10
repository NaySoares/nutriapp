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
        bloqueioMotivo: null,
        assinaturaCancelada: false,
      }).success
    ).toBe(true);
  });

  it("aceita acesso bloqueado com motivo", () => {
    const parsed = acessoUsuarioSchema.safeParse({
      bloqueado: true,
      bloqueioMotivo: "Uso indevido da conta.",
      assinaturaCancelada: false,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.bloqueioMotivo).toBe("Uso indevido da conta.");
    }
  });

  it("aceita acesso com assinatura cancelada", () => {
    expect(
      acessoUsuarioSchema.safeParse({
        bloqueado: false,
        bloqueioMotivo: null,
        assinaturaCancelada: true,
      }).success
    ).toBe(true);
  });

  it("valida a resposta do login com o acesso", () => {
    expect(
      loginResponseSchema.safeParse({
        nutricionista: {
          id: NUTRI_ID,
          email: "ana@example.com",
          nome: "Ana Souza",
          role: "NUTRICIONISTA",
        },
        acesso: {
          bloqueado: false,
          bloqueioMotivo: null,
          assinaturaCancelada: true,
        },
      }).success
    ).toBe(true);
  });

  it("valida a resposta do login bloqueado (sem sessão, com motivo)", () => {
    expect(
      loginBloqueadoResponseSchema.safeParse({
        codigo: "USUARIO_BLOQUEADO",
        mensagem: "Sua conta está bloqueada.",
        motivo: "Uso indevido da conta.",
      }).success
    ).toBe(true);
    expect(
      loginBloqueadoResponseSchema.safeParse({
        codigo: "CREDENCIAIS_INVALIDAS",
        mensagem: "E-mail ou senha inválidos.",
        motivo: null,
      }).success
    ).toBe(false);
  });

  it("valida a resposta do /me com o acesso", () => {
    expect(
      meResponseSchema.safeParse({
        nutricionista: {
          id: NUTRI_ID,
          nome: "Ana Souza",
          email: "ana@example.com",
          role: "NUTRICIONISTA",
          crn: null,
          logoPath: null,
        },
        acesso: {
          bloqueado: false,
          bloqueioMotivo: null,
          assinaturaCancelada: false,
        },
      }).success
    ).toBe(true);
  });
});
