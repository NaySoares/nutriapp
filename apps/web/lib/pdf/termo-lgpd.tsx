import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { TERMO_SECOES, TERMO_TITULO } from "@salgaapp/shared";
import { CORES_PDF } from "./estilos";

/**
 * PDF do termo aceito (Configurações > Termos e direitos): o texto
 * vigente do shared com a data/versão do aceite registrado, para o
 * usuário guardar a prova do que consentiu. Marca SalgaApp em texto
 * e rodapé discreto, como os outros documentos.
 */
export type DadosTermoPdf = {
  nome: string;
  email: string;
  versaoTermo: string;
  aceitoEm: string;
  ip: string;
  emailSuporte: string;
};

const estilos = StyleSheet.create({
  pagina: {
    fontFamily: "Helvetica",
    fontSize: 10,
    color: CORES_PDF.tinta,
    paddingTop: 48,
    paddingBottom: 48,
    paddingHorizontal: 48,
  },
  marca: {
    fontSize: 14,
    fontWeight: "bold",
    color: CORES_PDF.verde,
  },
  titulo: {
    fontSize: 16,
    fontWeight: "bold",
    marginTop: 14,
  },
  regra: {
    borderBottomWidth: 1,
    borderBottomColor: CORES_PDF.linha,
    marginTop: 10,
    marginBottom: 14,
  },
  aceite: {
    backgroundColor: CORES_PDF.fundoSuave,
    borderWidth: 1,
    borderColor: CORES_PDF.linha,
    borderRadius: 6,
    padding: 10,
    marginBottom: 16,
  },
  aceiteLinha: {
    fontSize: 9.5,
    lineHeight: 1.5,
  },
  secaoTitulo: {
    fontSize: 11,
    fontWeight: "bold",
    marginTop: 14,
    marginBottom: 4,
  },
  paragrafo: {
    fontSize: 10,
    lineHeight: 1.55,
    marginBottom: 6,
  },
  rodape: {
    position: "absolute",
    bottom: 28,
    left: 48,
    right: 48,
    fontSize: 8,
    color: CORES_PDF.suave,
    textAlign: "center",
  },
});

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TermoLgpdPdf({ dados }: { dados: DadosTermoPdf }) {
  return (
    <Document
      title={`${TERMO_TITULO} — versão ${dados.versaoTermo}`}
      author="SalgaApp"
    >
      <Page size="A4" style={estilos.pagina}>
        <Text style={estilos.marca}>SalgaApp</Text>
        <Text style={estilos.titulo}>{TERMO_TITULO}</Text>
        <View style={estilos.regra} />
        <View style={estilos.aceite}>
          <Text style={estilos.aceiteLinha}>
            Aceito por {dados.nome} ({dados.email})
          </Text>
          <Text style={estilos.aceiteLinha}>
            Versão do termo: {dados.versaoTermo} — aceite em{" "}
            {formatarDataHora(dados.aceitoEm)} (IP {dados.ip})
          </Text>
        </View>
        {TERMO_SECOES.map((secao) => (
          <View key={secao.titulo}>
            <Text style={estilos.secaoTitulo}>{secao.titulo}</Text>
            {secao.paragrafos.map((paragrafo) => (
              <Text key={paragrafo.slice(0, 40)} style={estilos.paragrafo}>
                {paragrafo}
              </Text>
            ))}
          </View>
        ))}
        <Text style={estilos.paragrafo}>
          Encarregado de proteção de dados: AxiosLab — {dados.emailSuporte}.
        </Text>
        <Text style={estilos.rodape} fixed>
          gerado pelo SalgaApp
        </Text>
      </Page>
    </Document>
  );
}

/** Gera o blob do PDF (import dinâmico do renderer, como os outros PDFs). */
export async function gerarTermoLgpdPdfBlob(
  dados: DadosTermoPdf,
): Promise<Blob> {
  const { pdf } = await import("@react-pdf/renderer");
  return pdf(<TermoLgpdPdf dados={dados} />).toBlob();
}
