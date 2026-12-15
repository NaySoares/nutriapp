import type {
  FormaPagamento,
  LancamentoFinanceiroRecord,
} from "@salgaapp/shared";
import { FORMAS_PAGAMENTO_LABELS, nomeComPrefixo } from "@salgaapp/shared";
import { Text, View } from "@react-pdf/renderer";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import { formatarData } from "../../app/app/financeiro/financeiro-utils";
import { estilosPdf } from "./estilos";
import { CartaoDados, PdfLayout } from "./layout";

const money = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Linhas do corpo do recibo (a declaração, sem a assinatura). */
export function linhasCorpoRecibo(
  entry: LancamentoFinanceiroRecord,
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
    "E, por ser verdade, firmo o presente recibo.",
  ];
}

/**
 * Recibo de uma receita paga no layout padrão dos PDFs: dados em cartão,
 * texto da declaração e bloco de assinatura.
 */
export function DocumentoRecibo({
  entry,
  perfil,
}: {
  entry: LancamentoFinanceiroRecord;
  perfil: PerfilConsultorio;
}) {
  const hoje = new Date().toLocaleDateString("pt-BR");
  const forma = entry.formaPagamento
    ? (FORMAS_PAGAMENTO_LABELS[entry.formaPagamento as FormaPagamento] ??
      entry.formaPagamento)
    : "forma de pagamento não informada";

  return (
    <PdfLayout
      titulo="Recibo"
      perfil={perfil}
      geradoEm={hoje}
      rotuloDocumento="Recibo"
    >
      <CartaoDados
        itens={[
          { rotulo: "Recibo nº", valor: entry.id.slice(0, 8) },
          { rotulo: "Data", valor: formatarData(entry.data) },
          {
            rotulo: "Paciente",
            valor: entry.pacienteNome ?? "—",
          },
          { rotulo: "Descrição", valor: entry.descricao },
          { rotulo: "Categoria", valor: entry.categoria },
          { rotulo: "Forma de pagamento", valor: forma },
          {
            rotulo: "Valor",
            valor: money(entry.valor),
            numerico: true,
            destaque: true,
          },
        ]}
      />

      <View style={{ marginTop: 18 }}>
        {linhasCorpoRecibo(entry).map((linha, indice) => (
          <Text key={indice} style={estilosPdf.paragrafo}>
            {linha}
          </Text>
        ))}
      </View>

      {/* Bloco de assinatura atual, sem refino nesta PR: a PR R1
          (recibo verificável) substitui a assinatura por código
          verificador + QR, então investir aqui seria retrabalho. */}
      <View style={estilosPdf.assinaturaBloco}>
        <Text style={estilosPdf.assinaturaLinha}>
          ________________________________________
        </Text>
        <Text style={estilosPdf.assinaturaNome}>
          {nomeComPrefixo(perfil.nome, perfil.prefixoNome)}
        </Text>
        {perfil.crn ? (
          <Text style={estilosPdf.assinaturaCrn}>CRN {perfil.crn}</Text>
        ) : null}
      </View>
    </PdfLayout>
  );
}
