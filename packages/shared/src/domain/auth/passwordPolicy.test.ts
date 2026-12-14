import { describe, expect, it } from "vitest";
import { avaliarSenhaNova, mensagemSenhaFraca } from "./passwordPolicy.js";
import { loginSchema, registerSchema, resetPasswordSchema } from "./schemas.js";
import { changePasswordSchema } from "../settings/schemas.js";
import { senhaPadraoUpdateSchema } from "../admin/schemas.js";

describe("política de senha (M8)", () => {
  it("aceita 8 caracteres com número e símbolo, só com minúsculas", () => {
    expect(avaliarSenhaNova("abcd123!")).toBeNull();
    expect(avaliarSenhaNova("abcdefgh123!")).toBeNull();
  });

  it("não exige maiúscula nem minúscula", () => {
    expect(avaliarSenhaNova("ABCD123!")).toBeNull();
    expect(avaliarSenhaNova("AbCd123!")).toBeNull();
    expect(avaliarSenhaNova("1234567!")).toBeNull();
  });

  it("recusa senha sem número", () => {
    expect(avaliarSenhaNova("abcdefgh")).toBe("sem-numero");
    expect(avaliarSenhaNova("abcdefgh!")).toBe("sem-numero");
    expect(avaliarSenhaNova("Abcdefghijk!")).toBe("sem-numero");
  });

  it("recusa senha sem símbolo", () => {
    expect(avaliarSenhaNova("abce1234")).toBe("sem-simbolo");
    expect(avaliarSenhaNova("Abcdefgh1234")).toBe("sem-simbolo");
  });

  it("recusa senha com menos de 8 caracteres mesmo com número e símbolo", () => {
    expect(avaliarSenhaNova("Abc123!")).toBe("curta");
    expect(avaliarSenhaNova("abc12!")).toBe("curta");
  });

  it("recusa senha comum mesmo atendendo à regra", () => {
    expect(avaliarSenhaNova("Password123!")).toBe("comum");
    expect(avaliarSenhaNova("Senha123456!")).toBe("comum");
    expect(avaliarSenhaNova("Futebol2024!")).toBe("comum");
    expect(avaliarSenhaNova("Qwerty123!")).toBe("comum");
  });

  it("mensagens em pt-BR por motivo", () => {
    expect(mensagemSenhaFraca("curta")).toContain("ao menos 8 caracteres");
    expect(mensagemSenhaFraca("sem-numero", "A nova senha")).toContain(
      "A nova senha deve ter ao menos um número"
    );
    expect(mensagemSenhaFraca("sem-simbolo", "A nova senha")).toContain(
      "A nova senha deve ter ao menos um símbolo"
    );
    expect(mensagemSenhaFraca("comum", "A senha padrão")).toContain(
      "muito comum"
    );
  });

  it("vale no cadastro, no reset, na troca e na senha padrão do admin", () => {
    const fraca = "abcdefgh";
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

    const forte = "abcd123!";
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
