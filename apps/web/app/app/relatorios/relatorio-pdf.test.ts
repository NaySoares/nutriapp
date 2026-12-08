// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { gerarRelatorioPdf } from "./relatorio-pdf";
import type { VisaoGeralRelatorio } from "@salgaapp/shared";

const textos: string[] = [];

class JsPDFMock {
  setFontSize = vi.fn();
  setFont = vi.fn();
  addPage = vi.fn();
  splitTextToSize = vi.fn((texto: string) => [texto]);
  text = vi.fn((texto: string | string[]) => {
    textos.push(...(Array.isArray(texto) ? texto : [texto]));
  });
  output = vi.fn(() => new Blob(["pdf"], { type: "application/pdf" }));
}

vi.mock("jspdf", () => ({ jsPDF: JsPDFMock }));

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
        id: "11111111-1111-4111-8111-111111111111",
        nome: "Ana Souza",
        contato: "ana@example.com",
        ultimaConsulta: null,
        diasSemConsulta: null,
        motivo: "nunca_atendido",
      },
    ],
  };
}

describe("gerarRelatorioPdf", () => {
  it("gera um Blob de PDF com os dados reais do relatório", async () => {
    textos.length = 0;
    const blob = await gerarRelatorioPdf(relatorioExemplo());

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(textos).toContain("Relatório do consultório");
    expect(textos).toContain("Período: 01/12/2026 a 31/12/2026");
    expect(textos).toContain("Consultas realizadas: 2");
    expect(textos).toContain("2026-12: R$ 370");
    expect(textos).toContain("Receita via Pix: R$ 220");
    expect(textos).toContain(
      "Ana Souza — ana@example.com — nunca atendido",
    );
  });

  it("informa quando não há pacientes em risco", async () => {
    textos.length = 0;
    const relatorio = relatorioExemplo();
    relatorio.pacientesEmRisco = [];
    await gerarRelatorioPdf(relatorio);
    expect(textos).toContain("Nenhum paciente em risco no momento.");
  });
});
