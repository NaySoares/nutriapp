import type {
  FormaPagamento,
  LancamentoFinanceiroRecord,
  ResumoFinanceiro,
} from "@salgaapp/shared";
import { FORMAS_PAGAMENTO_LABELS } from "@salgaapp/shared";
import { Text } from "@react-pdf/renderer";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import { formatarData } from "../../app/app/financeiro/financeiro-utils";
import { estilosPdf } from "./estilos";
import {
  CartaoDados,
  PdfLayout,
  Secao,
  Tabela,
  TextoVazio,
  type LinhaTabela,
} from "./layout";

const money = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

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
    valor: `${entry.tipo === "despesa" ? "- " : ""}${money(entry.valor)}`,
  }));
}

/**
 * Extrato financeiro do mês no layout padrão dos PDFs: resumo em cartão
 * e lançamentos em tabela.
 */
export function DocumentoExtrato({
  mes,
  resumo,
  lancamentos,
  perfil,
}: {
  /** Mês em AAAA-MM. */
  mes: string;
  resumo: ResumoFinanceiro;
  lancamentos: LancamentoFinanceiroRecord[];
  perfil: PerfilConsultorio;
}) {
  const hoje = new Date().toLocaleDateString("pt-BR");
  const mesBr = mes.split("-").reverse().join("/");

  const linhas: LinhaTabela[] = linhasExtrato(lancamentos).map((linha) => ({
    celulas: [
      linha.data,
      linha.descricao,
      linha.paciente,
      linha.categoria,
      linha.formaPagamento,
      linha.status,
      linha.valor,
    ],
  }));

  return (
    <PdfLayout
      titulo={`Extrato financeiro — ${mesBr}`}
      tituloCurto="Extrato financeiro"
      perfil={perfil}
      geradoEm={hoje}
      rotuloDocumento="Extrato"
    >
      <CartaoDados
        itens={[
          {
            rotulo: "Receitas pagas",
            valor: money(resumo.receitas),
            numerico: true,
          },
          {
            rotulo: "Despesas pagas",
            valor: money(resumo.despesas),
            numerico: true,
          },
          {
            rotulo: "Saldo",
            valor: money(resumo.saldo),
            numerico: true,
            destaque: true,
          },
          { rotulo: "A receber", valor: money(resumo.aReceber), numerico: true },
        ]}
      />

      <Secao titulo="Lançamentos">
        <Text style={estilosPdf.meta}>
          {`${lancamentos.length} ${lancamentos.length === 1 ? "lançamento" : "lançamentos"} no período`}
        </Text>
        {lancamentos.length === 0 ? (
          <TextoVazio>Nenhum lançamento no período.</TextoVazio>
        ) : (
          <Tabela
            colunas={[
              { titulo: "Data", flex: 1 },
              { titulo: "Descrição", flex: 2 },
              { titulo: "Paciente", flex: 1.3 },
              { titulo: "Categoria", flex: 1.1 },
              { titulo: "Pagamento", flex: 1.2 },
              { titulo: "Status", flex: 1.1 },
              { titulo: "Valor", flex: 1.3, alinhamento: "direita" },
            ]}
            linhas={linhas}
          />
        )}
      </Secao>
    </PdfLayout>
  );
}
