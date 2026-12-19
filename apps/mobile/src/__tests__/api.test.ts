import { afterEach, describe, expect, it, vi } from "vitest";
import { apiLogin, apiPerfil, ErroApi } from "../api";

const UUID = "123e4567-e89b-12d3-a456-426614174000";

function respostaJson(status: number, corpo: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => corpo,
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cliente da API do paciente", () => {
  it("login normaliza o e-mail e valida a resposta com o contrato", async () => {
    const fetchFake = vi.fn(async () =>
      respostaJson(200, {
        accessToken: "access",
        refreshToken: "refresh",
        accessTokenExpiraEmSegundos: 900,
        paciente: { id: UUID, nome: "Maria", email: "maria@example.com" },
        nutricionista: { nome: "Ana Souza", prefixoNome: "dra" },
        pendencias: {
          deveTrocarSenha: true,
          consentimentoPendente: true,
          versaoTermoAtual: "1",
        },
        atendimento: {
          estado: "ativo",
          podeUsarDiarioPlanoHistorico: true,
          podeMarcarConsulta: true,
          podeEnviarMensagem: true,
          suporteEmail: "suporte@axioslab.com.br",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchFake);

    const login = await apiLogin("  Maria@Example.com ", "temporaria");
    expect(login.paciente.nome).toBe("Maria");
    const [, opcoes] = fetchFake.mock.calls[0] as unknown as [
      string,
      { body: string },
    ];
    expect(JSON.parse(opcoes.body)).toEqual({
      email: "maria@example.com",
      senha: "temporaria",
    });
  });

  it("credencial inválida vira texto único, sem revelar a conta", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respostaJson(401, {
          codigo: "CREDENCIAIS_INVALIDAS",
          mensagem: "E-mail ou senha inválidos.",
        }),
      ),
    );
    await expect(apiLogin("maria@example.com", "errada")).rejects.toMatchObject({
      codigo: "CREDENCIAIS_INVALIDAS",
      message: expect.stringContaining("E-mail ou senha não conferem"),
    });
  });

  it("resposta fora do contrato vira mensagem amigável, sem erro cru", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => respostaJson(200, { qualquer: "coisa" })),
    );
    const erro = await apiPerfil("access").catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroApi);
    expect((erro as ErroApi).message).not.toMatch(/zod|invalid_type/i);
  });

  it("falha de rede vira aviso de conexão", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(apiPerfil("access")).rejects.toMatchObject({
      codigo: "SEM_CONEXAO",
    });
  });
});
