import { StyleSheet } from "@react-pdf/renderer";

/**
 * Cores da marca usadas nos PDFs (as mesmas da identidade visual do app).
 * O PDF é sempre claro, independente do tema da tela — é um documento
 * impresso, não uma tela do sistema.
 */
export const CORES_PDF = {
  verde: "#287653",
  verdeEscuro: "#1e5c40",
  verdeSuave: "#e7f0e8",
  tinta: "#1f2a22",
  suave: "#627368",
  linha: "#dfe7df",
  fundoSuave: "#f6f9f6",
  zebra: "#f0f5f0",
  branco: "#ffffff",
} as const;

/**
 * Estilos do layout padrão dos PDFs. Fonte Helvetica (embutida no PDF,
 * sem precisar registrar fonte externa) e medidas em pontos (A4 =
 * 595 × 842 pt).
 */
export const estilosPdf = StyleSheet.create({
  pagina: {
    fontFamily: "Helvetica",
    fontSize: 10,
    color: CORES_PDF.tinta,
    // Reserva o topo para a faixa compacta das páginas seguintes
    // (cabeçalho completo só na 1ª página, no fluxo do documento).
    paddingTop: 58,
    paddingBottom: 48,
    paddingHorizontal: 48,
  },
  cabecalho: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  cabecalhoNome: {
    fontSize: 14,
    fontWeight: "bold",
    color: CORES_PDF.verde,
  },
  cabecalhoCrn: {
    fontSize: 9,
    color: CORES_PDF.suave,
    marginTop: 2,
  },
  /** Faixa compacta das páginas 2+: nome com prefixo + título curto. */
  faixaCompactaPosicao: {
    position: "absolute",
    top: 26,
    left: 48,
    right: 48,
  },
  faixaCompacta: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    borderBottomWidth: 1,
    borderBottomColor: CORES_PDF.linha,
    paddingBottom: 6,
  },
  faixaCompactaNome: {
    fontSize: 9,
    fontWeight: "bold",
    color: CORES_PDF.verde,
  },
  faixaCompactaTitulo: {
    fontSize: 8.5,
    color: CORES_PDF.suave,
  },
  titulo: {
    fontSize: 16,
    fontWeight: "bold",
    marginTop: 14,
  },
  regra: {
    borderBottomWidth: 1,
    borderBottomColor: CORES_PDF.linha,
    marginTop: 8,
    marginBottom: 10,
  },
  meta: {
    fontSize: 9,
    color: CORES_PDF.suave,
    marginBottom: 3,
  },
  secao: {
    marginTop: 14,
  },
  secaoTitulo: {
    fontSize: 12,
    fontWeight: "bold",
    color: CORES_PDF.verdeEscuro,
    marginBottom: 6,
  },
  cartao: {
    backgroundColor: CORES_PDF.fundoSuave,
    borderWidth: 1,
    borderColor: CORES_PDF.linha,
    borderRadius: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  linhaDado: {
    flexDirection: "row",
    paddingVertical: 2,
  },
  rotulo: {
    width: 130,
    fontSize: 9,
    color: CORES_PDF.suave,
  },
  valor: {
    flex: 1,
    fontSize: 10,
  },
  /** Valor numérico/monetário do cartão, alinhado à direita. */
  valorNumerico: {
    textAlign: "right",
  },
  /** Linha de destaque do cartão (total/saldo): fundo verde suave. */
  linhaDadoDestaque: {
    backgroundColor: CORES_PDF.verdeSuave,
    borderRadius: 3,
    paddingHorizontal: 6,
    marginHorizontal: -6,
  },
  valorDestaque: {
    fontWeight: "bold",
    color: CORES_PDF.verdeEscuro,
  },
  tabela: {
    borderWidth: 1,
    borderColor: CORES_PDF.linha,
    borderRadius: 4,
  },
  tabelaCabecalho: {
    flexDirection: "row",
    backgroundColor: CORES_PDF.verdeSuave,
    borderBottomWidth: 1,
    borderBottomColor: CORES_PDF.linha,
  },
  tabelaCabecalhoCelula: {
    fontSize: 9,
    fontWeight: "bold",
    color: CORES_PDF.verdeEscuro,
    paddingVertical: 5,
    paddingHorizontal: 6,
  },
  tabelaLinha: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: CORES_PDF.linha,
  },
  tabelaLinhaZebra: {
    backgroundColor: CORES_PDF.zebra,
  },
  tabelaCelula: {
    fontSize: 9.5,
    paddingVertical: 5,
    paddingHorizontal: 6,
  },
  /** Célula numérica/monetária, alinhada à direita para comparar. */
  tabelaCelulaDireita: {
    textAlign: "right",
  },
  tabelaCelulaCentro: {
    textAlign: "center",
  },
  /** Linha de total da tabela: fundo verde suave + texto em negrito. */
  tabelaLinhaDestaque: {
    backgroundColor: CORES_PDF.verdeSuave,
  },
  tabelaCelulaDestaque: {
    fontWeight: "bold",
    color: CORES_PDF.verdeEscuro,
  },
  tabelaDetalhe: {
    fontSize: 8.5,
    color: CORES_PDF.suave,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: CORES_PDF.linha,
  },
  textoVazio: {
    fontSize: 10,
    color: CORES_PDF.suave,
  },
  nota: {
    fontSize: 9,
    color: CORES_PDF.suave,
    marginTop: 6,
  },
  /** Parágrafo do corpo de um documento (ex.: texto do recibo). */
  paragrafo: {
    fontSize: 11,
    lineHeight: 1.6,
    marginBottom: 8,
  },
  /** Bloco de assinatura (linha + nome + CRN, centralizado). */
  assinaturaBloco: {
    marginTop: 48,
    alignItems: "center",
  },
  assinaturaLinha: {
    fontSize: 10,
    marginBottom: 4,
  },
  assinaturaNome: {
    fontSize: 11,
    fontWeight: "bold",
  },
  assinaturaCrn: {
    fontSize: 9,
    color: CORES_PDF.suave,
    marginTop: 2,
  },
  rodape: {
    position: "absolute",
    bottom: 28,
    left: 48,
    right: 48,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: CORES_PDF.linha,
    paddingTop: 6,
  },
  rodapeTexto: {
    fontSize: 8,
    color: CORES_PDF.suave,
  },
});
