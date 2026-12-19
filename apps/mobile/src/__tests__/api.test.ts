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

describe("metas do dia no cliente da API", () => {
  it("lista, anota e desfaz validando o contrato", async () => {
    const { apiMetas, apiRegistrarMeta, apiDesfazerMeta } = await import(
      "../api"
    );
    const corpo = {
      dataReferencia: "2026-12-19",
      metas: [
        {
          id: UUID,
          codigo: "agua",
          categoria: "habito",
          titulo: "Beber água ao longo do dia",
          descricao: "Espalhar a água pelo dia, no seu ritmo.",
          tipo: "quantidade",
          frequencia: "diaria",
          fonte: "anotacao",
          unidade: "ml",
          alvoValor: 2000,
          alvoMin: null,
          alvoMax: null,
          observacao: null,
          ordem: 0,
          pedeValor: true,
          permiteNota: false,
          rotuloMarcar: null,
          progresso: {
            estado: "ainda_nao_anotado",
            valorAtual: null,
            percentual: 0,
            registro: null,
            diario: null,
            consulta: null,
          },
        },
      ],
      resumo: { total: 1, alcancadas: 0 },
    };
    const fetchFake = vi.fn(async () => respostaJson(200, corpo));
    vi.stubGlobal("fetch", fetchFake);

    expect((await apiMetas("access")).metas).toHaveLength(1);
    await apiRegistrarMeta("access", UUID, { valor: 500 });
    await apiDesfazerMeta("access", UUID);

    const chamadas = fetchFake.mock.calls as unknown as [
      string,
      { method: string; body?: string; headers: Record<string, string> },
    ][];
    expect(chamadas[0]?.[0]).toContain("/paciente/metas");
    expect(chamadas[1]?.[1].method).toBe("PUT");
    expect(JSON.parse(chamadas[1]?.[1].body ?? "{}")).toEqual({ valor: 500 });
    expect(chamadas[2]?.[1].method).toBe("DELETE");
    expect(chamadas[0]?.[1].headers.Authorization).toBe("Bearer access");
  });
});

describe("mensagens no cliente da API", () => {
  it("lista e envia validando o contrato", async () => {
    const { apiMensagens, apiEnviarMensagem } = await import("../api");
    const corpo = {
      mensagens: [
        {
          id: UUID,
          autor: "nutricionista",
          texto: "Como foi a semana?",
          lidaEm: null,
          criadoEm: "2026-12-19T14:00:00.000Z",
        },
      ],
      naoLidas: 1,
    };
    const fetchFake = vi.fn(async () => respostaJson(200, corpo));
    vi.stubGlobal("fetch", fetchFake);

    expect((await apiMensagens("access")).naoLidas).toBe(1);
    await apiEnviarMensagem("access", "Foi bem, obrigada!");

    const chamadas = fetchFake.mock.calls as unknown as [
      string,
      { method: string; body?: string; headers: Record<string, string> },
    ][];
    expect(chamadas[0]?.[0]).toContain("/paciente/mensagens");
    expect(chamadas[1]?.[1].method).toBe("POST");
    expect(JSON.parse(chamadas[1]?.[1].body ?? "{}")).toEqual({
      texto: "Foi bem, obrigada!",
    });
    expect(chamadas[0]?.[1].headers.Authorization).toBe("Bearer access");
  });
});
