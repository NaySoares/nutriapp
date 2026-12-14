import { describe, expect, it } from "vitest";
import { avaliarSenhaNova, mensagemSenhaFraca } from "./passwordPolicy.js";
import { loginSchema, registerSchema, resetPasswordSchema } from "./schemas.js";
import { changePasswordSchema } from "../settings/schemas.js";
import { senhaPadraoUpdateSchema } from "../admin/schemas.js";

describe("política de senha (M8)", () => {
  it("recusa senha longa só com minúsculas", () => {
    expect(avaliarSenhaNova("abcdefghijklmnop")).toBe("classes");
  });

  it("recusa senha com só 2 classes", () => {
    expect(avaliarSenhaNova("abcdefgh1234")).toBe("classes");
    expect(avaliarSenhaNova("Abcdefghijkl")).toBe("classes");
  });

  it("aceita senha com 3 classes", () => {
    expect(avaliarSenhaNova("Abcdefgh1234")).toBeNull();
    expect(avaliarSenhaNova("abcdefgh123!")).toBeNull();
    expect(avaliarSenhaNova("Abcdefghijk!")).toBeNull();
  });

  it("aceita senha com 4 classes", () => {
    expect(avaliarSenhaNova("Abcdefgh123!")).toBeNull();
  });

  it("recusa senha curta mesmo com 4 classes", () => {
    expect(avaliarSenhaNova("Abc123!")).toBe("curta");
  });

  it("recusa senha comum mesmo com 3 ou 4 classes", () => {
    expect(avaliarSenhaNova("Password123!")).toBe("comum");
    expect(avaliarSenhaNova("Senha123456!")).toBe("comum");
    expect(avaliarSenhaNova("Futebol2024!")).toBe("comum");
    expect(avaliarSenhaNova("Qwerty123456")).toBe("comum");
  });

  it("mensagens em pt-BR por motivo", () => {
    expect(mensagemSenhaFraca("curta")).toContain("ao menos 12 caracteres");
    expect(mensagemSenhaFraca("classes", "A nova senha")).toContain(
      "A nova senha deve misturar ao menos 3"
    );
    expect(mensagemSenhaFraca("comum", "A senha padrão")).toContain(
      "muito comum"
    );
  });

  it("vale no cadastro, no reset, na troca e na senha padrão do admin", () => {
    const fraca = "abcdefghijklmnop";
    expect(
      registerSchema.safeParse({
        email: "ana@example.com",
        senha: fraca,
        nome: "Ana",
      }).success
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({
        token: "a".repeat(32),
        novaSenha: "Password123!",
      }).success
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        senhaAtual: "qualquer",
        senhaNova: fraca,
      }).success
    ).toBe(false);
    expect(
      senhaPadraoUpdateSchema.safeParse({ senhaPadrao: fraca }).success
    ).toBe(false);

    const forte = "Abcdefgh123!";
    expect(
      registerSchema.safeParse({
        email: "ana@example.com",
        senha: forte,
        nome: "Ana",
      }).success
    ).toBe(true);
    expect(
      changePasswordSchema.safeParse({
        senhaAtual: "qualquer",
        senhaNova: forte,
      }).success
    ).toBe(true);
    expect(
      senhaPadraoUpdateSchema.safeParse({ senhaPadrao: forte }).success
    ).toBe(true);
  });

  it("não vale no login: senha antiga fraca continua entrando", () => {
    expect(
      loginSchema.safeParse({ email: "ana@example.com", senha: "senha-certa" })
        .success
    ).toBe(true);
    expect(
      loginSchema.safeParse({
        email: "ana@example.com",
        senha: "abcdefghijklmnop",
      }).success
    ).toBe(true);
  });
});
