import { describe, expect, it } from "vitest";
import {
  construirCsv,
  detalheErroRelatorio,
  formatarDataBr,
  formatarVariacao,
  intervaloDoMes,
  intervaloDoPeriodo,
  intervaloDoTrimestre,
  nomeArquivoRelatorioPaciente,
  rotuloFormaPagamento,
  rotuloMes,
  rotuloPeriodo,
} from "./relatorios-utils";
import type {
  RelatorioPaciente,
  VisaoGeralRelatorio,
} from "@salgaapp/shared";

describe("intervaloDoMes", () => {
  it("retorna o mês inteiro de hoje", () => {
    expect(intervaloDoMes("2026-12-08")).toEqual({
      inicio: "2026-12-01",
      fim: "2026-12-31",
    });
    expect(intervaloDoMes("2026-02-10")).toEqual({
      inicio: "2026-02-01",
      fim: "2026-02-28",
    });
  });
});

describe("intervaloDoTrimestre", () => {
  it("retorna o trimestre corrente", () => {
    expect(intervaloDoTrimestre("2026-12-08")).toEqual({
      inicio: "2026-10-01",
      fim: "2026-12-31",
    });
    expect(intervaloDoTrimestre("2026-05-20")).toEqual({
      inicio: "2026-04-01",
      fim: "2026-06-30",
    });
    expect(intervaloDoTrimestre("2026-01-15")).toEqual({
      inicio: "2026-01-01",
      fim: "2026-03-31",
    });
  });
});

describe("intervaloDoPeriodo", () => {
  it("usa as datas informadas no personalizado", () => {
    expect(
      intervaloDoPeriodo("Personalizado", "2026-12-08", {
        inicio: "2026-11-01",
        fim: "2026-11-30",
      }),
    ).toEqual({ inicio: "2026-11-01", fim: "2026-11-30" });
  });
});

describe("formatação", () => {
  it("formata datas e rótulos", () => {
    expect(formatarDataBr("2026-12-05")).toBe("05/12/2026");
    expect(rotuloPeriodo("2026-12-01", "2026-12-31")).toBe(
      "01/12/2026 a 31/12/2026",
    );
    expect(rotuloMes("2026-12")).toBe("dez/26");
    expect(rotuloMes("2026-01")).toBe("jan/26");
    expect(rotuloFormaPagamento(null)).toBe("Não informada");
    expect(rotuloFormaPagamento("pix")).toBe("Pix");
  });

  it("formata variações com sinal ou traço sem valor", () => {
    expect(formatarVariacao(1.2, "kg")).toBe("+1,2 kg");
    expect(formatarVariacao(-0.8, "kg")).toBe("-0,8 kg");
    expect(formatarVariacao(0, "kg")).toBe("+0,0 kg");
    expect(formatarVariacao(-0.25, "", 2)).toBe("-0,25");
    expect(formatarVariacao(null, "kg")).toBe("—");
  });

  it("monta o nome do arquivo do relatório por paciente", () => {
    const relatorio: RelatorioPaciente = {
      inicio: "2026-12-01",
      fim: "2026-12-31",
      paciente: {
        id: "11111111-1111-4111-8111-111111111111",
        nome: "Maria da Silva",
        dataNascimento: "15/03/1990",
        sexo: "F",
        contato: "maria@example.com",
        email: null,
        telefone: null,
      },
      consultas: [],
      medicoes: [],
    };
    expect(nomeArquivoRelatorioPaciente(relatorio)).toBe(
      "relatorio-paciente-maria-da-silva-2026-12-01-a-2026-12-31.pdf",
    );
  });
});

function relatorioExemplo(): VisaoGeralRelatorio {
  return {
    inicio: "2026-12-01",
    fim: "2026-12-31",
    consultorio: {
      consultasRealizadas: 2,
      novosPacientes: 2,
      retornos: 1,
      taxaRetorno: 50,
      taxaOcupacao: 1.5,
      taxaComparecimento: 50,
      faltas: 1,
      cancelamentos: 1,
    },
    receitaPorMes: [{ mes: "2026-12", receita: 370 }],
    financeiro: {
      receitaPaga: 370,
      receitaPorFormaPagamento: [
        { formaPagamento: "pix", total: 220 },
        { formaPagamento: null, total: 150 },
      ],
      ticketMedioConsulta: 185,
      aReceber: 300,
      aReceberQuantidade: 2,
      vencido: 100,
      vencidoQuantidade: 1,
    },
    pacientesEmRisco: [
      {
        id: "patient-3",
        nome: "Ana Souza",
        contato: "ana@example.com",
        ultimaConsulta: null,
        diasSemConsulta: null,
        motivo: "nunca_atendido",
      },
    ],
  };
}

describe("construirCsv", () => {
  it("monta o CSV com os dados reais do relatório", () => {
    const csv = construirCsv(relatorioExemplo());
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Consultas realizadas";"2"');
    expect(csv).toContain('"Receita por mês";"Receita (R$)"');
    expect(csv).toContain('"2026-12";"370"');
    expect(csv).toContain('"Pix";"220"');
    expect(csv).toContain('"Não informada";"150"');
    expect(csv).toContain('"Ana Souza";"ana@example.com";"Nunca atendido"');
    expect(csv).not.toContain("demonstrativ");
  });
});

describe("detalheErroRelatorio", () => {
  it("aponta API desatualizada no 404", () => {
    expect(
      detalheErroRelatorio({
        response: {
          status: 404,
          data: {
            statusCode: 404,
            error: "Not Found",
            message: "Route GET:/reports/overview not found",
          },
        },
      }),
    ).toContain("HTTP 404");
  });

  it("aponta sessão expirada no 401", () => {
    expect(
      detalheErroRelatorio({ response: { status: 401, data: {} } }),
    ).toContain("HTTP 401");
  });

  it("mostra o status e a mensagem da API no 500", () => {
    expect(
      detalheErroRelatorio({
        response: {
          status: 500,
          data: { codigo: "ERRO_INTERNO", mensagem: "Ocorreu um erro interno." },
        },
      }),
    ).toContain("HTTP 500");
  });

  it("distingue resposta inválida de falha de rede", () => {
    const zod = new Error("falha de validação");
    zod.name = "ZodError";
    expect(detalheErroRelatorio(zod)).toContain("não passou na validação");
    expect(detalheErroRelatorio(new Error("Network Error"))).toContain(
      "não foi possível falar com a API",
    );
  });
});
