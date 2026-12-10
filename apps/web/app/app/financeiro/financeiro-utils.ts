import type { LancamentoFinanceiroRecord } from "@salgaapp/shared";

/** Mês atual (AAAA-MM) no relógio local do navegador. */
export function mesAtualLocal(agora: Date = new Date()): string {
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`;
}

/** Rótulo em pt-BR, ex.: "Dezembro de 2026". */
export function rotuloMes(mes: string): string {
  const [ano, mesNum] = mes.split("-").map(Number);
  const rotulo = new Date(ano!, mesNum! - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
  return rotulo.charAt(0).toUpperCase() + rotulo.slice(1);
}

/** Rótulo curto em pt-BR, ex.: "dez/26". */
export function rotuloMesCurto(mes: string): string {
  const [ano, mesNum] = mes.split("-").map(Number);
  const curto = new Date(ano!, mesNum! - 1, 1).toLocaleDateString("pt-BR", {
    month: "short",
  });
  return `${curto.replace(".", "")}/${String(ano).slice(2)}`;
}

/** Últimos N meses a partir da referência (o mais recente primeiro). */
export function ultimosMeses(
  quantidade: number,
  referencia: Date = new Date(),
): { value: string; label: string }[] {
  const meses: { value: string; label: string }[] = [];
  let ano = referencia.getFullYear();
  let mes = referencia.getMonth() + 1;
  for (let i = 0; i < quantidade; i++) {
    const value = `${ano}-${String(mes).padStart(2, "0")}`;
    meses.push({ value, label: rotuloMes(value) });
    mes -= 1;
    if (mes === 0) {
      mes = 12;
      ano -= 1;
    }
  }
  return meses;
}

export type FaixaSemanal = { rotulo: string; valor: number };

/**
 * Receitas pagas agrupadas por semana do mês (01–07, 08–14, 15–21, 22–fim),
 * para o gráfico de entradas do mês. Valores em reais.
 */
export function agruparReceitasPorSemana(
  lancamentos: Pick<
    LancamentoFinanceiroRecord,
    "data" | "valor" | "tipo" | "status"
  >[],
  mes: string,
): FaixaSemanal[] {
  const [ano, mesNum] = mes.split("-").map(Number);
  const ultimoDia = new Date(ano!, mesNum!, 0).getDate();
  const faixas = [
    { inicio: 1, fim: 7 },
    { inicio: 8, fim: 14 },
    { inicio: 15, fim: 21 },
    { inicio: 22, fim: ultimoDia },
  ];
  return faixas.map(({ inicio, fim }) => {
    const valor = lancamentos
      .filter(
        (lancamento) =>
          lancamento.tipo === "receita" &&
          lancamento.status === "pago" &&
          Number(lancamento.data.slice(8, 10)) >= inicio &&
          Number(lancamento.data.slice(8, 10)) <= fim,
      )
      .reduce((total, lancamento) => total + lancamento.valor, 0);
    return {
      rotulo: `${String(inicio).padStart(2, "0")}–${String(fim).padStart(2, "0")}`,
      valor: Math.round(valor * 100) / 100,
    };
  });
}

/** Iniciais do nome (até 2 letras) para o avatar da linha. */
export function iniciaisDoNome(nome: string | null): string {
  if (!nome) return "—";
  return nome
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((parte) => parte[0])
    .join("")
    .toUpperCase();
}

/** Data AAAA-MM-DD para DD/MM/AAAA. */
export function formatarData(dataISO: string): string {
  const [ano, mes, dia] = dataISO.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** Data de hoje (AAAA-MM-DD) no relógio local do navegador. */
export function hojeLocal(agora: Date = new Date()): string {
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
}

const escaparCsv = (valor: string): string =>
  /[";\n]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor;

/**
 * Lançamentos em CSV (separador `;`, decimal com vírgula, BOM para o
 * Excel abrir com os acentos certos). Uma linha por lançamento, na
 * mesma ordem recebida.
 */
export function gerarCsvLancamentos(
  lancamentos: LancamentoFinanceiroRecord[],
): string {
  const linhas = [
    "Data;Vencimento;Descrição;Paciente;Categoria;Tipo;Forma de pagamento;Status;Valor (R$)",
    ...lancamentos.map((lancamento) =>
      [
        formatarData(lancamento.data),
        formatarData(lancamento.dataVencimento),
        lancamento.descricao,
        lancamento.pacienteNome ?? "",
        lancamento.categoria,
        lancamento.tipo === "receita" ? "Receita" : "Despesa",
        lancamento.formaPagamento ?? "",
        lancamento.status === "pago"
          ? "Pago"
          : lancamento.status === "pendente"
            ? "Pendente"
            : "Vencido",
        lancamento.valor
          .toFixed(2)
          .replace(".", ","),
      ]
        .map(escaparCsv)
        .join(";"),
    ),
  ];
  return "\uFEFF" + linhas.join("\n") + "\n";
}

/** Baixa um arquivo de texto no navegador (CSV, por exemplo). */
export function baixarArquivo(
  nome: string,
  conteudo: string,
  tipo: string,
): void {
  const blob = new Blob([conteudo], { type: `${tipo};charset=utf-8` });
  baixarBlob(blob, nome);
}

/** Baixa um Blob já montado no navegador (PDF, por exemplo). */
export function baixarBlob(blob: Blob, nome: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  URL.revokeObjectURL(url);
}
