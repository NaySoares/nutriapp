import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { pdf, type DocumentProps } from "@react-pdf/renderer";
import type { LancamentoFinanceiroRecord } from "@salgaapp/shared";
import {
  gerarExtratoPdf,
  gerarReciboPdf,
  linhasExtrato,
  montarTextoRecibo,
} from "./recibo-pdf";
import { DocumentoExtrato } from "../../../lib/pdf/extrato";
import { DocumentoRecibo } from "../../../lib/pdf/recibo";
import type { PerfilConsultorio } from "../../../lib/pdf-cabecalho";

const perfil: PerfilConsultorio = { nome: "Ana Nutri", crn: "123456" };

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
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
    criadoEm: new Date("2026-12-05T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-05T10:00:00.000Z"),
    ...overrides,
  };
}

function resumoExemplo() {
  return {
    mes: "2026-12",
    receitas: 220,
    despesas: 120,
    saldo: 100,
    aReceber: 250,
    aReceberQuantidade: 2,
    vencido: 100,
    vencidoQuantidade: 1,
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

  it("cita a NFS-e e o código verificador, sem linha de assinatura", () => {
    const texto = montarTextoRecibo(
      lancamento({
        nfseNumero: "000123",
        nfseUrl: "https://nfse.exemplo.gov.br/consulta/000123",
        codigoVerificadorRecibo: "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
      }),
      { nome: "Ana Nutri", crn: "123456" },
      {
        codigo: "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
        url: "https://app.exemplo.com.br/verificar-recibo/?codigo=SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
        qrDataUrl: "data:image/png;base64,AAAA",
      },
    ).join("\n");
    expect(texto).toContain("Referente à NFS-e nº 000123.");
    expect(texto).toContain(
      "Consulte a NFS-e em: https://nfse.exemplo.gov.br/consulta/000123",
    );
    expect(texto).toContain("SALG-7K2P-QX4A-BCDE-FGHJ-KMNP");
    expect(texto).not.toContain("____");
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
    expect(linhas[1]?.valor).toBe("- R$ 1.500,00");
    expect(linhas[1]?.formaPagamento).toBe("—");
    expect(linhas[1]?.status).toBe("Pendente");
  });
});

describe("gerarReciboPdf", () => {
  it("gera um Blob de PDF válido", async () => {
    const blob = await gerarReciboPdf(lancamento(), perfil);

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(0);
    const inicio = new Uint8Array(await blob.arrayBuffer()).slice(0, 5);
    expect(String.fromCharCode(...inicio)).toBe("%PDF-");
  });

  it("inclui os dados, a declaração, o código verificador e a NFS-e, sem assinatura", async () => {
    const { montarVerificacaoRecibo } = await import(
      "../../../lib/recibo-verificavel"
    );
    const entry = lancamento({
      nfseNumero: "000123",
      nfseUrl: "https://nfse.exemplo.gov.br/consulta/000123",
      codigoVerificadorRecibo: "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
    });
    const verificacao = await montarVerificacaoRecibo(
      "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
      "https://app.exemplo.com.br",
    );
    const texto = await textoDoPdf(
      <DocumentoRecibo entry={entry} perfil={perfil} verificacao={verificacao} />,
    );

    expect(texto).toContain("Recibo");
    expect(texto).toContain("Recibo nº");
    expect(texto).toContain("abc12345");
    expect(texto).toContain("Maria Silva");
    expect(texto).toContain("Recebi de Maria Silva a importância de");
    expect(texto).toContain("220,00");
    expect(texto).toContain("referente a Consulta (Consulta)");
    expect(texto).toContain("pago via Pix em 05/12/2026");
    expect(texto).toContain("E, por ser verdade, firmo o presente recibo.");
    expect(texto).toContain("Ana Nutri");
    expect(texto).toContain("CRN 123456");
    expect(texto).toContain("Referente à NFS-e nº 000123.");
    expect(texto).toContain("Confira a autenticidade deste recibo");
    expect(texto).toContain("SALG-7K2P-QX4A-BCDE-FGHJ-KMNP");
    expect(texto).toContain("verificar-recibo");
    expect(texto).not.toContain("____");
    expect(texto).toContain("Recibo gerado pelo SalgaApp em");
  });
});

describe("gerarExtratoPdf", () => {
  it("gera um Blob de PDF válido", async () => {
    const blob = await gerarExtratoPdf(
      "2026-12",
      resumoExemplo(),
      [lancamento()],
      perfil,
    );

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(0);
    const inicio = new Uint8Array(await blob.arrayBuffer()).slice(0, 5);
    expect(String.fromCharCode(...inicio)).toBe("%PDF-");
  });

  it("inclui o resumo e os lançamentos em tabela", async () => {
    const texto = await textoDoPdf(
      <DocumentoExtrato
        mes="2026-12"
        resumo={resumoExemplo()}
        lancamentos={[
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
        ]}
        perfil={perfil}
      />,
    );

    expect(texto).toContain("Extrato financeiro — 12/2026");
    expect(texto).toContain("Receitas pagas");
    expect(texto).toContain("Despesas pagas");
    expect(texto).toContain("Saldo");
    expect(texto).toContain("A receber");
    expect(texto).toContain("2 lançamentos no período");
    expect(texto).toContain("05/12/2026");
    expect(texto).toContain("Consulta");
    expect(texto).toContain("Maria Silva");
    expect(texto).toContain("Pix");
    expect(texto).toContain("Pago");
    expect(texto).toContain("220,00");
    expect(texto).toContain("Aluguel");
    expect(texto).toContain("1.500,00");
    expect(texto).toContain("Pendente");
    expect(texto).toContain("Extrato gerado pelo SalgaApp em");
  });

  it("informa quando não há lançamentos no período", async () => {
    const texto = await textoDoPdf(
      <DocumentoExtrato
        mes="2026-12"
        resumo={resumoExemplo()}
        lancamentos={[]}
        perfil={perfil}
      />,
    );

    expect(texto).toContain("0 lançamentos no período");
    expect(texto).toContain("Nenhum lançamento no período.");
  });
});
