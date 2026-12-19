import type { PacienteAppPerfilResponse } from "@salgaapp/shared";
import { describe, expect, it, vi } from "vitest";

import { decidirTela, decidirTelaLogado } from "../fluxo";
import { montarSessaoSalva, validarSessaoSalva } from "../sessao";
import { primeiroNome, textosAcesso } from "../textos";
import { emailValido, validarLogin, validarTrocaSenha } from "../validacao";

// O armazenamento seguro é nativo: no teste, um dublê vazio basta
// (as funções puras de formato da sessão são o que se confere aqui).
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

function perfil(
  overrides: Partial<PacienteAppPerfilResponse> = {},
): PacienteAppPerfilResponse {
  return {
    paciente: {
      id: "123e4567-e89b-12d3-a456-426614174000",
      nome: "Maria Silva",
      email: "maria@example.com",
    },
    nutricionista: { nome: "Ana Souza", prefixoNome: "dra" },
    pendencias: {
      deveTrocarSenha: false,
      consentimentoPendente: false,
      versaoTermoAtual: "1",
    },
    atendimento: {
      estado: "ativo",
      podeUsarDiarioPlanoHistorico: true,
      podeMarcarConsulta: true,
      podeEnviarMensagem: true,
      suporteEmail: "suporte@axioslab.com.br",
    },
    ...overrides,
  };
}

describe("fluxo de telas do acesso", () => {
  it("carregando e deslogado vão para carregando/login", () => {
    expect(decidirTela({ tipo: "carregando" })).toBe("carregando");
    expect(decidirTela({ tipo: "deslogado" })).toBe("login");
  });

  it("primeiro acesso: trocar senha antes do consentimento, depois início", () => {
    expect(
      decidirTelaLogado(
        perfil({
          pendencias: {
            deveTrocarSenha: true,
            consentimentoPendente: true,
            versaoTermoAtual: "1",
          },
        }),
      ),
    ).toBe("trocar-senha");
    expect(
      decidirTelaLogado(
        perfil({
          pendencias: {
            deveTrocarSenha: false,
            consentimentoPendente: true,
            versaoTermoAtual: "1",
          },
        }),
      ),
    ).toBe("consentimento");
    expect(decidirTelaLogado(perfil())).toBe("inicio");
  });

  it("pausado continua no início (aviso lá); encerrado vem antes das pendências", () => {
    expect(
      decidirTelaLogado(
        perfil({
          atendimento: {
            estado: "pausado",
            podeUsarDiarioPlanoHistorico: true,
            podeMarcarConsulta: false,
            podeEnviarMensagem: false,
            suporteEmail: "suporte@axioslab.com.br",
          },
        }),
      ),
    ).toBe("inicio");
    expect(
      decidirTelaLogado(
        perfil({
          pendencias: {
            deveTrocarSenha: true,
            consentimentoPendente: true,
            versaoTermoAtual: "1",
          },
          atendimento: {
            estado: "encerrado",
            podeUsarDiarioPlanoHistorico: false,
            podeMarcarConsulta: false,
            podeEnviarMensagem: false,
            suporteEmail: "suporte@axioslab.com.br",
          },
        }),
      ),
    ).toBe("encerrado");
  });
});

describe("validação dos formulários", () => {
  it("login exige e-mail válido e senha", () => {
    expect(emailValido("maria@example.com")).toBe(true);
    expect(emailValido("sem-arroba")).toBe(false);
    expect(validarLogin("maria@example.com", "qualquer")).toEqual({});
    expect(validarLogin("x", "").email).toBeTruthy();
    expect(validarLogin("x", "").senha).toBeTruthy();
  });

  it("troca de senha segue a política e recusa igual à temporária", () => {
    expect(
      validarTrocaSenha("temporaria", "minha-senha-42!", "minha-senha-42!"),
    ).toEqual({});
    expect(
      validarTrocaSenha("temporaria", "curta1!", "curta1!").senhaNova,
    ).toBeTruthy();
    expect(
      validarTrocaSenha("minha-senha-42!", "minha-senha-42!", "minha-senha-42!")
        .senhaNova,
    ).toContain("diferente");
    expect(
      validarTrocaSenha("temporaria", "minha-senha-42!", "outra-senha-42!")
        .confirmacao,
    ).toBeTruthy();
  });
});

describe("sessão salva no aparelho", () => {
  it("monta com vencimento do access token e valida o formato", () => {
    const sessao = montarSessaoSalva(
      {
        accessToken: "access",
        refreshToken: "refresh",
        accessTokenExpiraEmSegundos: 900,
      },
      1_000,
    );
    expect(sessao.accessTokenExpiraEm).toBe(901_000);
    expect(validarSessaoSalva(sessao)).toEqual(sessao);
    expect(validarSessaoSalva(null)).toBeNull();
    expect(validarSessaoSalva({ accessToken: "a" })).toBeNull();
    expect(
      validarSessaoSalva({
        accessToken: "",
        refreshToken: "r",
        accessTokenExpiraEm: 1,
      }),
    ).toBeNull();
  });
});

describe("textos do acesso", () => {
  it("pausa é acolhedora, mantém consultas marcadas e não expõe financeiro", () => {
    const texto = `${textosAcesso.pausado.titulo} ${textosAcesso.pausado.descricao}`;
    expect(texto).toContain("pausado no aplicativo");
    expect(texto).toContain("consultas já marcadas estão mantidas");
    expect(texto).not.toMatch(/assinatura|pagamento|atraso|inadimpl/i);
  });

  it("encerrado aponta o resgate das informações pelo suporte", () => {
    expect(textosAcesso.encerrado.descricao).toContain("resgatar");
    expect(textosAcesso.encerrado.botaoSuporte).toContain("suporte");
  });

  it("erro de login não revela se a conta existe", () => {
    expect(textosAcesso.login.credenciaisInvalidas).toContain(
      "E-mail ou senha não conferem",
    );
    expect(textosAcesso.login.credenciaisInvalidas).not.toMatch(
      /não existe|não encontrada|não liberado/i,
    );
  });

  it("primeiro nome para a saudação", () => {
    expect(primeiroNome("Maria Silva")).toBe("Maria");
    expect(primeiroNome("  João  ")).toBe("João");
  });
});
