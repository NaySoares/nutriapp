import { jsPDF } from "jspdf";
import type {
  FormaPagamento,
  LancamentoFinanceiroRecord,
  ResumoFinanceiro,
} from "@salgaapp/shared";
import { FORMAS_PAGAMENTO_LABELS } from "@salgaapp/shared";
import { formatarData } from "./financeiro-utils";

/** Dados do consultório usados no cabeçalho dos PDFs (nome e CRN). */
export type PerfilConsultorio = {
  nome: string;
  crn: string | null;
};

const money = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const MARGEM = 20;
const LARGURA_UTIL = 210 - MARGEM * 2;

/** Texto do corpo do recibo (puro, para teste). */
export function montarTextoRecibo(
  entry: LancamentoFinanceiroRecord,
  perfil: PerfilConsultorio,
): string[] {
  const paciente = entry.pacienteNome ?? "o paciente";
  const forma = entry.formaPagamento
    ? (FORMAS_PAGAMENTO_LABELS[entry.formaPagamento as FormaPagamento] ??
      entry.formaPagamento)
    : "forma de pagamento não informada";
  return [
    `Recebi de ${paciente} a importância de ${money(entry.valor)},`,
    `referente a ${entry.descricao} (${entry.categoria}),`,
    `pago via ${forma} em ${formatarData(entry.data)}.`,
    "",
    "E, por ser verdade, firmo o presente recibo.",
    "",
    "",
    "________________________________________",
    perfil.nome,
    perfil.crn ? `CRN ${perfil.crn}` : "",
  ];
}

/** Cabeçalho comum dos PDFs: nome do consultório, CRN e título. */
function cabecalhoConsultorio(
  doc: jsPDF,
  perfil: PerfilConsultorio,
  titulo: string,
): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(perfil.nome, MARGEM, MARGEM);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    perfil.crn ? `Nutricionista — CRN ${perfil.crn}` : "Nutricionista",
    MARGEM,
    MARGEM + 6,
  );
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(titulo, MARGEM, MARGEM + 18);
  doc.setDrawColor(180, 180, 180);
  doc.line(MARGEM, MARGEM + 22, MARGEM + LARGURA_UTIL, MARGEM + 22);
  return MARGEM + 32;
}

/** Gera e baixa o recibo em PDF de uma receita paga. */
export function gerarReciboPdf(
  entry: LancamentoFinanceiroRecord,
  perfil: PerfilConsultorio,
): void {
  const doc = new jsPDF();
  let y = cabecalhoConsultorio(doc, perfil, "Recibo");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`Recibo nº ${entry.id.slice(0, 8)}`, MARGEM, y);
  doc.text(`Data: ${formatarData(entry.data)}`, MARGEM + 110, y);
  y += 12;
  const linhas = montarTextoRecibo(entry, perfil);
  for (const linha of linhas) {
    const partes = doc.splitTextToSize(linha || " ", LARGURA_UTIL);
    for (const parte of partes) {
      doc.text(parte, MARGEM, y);
      y += 6;
    }
  }
  doc.setFontSize(9);
  doc.setTextColor(130, 130, 130);
  doc.text(
    `Recibo gerado pelo SalgaApp em ${formatarData(new Date().toISOString().slice(0, 10))}.`,
    MARGEM,
    297 - 15,
  );
  doc.save(`recibo-${entry.id.slice(0, 8)}.pdf`);
}

export type LinhaExtrato = {
  data: string;
  descricao: string;
  paciente: string;
  categoria: string;
  formaPagamento: string;
  status: string;
  valor: string;
};

/** Linhas da tabela do extrato (puro, para teste). */
export function linhasExtrato(
  lancamentos: LancamentoFinanceiroRecord[],
): LinhaExtrato[] {
  return lancamentos.map((entry) => ({
    data: formatarData(entry.data),
    descricao: entry.descricao,
    paciente: entry.pacienteNome ?? "—",
    categoria: entry.categoria,
    formaPagamento: entry.formaPagamento
      ? (FORMAS_PAGAMENTO_LABELS[entry.formaPagamento as FormaPagamento] ??
        entry.formaPagamento)
      : "—",
    status:
      entry.status === "pago"
        ? "Pago"
        : entry.status === "pendente"
          ? "Pendente"
          : "Vencido",
    valor: `${entry.tipo === "despesa" ? "− " : ""}${money(entry.valor)}`,
  }));
}

const COLUNAS: { titulo: string; x: number; largura: number }[] = [
  { titulo: "Data", x: MARGEM, largura: 22 },
  { titulo: "Descrição", x: MARGEM + 24, largura: 52 },
  { titulo: "Paciente", x: MARGEM + 78, largura: 32 },
  { titulo: "Categoria", x: MARGEM + 112, largura: 24 },
  { titulo: "Pagamento", x: MARGEM + 138, largura: 22 },
  { titulo: "Status", x: MARGEM + 162, largura: 18 },
  { titulo: "Valor", x: MARGEM + 182, largura: 28 },
];

/** Gera e baixa o extrato em PDF dos lançamentos filtrados do mês. */
export function gerarExtratoPdf(
  mes: string,
  resumo: ResumoFinanceiro,
  lancamentos: LancamentoFinanceiroRecord[],
  perfil: PerfilConsultorio,
): void {
  const doc = new jsPDF();
  let y = cabecalhoConsultorio(
    doc,
    perfil,
    `Extrato financeiro — ${mes.split("-").reverse().join("/")}`,
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`Receitas pagas: ${money(resumo.receitas)}`, MARGEM, y);
  doc.text(`Despesas pagas: ${money(resumo.despesas)}`, MARGEM + 85, y);
  y += 7;
  doc.text(`Saldo: ${money(resumo.saldo)}`, MARGEM, y);
  doc.text(`A receber: ${money(resumo.aReceber)}`, MARGEM + 85, y);
  y += 10;
  doc.text(
    `${lancamentos.length} ${lancamentos.length === 1 ? "lançamento" : "lançamentos"} no período`,
    MARGEM,
    y,
  );
  y += 10;

  const desenharCabecalhoTabela = (topo: number) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    for (const coluna of COLUNAS) {
      doc.text(coluna.titulo, coluna.x, topo);
    }
    doc.setDrawColor(180, 180, 180);
    doc.line(MARGEM, topo + 2, MARGEM + LARGURA_UTIL, topo + 2);
  };

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  desenharCabecalhoTabela(y);
  y += 7;
  for (const linha of linhasExtrato(lancamentos)) {
    const valores = [
      linha.data,
      linha.descricao,
      linha.paciente,
      linha.categoria,
      linha.formaPagamento,
      linha.status,
      linha.valor,
    ];
    const partes = COLUNAS.map((coluna, indice) =>
      doc.splitTextToSize(valores[indice] ?? "", coluna.largura - 2),
    );
    const altura = Math.max(...partes.map((parte) => parte.length)) * 5;
    if (y + altura > 280) {
      doc.addPage();
      y = MARGEM;
      desenharCabecalhoTabela(y);
      y += 7;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
    }
    partes.forEach((parte: string[], indice: number) => {
      parte.forEach((texto: string, linhaIndice: number) => {
        doc.text(texto, COLUNAS[indice]!.x, y + linhaIndice * 5);
      });
    });
    y += altura + 2;
  }

  const totalPaginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= totalPaginas; pagina++) {
    doc.setPage(pagina);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(130, 130, 130);
    doc.text(
      `Página ${pagina} de ${totalPaginas} — gerado pelo SalgaApp`,
      MARGEM,
      297 - 12,
    );
    doc.setTextColor(0, 0, 0);
  }
  doc.save(`extrato-financeiro-${mes}.pdf`);
}
