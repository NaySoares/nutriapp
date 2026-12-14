import type { ReactNode } from "react";
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { nomeComPrefixo } from "@salgaapp/shared";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import { estilosPdf } from "./estilos";

/** Altura da logo no cabeçalho (pt); a largura segue a proporção. */
const ALTURA_LOGO_PDF = 36;

/** Largura máxima da logo no cabeçalho (pt). */
const LARGURA_MAX_LOGO_PDF = 120;

/**
 * Cabeçalho padrão dos PDFs: nome do consultório e CRN à esquerda, logo à
 * direita quando informada, título do documento e uma linha divisória.
 * Uma logo inválida nunca quebra o PDF: o desenho é ignorado e o
 * cabeçalho segue só com texto.
 */
export function CabecalhoPdf({
  perfil,
  titulo,
}: {
  perfil: PerfilConsultorio;
  titulo: string;
}) {
  const larguraLogo = perfil.logo
    ? Math.min(ALTURA_LOGO_PDF * perfil.logo.proporcao, LARGURA_MAX_LOGO_PDF)
    : 0;
  return (
    <View>
      <View style={estilosPdf.cabecalho}>
        <View>
          <Text style={estilosPdf.cabecalhoNome}>
            {nomeComPrefixo(perfil.nome, perfil.prefixoNome)}
          </Text>
          <Text style={estilosPdf.cabecalhoCrn}>
            {perfil.crn
              ? `Nutricionista — CRN ${perfil.crn}`
              : "Nutricionista"}
          </Text>
        </View>
        {perfil.logo ? (
          // O Image do @react-pdf/renderer não aceita `alt` (não é um
          // <img> HTML), por isso a regra de acessibilidade é desligada
          // só aqui.
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image
            src={perfil.logo.dataUrl}
            style={{ height: ALTURA_LOGO_PDF, width: larguraLogo }}
          />
        ) : null}
      </View>
      <Text style={estilosPdf.titulo}>{titulo}</Text>
      <View style={estilosPdf.regra} />
    </View>
  );
}

/**
 * Documento A4 com o layout padrão: cabeçalho repetido em todas as
 * páginas, rodapé com a data de geração e o número da página, e o
 * conteúdo do documento. O PDF é sempre claro, independente do tema
 * da tela.
 */
export function PdfLayout({
  titulo,
  perfil,
  geradoEm,
  /** Rótulo do documento no rodapé ("Relatório", "Recibo", "Extrato"...). */
  rotuloDocumento = "Relatório",
  children,
}: {
  titulo: string;
  perfil: PerfilConsultorio;
  /** Data de geração em dd/mm/aaaa, exibida no rodapé. */
  geradoEm: string;
  rotuloDocumento?: string;
  children: ReactNode;
}) {
  return (
    <Document
      title={titulo}
      author={nomeComPrefixo(perfil.nome, perfil.prefixoNome)}
      creator="SalgaApp"
    >
      <Page size="A4" style={estilosPdf.pagina}>
        <View fixed>
          <CabecalhoPdf perfil={perfil} titulo={titulo} />
        </View>
        {children}
        <View fixed style={estilosPdf.rodape}>
          <Text style={estilosPdf.rodapeTexto}>
            {`${rotuloDocumento} gerado pelo SalgaApp em ${geradoEm}.`}
          </Text>
          <Text
            style={estilosPdf.rodapeTexto}
            render={({ pageNumber, totalPages }) =>
              `Página ${pageNumber} de ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}

/** Seção do documento: título em verde e o conteúdo abaixo dele. */
export function Secao({
  titulo,
  children,
}: {
  titulo: string;
  children: ReactNode;
}) {
  return (
    <View style={estilosPdf.secao}>
      <Text style={estilosPdf.secaoTitulo}>{titulo}</Text>
      {children}
    </View>
  );
}

export type ColunaTabela = {
  titulo: string;
  /** Proporção da largura da coluna dentro da tabela. */
  flex: number;
};

export type LinhaTabela = {
  celulas: string[];
  /** Linha de detalhe em tom suave, abaixo da linha (opcional). */
  detalhe?: string | null;
};

/**
 * Tabela estilizada do layout padrão: cabeçalho em verde suave, linhas
 * zebradas e uma linha de detalhe opcional por registro.
 */
export function Tabela({
  colunas,
  linhas,
}: {
  colunas: ColunaTabela[];
  linhas: LinhaTabela[];
}) {
  return (
    <View style={estilosPdf.tabela}>
      <View style={estilosPdf.tabelaCabecalho}>
        {colunas.map((coluna) => (
          <Text
            key={coluna.titulo}
            style={[estilosPdf.tabelaCabecalhoCelula, { flex: coluna.flex }]}
          >
            {coluna.titulo}
          </Text>
        ))}
      </View>
      {linhas.map((linha, indice) => {
        const ultima = indice === linhas.length - 1;
        return (
          <View key={indice}>
            <View
              style={[
                estilosPdf.tabelaLinha,
                indice % 2 === 1 ? estilosPdf.tabelaLinhaZebra : {},
                ultima && !linha.detalhe
                  ? { borderBottomWidth: 0 }
                  : {},
              ]}
            >
              {linha.celulas.map((celula, i) => (
                <Text
                  key={i}
                  style={[
                    estilosPdf.tabelaCelula,
                    { flex: colunas[i]?.flex ?? 1 },
                  ]}
                >
                  {celula}
                </Text>
              ))}
            </View>
            {linha.detalhe ? (
              <Text
                style={[
                  estilosPdf.tabelaDetalhe,
                  ultima ? { borderBottomWidth: 0 } : {},
                ]}
              >
                {linha.detalhe}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** Cartão com pares rótulo/valor (ex.: dados do paciente). */
export function CartaoDados({
  itens,
}: {
  itens: { rotulo: string; valor: string }[];
}) {
  return (
    <View style={estilosPdf.cartao}>
      {itens.map((item) => (
        <View key={item.rotulo} style={estilosPdf.linhaDado}>
          <Text style={estilosPdf.rotulo}>{item.rotulo}</Text>
          <Text style={estilosPdf.valor}>{item.valor}</Text>
        </View>
      ))}
    </View>
  );
}

/** Texto de estado vazio de uma seção (sem dados no período). */
export function TextoVazio({ children }: { children: ReactNode }) {
  return <Text style={estilosPdf.textoVazio}>{children}</Text>;
}
