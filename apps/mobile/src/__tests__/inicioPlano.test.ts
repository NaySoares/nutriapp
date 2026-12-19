import { afterEach, describe, expect, it, vi } from "vitest";
import {
  apiInicio,
  apiMarcarItemListaCompras,
  apiPlano,
  apiResumoDiarioOpcional,
  apiResumoMetasOpcional,
} from "../api";
import { descreverConsulta, formatarDataExtenso } from "../formatacao";
import {
  interpretarResumoDiario,
  interpretarResumoMetas,
} from "../resumoOpcional";
import { textosInicio } from "../textos";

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

describe("resumo opcional de diário e metas (resiliente)", () => {
  it("aceita o contrato mínimo do dia certo, ignorando extras", () => {
    expect(
      interpretarResumoDiario(
        { data: "2026-12-19", refeicoesRegistradas: 2, futuro: true },
        "2026-12-19",
      )?.refeicoesRegistradas,
    ).toBe(2);
    expect(
      interpretarResumoMetas(
        { data: "2026-12-19", total: 3, concluidas: 1 },
        "2026-12-19",
      )?.concluidas,
    ).toBe(1);
  });

  it("outro dia, formato errado ou número inconsistente = indisponível", () => {
    expect(
      interpretarResumoDiario(
        { data: "2026-12-18", refeicoesRegistradas: 2 },
        "2026-12-19",
      ),
    ).toBeNull();
    expect(interpretarResumoDiario({ qualquer: 1 }, "2026-12-19")).toBeNull();
    expect(
      interpretarResumoMetas(
        { data: "2026-12-19", total: 2, concluidas: 5 },
        "2026-12-19",
      ),
    ).toBeNull();
  });

  it("rota ainda inexistente (404) e falha de rede viram null, sem erro", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respostaJson(404, { codigo: "NAO_ENCONTRADO", mensagem: "Rota não encontrada." }),
      ),
    );
    await expect(
      apiResumoDiarioOpcional("access", "2026-12-19"),
    ).resolves.toBeNull();
    await expect(
      apiResumoMetasOpcional("access", "2026-12-19"),
    ).resolves.toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(
      apiResumoDiarioOpcional("access", "2026-12-19"),
    ).resolves.toBeNull();
  });

  it("quando o pacote do diário responder, o resumo é consumido", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respostaJson(200, {
          data: "2026-12-19",
          refeicoesRegistradas: 1,
          energiaKcal: 420,
        }),
      ),
    );
    const resumo = await apiResumoDiarioOpcional("access", "2026-12-19");
    expect(resumo?.refeicoesRegistradas).toBe(1);
  });
});

describe("cliente de início, plano e lista de compras", () => {
  it("início valida o contrato e manda o Bearer", async () => {
    const fetchFake = vi.fn(async () =>
      respostaJson(200, {
        data: "2026-12-19",
        horaLocal: "08:30",
        planoAtual: null,
        refeicoesHoje: [],
        proximaRefeicao: null,
        proximaConsulta: null,
      }),
    );
    vi.stubGlobal("fetch", fetchFake);
    const inicio = await apiInicio("access");
    expect(inicio.planoAtual).toBeNull();
    const [, opcoes] = fetchFake.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string> },
    ];
    expect(opcoes.headers.Authorization).toBe("Bearer access");
  });

  it("plano sem nutriente no contrato é aceito; fora do contrato, erro amigável", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respostaJson(200, {
          plano: {
            id: UUID,
            nome: "Plano atual",
            descricao: null,
            objetivo: null,
            atualizadoEm: "2026-12-18T12:00:00.000Z",
            refeicoes: [],
          },
          anteriores: [],
        }),
      ),
    );
    await expect(apiPlano("access")).resolves.toMatchObject({
      plano: { nome: "Plano atual" },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => respostaJson(200, { qualquer: "coisa" })),
    );
    await expect(apiPlano("access")).rejects.toMatchObject({
      codigo: "RESPOSTA_INVALIDA",
    });
  });

  it("marcar item manda chave e estado", async () => {
    const fetchFake = vi.fn(async () =>
      respostaJson(200, { chave: "nome:aveia", marcado: true, totalMarcados: 1 }),
    );
    vi.stubGlobal("fetch", fetchFake);
    await apiMarcarItemListaCompras("access", "nome:aveia", true);
    const [, opcoes] = fetchFake.mock.calls[0] as unknown as [
      string,
      { body: string },
    ];
    expect(JSON.parse(opcoes.body)).toEqual({
      chave: "nome:aveia",
      marcado: true,
    });
  });
});

describe("formatação do resumo", () => {
  it("data por extenso em pt-BR, sem depender do fuso do aparelho", () => {
    // 2026-12-19 é sábado.
    expect(formatarDataExtenso("2026-12-19")).toBe("Sábado, 19 de dezembro");
  });

  it("consulta descrita com os rótulos do sistema", () => {
    expect(
      descreverConsulta({
        data: "2026-12-22",
        horario: "10:00",
        status: "aguardando_confirmacao",
        tipoConsulta: "consulta_de_retorno",
        atendimento: "particular",
        local: "online",
      }),
    ).toBe("Consulta de retorno · Online · Particular · Aguardando confirmação");
  });
});

describe("textos do início e do plano", () => {
  it("abas nomeiam o conteúdo, sem termo de quem desenvolve", () => {
    expect(Object.values(textosInicio.abas)).toEqual([
      "Início",
      "Meu plano",
      "Compras",
    ]);
  });

  it("nenhum texto promete número de diário/metas nem expõe macro", () => {
    const todos = JSON.stringify(textosInicio).toLowerCase();
    expect(todos).not.toMatch(/kcal|macro|proteína|carboidrato/);
    expect(textosInicio.resumo.diarioMetasDescricao).not.toMatch(/\d/);
  });
});
