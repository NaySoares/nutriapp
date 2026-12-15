import type {
  FormaPagamento,
  LancamentoFinanceiroRecord,
} from "@salgaapp/shared";
import { FORMAS_PAGAMENTO_LABELS } from "@salgaapp/shared";
import { Image, Link, Text, View } from "@react-pdf/renderer";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import type { VerificacaoReciboPdf } from "../recibo-verificavel";
import { formatarData } from "../../app/app/financeiro/financeiro-utils";
import { CORES_PDF, estilosPdf } from "./estilos";
import { CartaoDados, PdfLayout } from "./layout";

const money = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Linhas do corpo do recibo (a declaração). */
export function linhasCorpoRecibo(
  entry: LancamentoFinanceiroRecord,
): string[] {
  const paciente = entry.pacienteNome ?? "o paciente";
  const forma = entry.formaPagamento
    ? (FORMAS_PAGAMENTO_LABELS[entry.formaPagamento as FormaPagamento] ??
      entry.formaPagamento)
    : "forma de pagamento não informada";
  const linhas = [
    `Recebi de ${paciente} a importância de ${money(entry.valor)},`,
    `referente a ${entry.descricao} (${entry.categoria}),`,
    `pago via ${forma} em ${formatarData(entry.data)}.`,
  ];
  if (entry.nfseNumero) {
    linhas.push(`Referente à NFS-e nº ${entry.nfseNumero}.`);
  }
  linhas.push("E, por ser verdade, firmo o presente recibo.");
  return linhas;
}

/**
 * Recibo verificável de uma receita paga (layout R1), no sistema de
 * PDFs da P1: dados em cartão, declaração e bloco de conferência com
 * QR code + código verificador legível — sem linha de assinatura e
 * sem upload de assinatura (decisão do usuário em 2026-12-14: a
 * autenticidade se confere na página pública, não na assinatura
 * desenhada). A NFS-e emitida por fora, quando registrada no
 * lançamento, é citada no cartão, na declaração e com link.
 */
export function DocumentoRecibo({
  entry,
  perfil,
  verificacao,
}: {
  entry: LancamentoFinanceiroRecord;
  perfil: PerfilConsultorio;
  verificacao?: VerificacaoReciboPdf;
}) {
  const hoje = new Date().toLocaleDateString("pt-BR");
  const forma = entry.formaPagamento
    ? (FORMAS_PAGAMENTO_LABELS[entry.formaPagamento as FormaPagamento] ??
      entry.formaPagamento)
    : "forma de pagamento não informada";
  const codigo = verificacao?.codigo ?? entry.codigoVerificadorRecibo;

  return (
    <PdfLayout
      titulo="Recibo"
      perfil={perfil}
      geradoEm={hoje}
      rotuloDocumento="Recibo"
    >
      <CartaoDados
        valoresADireita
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
          ...(entry.nfseNumero
            ? [{ rotulo: "NFS-e nº", valor: entry.nfseNumero }]
            : []),
          {
            rotulo: "Valor",
            valor: money(entry.valor),
            numerico: true,
            destaque: true,
          },
        ]}
      />

      <View style={{ marginTop: 18 }}>
        {/* Declaração em parágrafo único, largura cheia e justificado:
            as frases fluem juntas em vez de cada uma terminar no meio
            da página. */}
        <Text style={estilosPdf.paragrafoJustificado}>
          {linhasCorpoRecibo(entry).join(" ")}
        </Text>
        {entry.nfseUrl ? (
          <Text style={estilosPdf.nota}>
            Consulte a NFS-e em:{" "}
            <Link
              src={entry.nfseUrl}
              style={{ color: CORES_PDF.verde, textDecoration: "underline" }}
            >
              {entry.nfseUrl}
            </Link>
          </Text>
        ) : null}
      </View>

      {codigo ? (
        <View
          wrap={false}
          style={{
            marginTop: 28,
            borderWidth: 1,
            borderColor: CORES_PDF.linha,
            borderRadius: 4,
            backgroundColor: CORES_PDF.fundoSuave,
            padding: 14,
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          {verificacao ? (
            // O Image do @react-pdf/renderer não aceita `alt` (não é um
            // <img> HTML) — mesmo caso da logo no cabeçalho.
            // eslint-disable-next-line jsx-a11y/alt-text
            <Image
              src={verificacao.qrDataUrl}
              style={{ width: 92, height: 92, marginRight: 16 }}
            />
          ) : null}
          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontSize: 11,
                fontWeight: "bold",
                color: CORES_PDF.verdeEscuro,
                marginBottom: 4,
              }}
            >
              Confira a autenticidade deste recibo
            </Text>
            <Text
              style={{
                fontSize: 9.5,
                lineHeight: 1.5,
                color: CORES_PDF.tinta,
              }}
            >
              Aponte a câmera para o QR code ou acesse a página pública
              de verificação e informe o código:
            </Text>
            <Text
              style={{
                fontSize: 13,
                fontWeight: "bold",
                letterSpacing: 0.5,
                marginTop: 6,
                color: CORES_PDF.tinta,
              }}
            >
              {codigo}
            </Text>
            {verificacao ? (
              <Text
                style={{
                  fontSize: 8.5,
                  marginTop: 4,
                  color: CORES_PDF.suave,
                }}
              >
                {verificacao.url}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </PdfLayout>
  );
}
