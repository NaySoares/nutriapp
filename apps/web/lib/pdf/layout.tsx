import type { ReactNode } from "react";
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { nomeComPrefixo } from "@salgaapp/shared";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import { estilosPdf } from "./estilos";

/** Altura máxima da logo no cabeçalho (pt); a largura segue a proporção. */
const ALTURA_LOGO_PDF = 36;

/** Largura máxima da logo no cabeçalho (pt). */
const LARGURA_MAX_LOGO_PDF = 120;

/**
 * Dimensões da logo no cabeçalho a partir da proporção largura/altura,
 * sem distorcer: logo muito larga encolhe a altura (antes a largura era
 * cortada em 120pt com a altura fixa em 36pt, achatando a imagem) e
 * logo muito alta/estreita mantém a altura máxima. Proporção inválida
 * (zero, negativa, NaN) retorna null e o cabeçalho segue só com texto.
 */
export function dimensoesLogoPdf(
  proporcao: number,
): { width: number; height: number } | null {
  if (!Number.isFinite(proporcao) || proporcao <= 0) return null;
  const width = Math.min(ALTURA_LOGO_PDF * proporcao, LARGURA_MAX_LOGO_PDF);
  return { width, height: width / proporcao };
}

/**
 * Cabeçalho completo dos PDFs (1ª página): nome do consultório e CRN à
 * esquerda, logo à direita quando informada, título do documento e uma
 * linha divisória. Uma logo inválida nunca quebra o PDF: o desenho é
 * ignorado e o cabeçalho segue só com texto.
 */
export function CabecalhoPdf({
  perfil,
  titulo,
}: {
  perfil: PerfilConsultorio;
  titulo: string;
}) {
  const dimensoesLogo = perfil.logo
    ? dimensoesLogoPdf(perfil.logo.proporcao)
    : null;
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
        {perfil.logo && dimensoesLogo ? (
          // O Image do @react-pdf/renderer não aceita `alt` (não é um
          // <img> HTML), por isso a regra de acessibilidade é desligada
          // só aqui.
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image src={perfil.logo.dataUrl} style={dimensoesLogo} />
        ) : null}
      </View>
      <Text style={estilosPdf.titulo}>{titulo}</Text>
      <View style={estilosPdf.regra} />
    </View>
  );
}

/**
 * Faixa compacta das páginas seguintes: nome com prefixo à esquerda e
 * título curto do documento à direita, sem repetir CRN/logo/título
 * completo em toda página. Fica fixa no topo reservado pelo
 * `paddingTop` da página e só é desenhada da 2ª página em diante.
 */
function FaixaCompactaPdf({
  perfil,
  tituloCurto,
}: {
  perfil: PerfilConsultorio;
  tituloCurto: string;
}) {
  return (
    <View
      fixed
      style={estilosPdf.faixaCompactaPosicao}
      render={({ pageNumber }) =>
        pageNumber > 1 ? (
          <View style={estilosPdf.faixaCompacta}>
            <Text style={estilosPdf.faixaCompactaNome}>
              {nomeComPrefixo(perfil.nome, perfil.prefixoNome)}
            </Text>
            <Text style={estilosPdf.faixaCompactaTitulo}>{tituloCurto}</Text>
          </View>
        ) : null
      }
    />
  );
}

/**
 * Documento A4 com o layout padrão: cabeçalho completo na 1ª página,
 * faixa compacta nas seguintes, rodapé discreto "gerado pelo SalgaApp"
 * com a data de geração e o número da página, e o conteúdo do
 * documento. O PDF é sempre claro, independente do tema da tela.
 */
export function PdfLayout({
  titulo,
  tituloCurto,
  perfil,
  geradoEm,
  /** Rótulo do documento no rodapé ("Relatório", "Recibo", "Extrato"...). */
  rotuloDocumento = "Relatório",
  children,
}: {
  titulo: string;
  /** Título curto da faixa compacta; padrão: o próprio título. */
  tituloCurto?: string;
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
        <FaixaCompactaPdf
          perfil={perfil}
          tituloCurto={tituloCurto ?? titulo}
        />
        <CabecalhoPdf perfil={perfil} titulo={titulo} />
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

/**
 * Seção do documento: título em verde e o conteúdo abaixo dele, sem
 * título órfão no fim da página. O bloco título + espaçador de
 * `PRESENCA_MINIMA_SECAO` pt não quebra (`wrap={false}`): se não
 * couber o título mais o início do conteúdo (cabeçalho + primeira
 * linha de uma tabela, por exemplo), a seção começa na página
 * seguinte. O conteúdo sobe com margem negativa do mesmo tamanho,
 * então o espaçador não vira espaço em branco — ele só reserva a
 * presença mínima. (`minPresenceAhead` foi testado e descartado: com
 * valor pequeno o título ainda ficava órfão e com valor maior o
 * renderer empurrava a seção inteira mesmo com espaço de sobra.)
 * Seção longa continua quebrando por dentro normalmente.
 */
const PRESENCA_MINIMA_SECAO = 44;

export function Secao({
  titulo,
  children,
}: {
  titulo: string;
  children: ReactNode;
}) {
  return (
    <View style={estilosPdf.secao}>
      <View wrap={false}>
        <Text style={estilosPdf.secaoTitulo}>{titulo}</Text>
        <View style={{ height: PRESENCA_MINIMA_SECAO }} />
      </View>
      <View style={{ marginTop: -PRESENCA_MINIMA_SECAO }}>{children}</View>
    </View>
  );
}

export type ColunaTabela = {
  titulo: string;
  /** Proporção da largura da coluna dentro da tabela. */
  flex: number;
  /**
   * Alinhamento das células (cabeçalho incluído). Colunas numéricas e
   * monetárias usam "direita" para os valores compararem na vertical.
   */
  alinhamento?: "esquerda" | "direita" | "centro";
};

export type LinhaTabela = {
  celulas: string[];
  /** Linha de detalhe em tom suave, abaixo da linha (opcional). */
  detalhe?: string | null;
  /** Linha de total: negrito sobre fundo verde suave. */
  destaque?: boolean;
};

function estiloAlinhamento(alinhamento: ColunaTabela["alinhamento"]) {
  if (alinhamento === "direita") return estilosPdf.tabelaCelulaDireita;
  if (alinhamento === "centro") return estilosPdf.tabelaCelulaCentro;
  return {};
}

/**
 * Tabela estilizada do layout padrão: cabeçalho em verde suave repetido
 * quando a tabela quebra de página (`fixed` dentro da tabela repete
 * só nas páginas que ela atravessa), linhas zebradas sem quebrar no
 * meio (`wrap={false}`, detalhe junto da linha) e uma linha de
 * detalhe opcional por registro.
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
      <View fixed style={estilosPdf.tabelaCabecalho}>
        {colunas.map((coluna) => (
          <Text
            key={coluna.titulo}
            style={[
              estilosPdf.tabelaCabecalhoCelula,
              estiloAlinhamento(coluna.alinhamento),
              { flex: coluna.flex },
            ]}
          >
            {coluna.titulo}
          </Text>
        ))}
      </View>
      {linhas.map((linha, indice) => {
        const ultima = indice === linhas.length - 1;
        return (
          <View key={indice} wrap={false}>
            <View
              style={[
                estilosPdf.tabelaLinha,
                linha.destaque
                  ? estilosPdf.tabelaLinhaDestaque
                  : indice % 2 === 1
                    ? estilosPdf.tabelaLinhaZebra
                    : {},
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
                    estiloAlinhamento(colunas[i]?.alinhamento),
                    linha.destaque ? estilosPdf.tabelaCelulaDestaque : {},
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

export type ItemCartaoDados = {
  rotulo: string;
  valor: string;
  /** Valor numérico/monetário: alinhado à direita. */
  numerico?: boolean;
  /** Total/saldo: negrito sobre fundo verde suave. */
  destaque?: boolean;
};

/**
 * Cartão com pares rótulo/valor (ex.: dados do paciente). Com
 * `valoresADireita`, todos os valores ficam alinhados à direita —
 * chave numa ponta e valor na outra (recibo).
 */
export function CartaoDados({
  itens,
  valoresADireita = false,
}: {
  itens: ItemCartaoDados[];
  valoresADireita?: boolean;
}) {
  return (
    <View style={estilosPdf.cartao}>
      {itens.map((item) => (
        <View
          key={item.rotulo}
          wrap={false}
          style={[
            estilosPdf.linhaDado,
            item.destaque ? estilosPdf.linhaDadoDestaque : {},
          ]}
        >
          <Text
            style={[
              estilosPdf.rotulo,
              item.destaque ? estilosPdf.valorDestaque : {},
            ]}
          >
            {item.rotulo}
          </Text>
          <Text
            style={[
              estilosPdf.valor,
              item.numerico || valoresADireita
                ? estilosPdf.valorADireita
                : {},
              item.destaque ? estilosPdf.valorDestaque : {},
            ]}
          >
            {item.valor}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Texto de estado vazio de uma seção (sem dados no período). */
export function TextoVazio({ children }: { children: ReactNode }) {
  return <Text style={estilosPdf.textoVazio}>{children}</Text>;
}
