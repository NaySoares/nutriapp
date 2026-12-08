// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { LancamentoFinanceiroRecord } from "@salgaapp/shared";

const { docMock } = vi.hoisted(() => ({
  docMock: {
    setFont: vi.fn(),
    setFontSize: vi.fn(),
    text: vi.fn(),
    setDrawColor: vi.fn(),
    line: vi.fn(),
    splitTextToSize: vi.fn((text: string) => [text]),
    setTextColor: vi.fn(),
    addPage: vi.fn(),
    setPage: vi.fn(),
    getNumberOfPages: vi.fn(() => 1),
    save: vi.fn(),
  },
}));

vi.mock("jspdf", () => ({
  jsPDF: vi.fn(() => docMock),
}));

import {
  gerarExtratoPdf,
  gerarReciboPdf,
  linhasExtrato,
  montarTextoRecibo,
} from "./recibo-pdf";

function lancamento(
  overrides: Partial<LancamentoFinanceiroRecord> = {},
): LancamentoFinanceiroRecord {
  return {
    id: "abc12345-0000-0000-0000-000000000000",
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
    criadoEm: new Date("2026-12-05T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-05T10:00:00.000Z"),
    ...overrides,
  };
}

describe("montarTextoRecibo", () => {
  it("traz paciente, valor, descrição, forma de pagamento, nome e CRN", () => {
    const texto = montarTextoRecibo(lancamento(), {
      nome: "Ana Nutri",
      crn: "123456",
    }).join("\n");
    expect(texto).toContain("Maria Silva");
    expect(texto).toContain("R$ 220,00");
    expect(texto).toContain("Consulta (Consulta)");
    expect(texto).toContain("Pix");
    expect(texto).toContain("05/12/2026");
    expect(texto).toContain("Ana Nutri");
    expect(texto).toContain("CRN 123456");
  });

  it("sem CRN não inclui a linha do CRN", () => {
    const texto = montarTextoRecibo(lancamento(), {
      nome: "Ana Nutri",
      crn: null,
    }).join("\n");
    expect(texto).not.toContain("CRN");
  });

  it("sem paciente usa 'o paciente'", () => {
    const texto = montarTextoRecibo(
      lancamento({ pacienteNome: null }),
      { nome: "Ana Nutri", crn: "123456" },
    ).join("\n");
    expect(texto).toContain("Recebi de o paciente");
  });
});

describe("linhasExtrato", () => {
  it("mapeia os campos e marca a despesa com sinal negativo", () => {
    const linhas = linhasExtrato([
      lancamento(),
      lancamento({
        id: "lancamento-2",
        tipo: "despesa",
        descricao: "Aluguel",
        valor: 1500,
        categoria: "Aluguel",
        formaPagamento: null,
        status: "pendente",
        pacienteNome: null,
      }),
    ]);
    expect(linhas[0]).toEqual({
      data: "05/12/2026",
      descricao: "Consulta",
      paciente: "Maria Silva",
      categoria: "Consulta",
      formaPagamento: "Pix",
      status: "Pago",
      valor: "R$ 220,00",
    });
    expect(linhas[1]?.valor).toBe("− R$ 1.500,00");
    expect(linhas[1]?.formaPagamento).toBe("—");
    expect(linhas[1]?.status).toBe("Pendente");
  });
});

describe("gerarReciboPdf e gerarExtratoPdf", () => {
  it("recibo salva o arquivo com o id curto e escreve o título", () => {
    gerarReciboPdf(lancamento(), { nome: "Ana Nutri", crn: "123456" });
    expect(docMock.save).toHaveBeenCalledWith("recibo-abc12345.pdf");
    expect(docMock.text).toHaveBeenCalledWith(
      "Recibo",
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("extrato salva o arquivo do mês e escreve os totais", () => {
    gerarExtratoPdf(
      "2026-12",
      {
        mes: "2026-12",
        receitas: 220,
        despesas: 120,
        saldo: 100,
        aReceber: 250,
        aReceberQuantidade: 2,
        vencido: 100,
        vencidoQuantidade: 1,
      },
      [lancamento()],
      { nome: "Ana Nutri", crn: "123456" },
    );
    expect(docMock.save).toHaveBeenCalledWith(
      "extrato-financeiro-2026-12.pdf",
    );
    const textos = docMock.text.mock.calls.map((call) => call[0] as string);
    expect(textos.some((texto) => texto.includes("Receitas pagas"))).toBe(
      true,
    );
    expect(textos.some((texto) => texto.includes("Saldo"))).toBe(true);
  });
});
