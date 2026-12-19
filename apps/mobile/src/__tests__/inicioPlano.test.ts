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
  adaptarResumoDiario,
  adaptarResumoMetas,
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

describe("resumo do dia ligado ao diário e às metas reais", () => {
  const registro = (categoria: "cafe_da_manha" | "almoco") => ({
    id: UUID,
    data: "2026-12-19",
    categoria,
    horario: null,
    observacao: null,
    sintomas: null,
    fotoUrl: null,
    itens: [],
    criadoEm: "2026-12-19T12:00:00.000Z",
    atualizadoEm: "2026-12-19T12:00:00.000Z",
  });
  const diaDiario = {
    data: "2026-12-19",
    registros: [registro("cafe_da_manha"), registro("almoco")],
    totais: {
      energiaKcal: 820,
      proteinaG: 40,
      lipidiosG: 20,
      carboidratoG: 100,
      fibraG: 8,
      sodioMg: 900,
      itensSemNutrientes: 0,
    },
  };
  const metasDia = {
    dataReferencia: "2026-12-19",
    metas: [
      {
        id: UUID,
        codigo: "agua",
        categoria: "habito" as const,
        titulo: "Beber água ao longo do dia",
        descricao: "Espalhar a água pelo dia, no seu ritmo.",
        tipo: "quantidade" as const,
        frequencia: "diaria" as const,
        fonte: "anotacao" as const,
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
          estado: "alcancada" as const,
          valorAtual: 2000,
          percentual: 100,
          registro: null,
          diario: null,
          consulta: null,
        },
      },
    ],
    resumo: { total: 1, alcancadas: 1 },
  };

  it("adapta as respostas reais: refeições do diário e progresso das metas", () => {
    expect(
      adaptarResumoDiario(diaDiario, "2026-12-19")?.refeicoesRegistradas,
    ).toBe(2);
    const metas = adaptarResumoMetas(metasDia, "2026-12-19");
    expect(metas).toMatchObject({ total: 1, concluidas: 1 });
    expect(metas?.itens).toEqual([
      { titulo: "Beber água ao longo do dia", concluida: true },
    ]);
  });

  it("outro dia ou número inconsistente = indisponível, sem inventar", () => {
    expect(adaptarResumoDiario(diaDiario, "2026-12-18")).toBeNull();
    expect(adaptarResumoMetas(metasDia, "2026-12-18")).toBeNull();
    expect(
      adaptarResumoMetas(
        { ...metasDia, resumo: { total: 1, alcancadas: 5 } },
        "2026-12-19",
      ),
    ).toBeNull();
  });

  it("falha de leitura vira null, sem erro na tela do resumo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respostaJson(500, { codigo: "ERRO", mensagem: "Falha." }),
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

  it("lê os endpoints reais do diário e das metas", async () => {
    const fetchFake = vi.fn(async (url: string) =>
      url.includes("/paciente/metas")
        ? respostaJson(200, metasDia)
        : respostaJson(200, diaDiario),
    );
    vi.stubGlobal("fetch", fetchFake);
    const diario = await apiResumoDiarioOpcional("access", "2026-12-19");
    expect(diario?.refeicoesRegistradas).toBe(2);
    const metas = await apiResumoMetasOpcional("access", "2026-12-19");
    expect(metas?.concluidas).toBe(1);
    const urls = (fetchFake.mock.calls as unknown as [string][]).map(
      ([url]) => url,
    );
    expect(urls[0]).toContain("/paciente/diario?data=2026-12-19");
    expect(urls[1]).toContain("/paciente/metas");
    expect(urls.join(" ")).not.toContain("/resumo");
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
      "Diário",
      "Metas",
    ]);
  });

  it("nenhum texto promete número de diário/metas nem expõe macro", () => {
    const todos = JSON.stringify(textosInicio).toLowerCase();
    expect(todos).not.toMatch(/kcal|macro|proteína|carboidrato/);
    expect(textosInicio.resumo.diarioMetasDescricao).not.toMatch(/\d/);
  });
});
