import { describe, expect, it } from "vitest";
import {
  agruparReceitasPorSemana,
  formatarData,
  gerarCsvLancamentos,
  hojeLocal,
  mesAtualLocal,
  rotuloMes,
  rotuloMesCurto,
  ultimosMeses,
  iniciaisDoNome,
} from "./financeiro-utils";
import type { LancamentoFinanceiroRecord } from "@salgaapp/shared";

describe("mesAtualLocal e rotuloMes", () => {
  it("formata o mês atual e o rótulo em pt-BR", () => {
    expect(mesAtualLocal(new Date(2026, 11, 8))).toBe("2026-12");
    expect(rotuloMes("2026-12")).toBe("Dezembro de 2026");
    expect(rotuloMes("2026-01")).toBe("Janeiro de 2026");
    expect(rotuloMesCurto("2026-12")).toBe("dez/26");
    expect(rotuloMesCurto("2026-01")).toBe("jan/26");
  });
});

describe("ultimosMeses", () => {
  it("lista os últimos meses do mais recente ao mais antigo, virando o ano", () => {
    const meses = ultimosMeses(3, new Date(2026, 0, 15));
    expect(meses.map((mes) => mes.value)).toEqual([
      "2026-01",
      "2025-12",
      "2025-11",
    ]);
    expect(meses[0]?.label).toBe("Janeiro de 2026");
  });
});

describe("agruparReceitasPorSemana", () => {
  it("soma só receitas pagas, por semana do mês", () => {
    const faixas = agruparReceitasPorSemana(
      [
        {
          data: "2026-12-02",
          valor: 220,
          tipo: "receita",
          status: "pago",
        },
        {
          data: "2026-12-05",
          valor: 100,
          tipo: "receita",
          status: "pendente",
        },
        {
          data: "2026-12-10",
          valor: 150,
          tipo: "receita",
          status: "pago",
        },
        {
          data: "2026-12-12",
          valor: 500,
          tipo: "despesa",
          status: "pago",
        },
        {
          data: "2026-12-25",
          valor: 80,
          tipo: "receita",
          status: "pago",
        },
      ],
      "2026-12",
    );
    expect(faixas).toEqual([
      { rotulo: "01–07", valor: 220 },
      { rotulo: "08–14", valor: 150 },
      { rotulo: "15–21", valor: 0 },
      { rotulo: "22–31", valor: 80 },
    ]);
  });
});

describe("formatarData e iniciaisDoNome", () => {
  it("formata data e iniciais", () => {
    expect(formatarData("2026-12-08")).toBe("08/12/2026");
    expect(iniciaisDoNome("Maria Silva")).toBe("MS");
    expect(iniciaisDoNome("Ana")).toBe("A");
    expect(iniciaisDoNome(null)).toBe("—");
  });

  it("hojeLocal usa o relógio local", () => {
    expect(hojeLocal(new Date(2026, 11, 8, 10, 30))).toBe("2026-12-08");
  });
});

describe("gerarCsvLancamentos", () => {
  const lancamento = (
    overrides: Partial<LancamentoFinanceiroRecord> = {},
  ): LancamentoFinanceiroRecord => ({
    id: "lancamento-1",
    nutricionistaId: "owner-id",
    tipo: "receita",
    descricao: "Consulta",
    valor: 220,
    data: "2026-12-05",
    dataVencimento: "2026-12-05",
    categoria: "Consulta",
    formaPagamento: "pix",
    status: "pago",
    pacienteId: "patient-1",
    pacienteNome: "Maria Silva",
    agendamentoId: "appointment-1",
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
    criadoEm: new Date("2026-12-05T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-05T10:00:00.000Z"),
    ...overrides,
  });

  it("gera cabeçalho e linhas com separador ; e decimal com vírgula", () => {
    const csv = gerarCsvLancamentos([
      lancamento(),
      lancamento({
        id: "lancamento-2",
        tipo: "despesa",
        descricao: "Aluguel",
        valor: 1500.5,
        data: "2026-12-10",
        dataVencimento: "2026-12-10",
        categoria: "Aluguel",
        formaPagamento: null,
        status: "pendente",
        pacienteId: null,
        pacienteNome: null,
      }),
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const linhas = csv.replace(/^\uFEFF/, "").trim().split("\n");
    expect(linhas[0]).toBe(
      "Data;Vencimento;Descrição;Paciente;Categoria;Tipo;Forma de pagamento;Status;Valor (R$)",
    );
    expect(linhas[1]).toBe(
      "05/12/2026;05/12/2026;Consulta;Maria Silva;Consulta;Receita;pix;Pago;220,00",
    );
    expect(linhas[2]).toBe(
      "10/12/2026;10/12/2026;Aluguel;;Aluguel;Despesa;;Pendente;1500,50",
    );
  });

  it("escapa campos com ponto e vírgula ou aspas", () => {
    const csv = gerarCsvLancamentos([
      lancamento({ descricao: 'Consulta; retorno "urgente"' }),
    ]);
    expect(csv).toContain('"Consulta; retorno ""urgente"""');
  });

  it("gera só o cabeçalho sem lançamentos", () => {
    const csv = gerarCsvLancamentos([]);
    expect(csv.replace(/^\uFEFF/, "").trim().split("\n")).toHaveLength(1);
  });
});
