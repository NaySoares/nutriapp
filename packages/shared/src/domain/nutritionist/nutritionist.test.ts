import { describe, expect, it } from "vitest";
import { nomeComPrefixo } from "./helpers";
import { nutritionistUpdateSchema, prefixoNomeSchema } from "./schemas";

describe("nomeComPrefixo", () => {
  it("sem prefixo devolve o nome como está", () => {
    expect(nomeComPrefixo("Ana Souza", null)).toBe("Ana Souza");
    expect(nomeComPrefixo("Ana Souza", undefined)).toBe("Ana Souza");
  });

  it("adiciona Dr. e Dra. antes do nome", () => {
    expect(nomeComPrefixo("Carlos Silva", "dr")).toBe("Dr. Carlos Silva");
    expect(nomeComPrefixo("Ana Souza", "dra")).toBe("Dra. Ana Souza");
  });

  it("não duplica quando o nome já começa com o prefixo escrito", () => {
    expect(nomeComPrefixo("Dr. Carlos Silva", "dr")).toBe("Dr. Carlos Silva");
    expect(nomeComPrefixo("Dra. Ana Souza", "dra")).toBe("Dra. Ana Souza");
    expect(nomeComPrefixo("dr Carlos Silva", "dr")).toBe("dr Carlos Silva");
    expect(nomeComPrefixo("DRA Ana Souza", "dra")).toBe("DRA Ana Souza");
    expect(nomeComPrefixo("Dr.Carlos Silva", "dr")).toBe("Dr.Carlos Silva");
  });

  it("não duplica nem troca quando o nome já traz o outro prefixo", () => {
    expect(nomeComPrefixo("Dra. Ana Souza", "dr")).toBe("Dra. Ana Souza");
    expect(nomeComPrefixo("Dr. Carlos Silva", "dra")).toBe("Dr. Carlos Silva");
  });

  it("nome que só começa com as letras não conta como prefixo", () => {
    expect(nomeComPrefixo("Drake Silva", "dr")).toBe("Dr. Drake Silva");
    expect(nomeComPrefixo("Dravina Souza", "dra")).toBe("Dra. Dravina Souza");
  });

  it("apara espaços e trata nome vazio", () => {
    expect(nomeComPrefixo("  Ana Souza  ", "dra")).toBe("Dra. Ana Souza");
    expect(nomeComPrefixo("   ", "dra")).toBe("");
  });
});

describe("prefixoNomeSchema / nutritionistUpdateSchema", () => {
  it("aceita dr, dra e null (nenhum)", () => {
    expect(prefixoNomeSchema.parse("dr")).toBe("dr");
    expect(prefixoNomeSchema.parse("dra")).toBe("dra");
    expect(prefixoNomeSchema.parse(null)).toBeNull();
  });

  it("recusa qualquer outro valor", () => {
    expect(prefixoNomeSchema.safeParse("Dr.").success).toBe(false);
    expect(prefixoNomeSchema.safeParse("").success).toBe(false);
    expect(prefixoNomeSchema.safeParse(undefined).success).toBe(false);
  });

  it("atualização de perfil aceita só o prefixo, inclusive voltar para nenhum", () => {
    expect(nutritionistUpdateSchema.parse({ prefixoNome: "dra" })).toEqual({
      prefixoNome: "dra",
    });
    expect(nutritionistUpdateSchema.parse({ prefixoNome: null })).toEqual({
      prefixoNome: null,
    });
    expect(
      nutritionistUpdateSchema.safeParse({ prefixoNome: "doutora" }).success,
    ).toBe(false);
  });
});

import {
  cpfValido,
  formatarCep,
  formatarCpf,
  formatarTelefone,
} from "./helpers";
import { cadastroUpdateSchema } from "./schemas";

describe("cpfValido / formatarCpf", () => {
  it("aceita CPF válido com e sem máscara", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("52998224725")).toBe(true);
  });

  it("recusa dígito verificador errado, repetido e tamanho errado", () => {
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cpfValido("5299822472")).toBe(false);
    expect(cpfValido("")).toBe(false);
  });

  it("formata a máscara conforme digita", () => {
    expect(formatarCpf("")).toBe("");
    expect(formatarCpf("529")).toBe("529");
    expect(formatarCpf("5299")).toBe("529.9");
    expect(formatarCpf("52998224725")).toBe("529.982.247-25");
    expect(formatarCpf("529.982.247-25999")).toBe("529.982.247-25");
  });

  it("formata CEP e telefone", () => {
    expect(formatarCep("66000000")).toBe("66000-000");
    expect(formatarCep("6600")).toBe("6600");
    expect(formatarTelefone("91988881001")).toBe("(91) 98888-1001");
    expect(formatarTelefone("9132221001")).toBe("(91) 3222-1001");
  });
});

describe("cadastroUpdateSchema", () => {
  it("normaliza CPF, CEP e telefone para só dígitos", () => {
    expect(
      cadastroUpdateSchema.parse({
        cpf: "529.982.247-25",
        enderecoCep: "66000-000",
        telefone: "(91) 98888-1001",
        enderecoUf: "pa",
        anoNascimento: 1990,
      }),
    ).toEqual({
      cpf: "52998224725",
      enderecoCep: "66000000",
      telefone: "91988881001",
      enderecoUf: "PA",
      anoNascimento: 1990,
    });
  });

  it("aceita null para limpar e recusa valores inválidos", () => {
    expect(cadastroUpdateSchema.parse({ cpf: null })).toEqual({ cpf: null });
    expect(cadastroUpdateSchema.safeParse({ cpf: "111.111.111-11" }).success).toBe(false);
    expect(cadastroUpdateSchema.safeParse({ enderecoCep: "6600" }).success).toBe(false);
    expect(cadastroUpdateSchema.safeParse({ enderecoUf: "XX" }).success).toBe(false);
    expect(cadastroUpdateSchema.safeParse({ anoNascimento: 1800 }).success).toBe(false);
    expect(
      cadastroUpdateSchema.safeParse({
        anoNascimento: new Date().getFullYear() + 1,
      }).success,
    ).toBe(false);
    expect(cadastroUpdateSchema.safeParse({}).success).toBe(false);
  });
});
