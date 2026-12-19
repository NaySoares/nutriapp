import { afterEach, describe, expect, it, vi } from "vitest";
import {
  apiDiarioBuscarAlimentos,
  apiDiarioCriar,
  apiDiarioDia,
  apiLogin,
  apiPerfil,
  ErroApi,
} from "../api";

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
  it("diário: dia, busca e registro usam Bearer e validam o contrato", async () => {
    const registro = {
      id: UUID,
      data: "2026-12-19",
      categoria: "almoco",
      horario: "12:30",
      observacao: null,
      sintomas: null,
      fotoUrl: null,
      itens: [],
      criadoEm: "2026-12-19T15:30:00.000Z",
      atualizadoEm: "2026-12-19T15:30:00.000Z",
    };
    const fetchFake = vi.fn(async (url: string) => {
      if (url.includes("/diario/alimentos")) {
        return respostaJson(200, { alimentos: [] });
      }
      if (url.includes("data=")) {
        return respostaJson(200, {
          data: "2026-12-19",
          registros: [registro],
          totais: {
            energiaKcal: 0,
            proteinaG: 0,
            lipidiosG: 0,
            carboidratoG: 0,
            fibraG: 0,
            sodioMg: 0,
            itensSemNutrientes: 0,
          },
        });
      }
      return respostaJson(201, { registro });
    });
    vi.stubGlobal("fetch", fetchFake);

    const dia = await apiDiarioDia("access", "2026-12-19");
    expect(dia.registros[0]?.fotoUrl).toBeNull();
    await apiDiarioBuscarAlimentos("access", "açaí");
    const criado = await apiDiarioCriar("access", {
      data: "2026-12-19",
      categoria: "almoco",
      horario: "12:30",
      observacao: null,
      sintomas: null,
      itens: [{ nomeLivre: "Bolo da vizinha" }],
    });
    expect(criado.registro.categoria).toBe("almoco");

    const chamadas = fetchFake.mock.calls as unknown as [
      string,
      { headers: Record<string, string>; method: string },
    ][];
    expect(chamadas[0]?.[0]).toContain("/paciente/diario?data=2026-12-19");
    expect(chamadas[0]?.[1].headers.Authorization).toBe("Bearer access");
    expect(chamadas[1]?.[0]).toContain("q=a%C3%A7a%C3%AD");
    expect(chamadas[2]?.[1].method).toBe("POST");
  });
});
