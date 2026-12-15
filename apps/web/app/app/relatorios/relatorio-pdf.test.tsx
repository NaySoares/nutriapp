import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { pdf, type DocumentProps } from "@react-pdf/renderer";
import { gerarRelatorioPdf } from "./relatorio-pdf";
import { DocumentoRelatorioGeral } from "../../../lib/pdf/relatorio-geral";
import type { VisaoGeralRelatorio } from "@salgaapp/shared";
import type { PerfilConsultorio } from "../../../lib/pdf-cabecalho";

const perfil: PerfilConsultorio = {
  nome: "Dra. Ana Nutri",
  crn: "123456",
};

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

/**
 * Extrai o texto dos streams de conteúdo do PDF. O @react-pdf/renderer
 * escreve os textos como hex (WinAnsi) dentro de operadores TJ, então o
 * `toString()` cru não contém as frases — é preciso decodificar os
 * grupos hex dos streams e juntá-los na ordem de renderização.
 */
async function textoDoPdf(elemento: ReactElement<DocumentProps>) {
  const pdfString = await pdf(elemento).toString();
  const trechos = pdfString
    .split("\nstream\n")
    .slice(1)
    .map((parte) => parte.split("endstream")[0] ?? "");
  const hex = trechos.flatMap((trecho) =>
    [...trecho.matchAll(/<([0-9a-fA-F]+)>/g)].map((m) => m[1] ?? ""),
  );
  return hex
    .map((h) => Buffer.from(h, "hex").toString("latin1"))
    .join("")
    .replace(/\u0097/g, "—");
}

describe("gerarRelatorioPdf", () => {
  it("gera um Blob de PDF válido", async () => {
    const blob = await gerarRelatorioPdf(relatorioExemplo(), perfil);

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(0);
    const inicio = new Uint8Array(await blob.arrayBuffer()).slice(0, 5);
    expect(String.fromCharCode(...inicio)).toBe("%PDF-");
  });

  it("inclui o período, o consultório e o cabeçalho", async () => {
    const texto = await textoDoPdf(
      <DocumentoRelatorioGeral relatorio={relatorioExemplo()} perfil={perfil} />,
    );

    expect(texto).toContain("Dra. Ana Nutri");
    expect(texto).toContain("Nutricionista — CRN 123456");
    expect(texto).toContain("Relatório do consultório");
    expect(texto).toContain("Período: 01/12/2026 a 31/12/2026");
    // Data de geração só no rodapé, sem duplicar no topo.
    expect(texto).not.toContain("Gerado em");
    expect(texto).toContain("Relatório gerado pelo SalgaApp em");
    expect(texto).toContain("Consultas realizadas");
    expect(texto).toContain("Novos pacientes");
    expect(texto).toContain("Taxa de retorno");
    expect(texto).toContain("50%");
    expect(texto).toContain("Faltas");
    expect(texto).toContain("Cancelamentos");
  });

  it("lista a receita por mês e por forma de pagamento", async () => {
    const texto = await textoDoPdf(
      <DocumentoRelatorioGeral relatorio={relatorioExemplo()} perfil={perfil} />,
    );

    expect(texto).toContain("Receita por mês");
    expect(texto).toContain("2026-12");
    expect(texto).toContain("370");
    expect(texto).toContain("Receita por forma de pagamento");
    expect(texto).toContain("Pix");
    expect(texto).toContain("220");
    expect(texto).toContain("Não informada");
    expect(texto).toContain("150");
    // Linha de total em destaque nas duas tabelas de receita
    // (370 = 220 + 150 na forma de pagamento; mês único de 370).
    expect(texto.match(/Total/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("inclui o financeiro com ticket médio, a receber e vencido", async () => {
    const texto = await textoDoPdf(
      <DocumentoRelatorioGeral relatorio={relatorioExemplo()} perfil={perfil} />,
    );

    expect(texto).toContain("Financeiro");
    expect(texto).toContain("Receita paga");
    expect(texto).toContain("Ticket médio por consulta");
    expect(texto).toContain("185");
    expect(texto).toContain("A receber");
    expect(texto).toContain("300");
    expect(texto).toContain("2 lançamentos");
    expect(texto).toContain("Vencido");
    expect(texto).toContain("100");
    expect(texto).toContain("1 lançamento");
  });

  it("lista os pacientes em risco", async () => {
    const texto = await textoDoPdf(
      <DocumentoRelatorioGeral relatorio={relatorioExemplo()} perfil={perfil} />,
    );

    expect(texto).toContain("Pacientes em risco");
    expect(texto).toContain("Ana Souza");
    expect(texto).toContain("ana@example.com");
    expect(texto).toContain("nunca atendido");
  });

  it("informa quando não há pacientes em risco", async () => {
    const relatorio = relatorioExemplo();
    relatorio.pacientesEmRisco = [];
    const texto = await textoDoPdf(
      <DocumentoRelatorioGeral relatorio={relatorio} perfil={perfil} />,
    );

    expect(texto).toContain("Nenhum paciente em risco no momento.");
  });

  it("informa quando não há receita no período", async () => {
    const relatorio = relatorioExemplo();
    relatorio.receitaPorMes = [];
    relatorio.financeiro.receitaPorFormaPagamento = [];
    const texto = await textoDoPdf(
      <DocumentoRelatorioGeral relatorio={relatorio} perfil={perfil} />,
    );

    expect(texto).toContain("Sem receita no período.");
    expect(texto).toContain("Sem receita por forma de pagamento no período.");
  });
});
