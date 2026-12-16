import type { PlanoPacienteRecord } from "@salgaapp/shared";
import { Text } from "@react-pdf/renderer";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import { estilosPdf } from "./estilos";
import {
  CartaoDados,
  PdfLayout,
  Secao,
  Tabela,
  TextoVazio,
  type ItemCartaoDados,
  type LinhaTabela,
} from "./layout";

/**
 * Plano alimentar como documento próprio (layout P2): o papel que o
 * paciente leva para casa, no mesmo sistema dos relatórios/recibo/
 * extrato (cabeçalho do consultório com nome com prefixo Dr./Dra., CRN
 * e logo, faixa compacta nas páginas seguintes, rodapé "gerado pelo
 * SalgaApp" + paginação, sempre claro). Antes, "Imprimir / PDF" era
 * `window.print()` da tela de edição.
 *
 * Os dados de entrada são uma forma normalizada e só com campos reais
 * do plano: quem chama monta a partir do registro salvo
 * (`dadosPlanoAlimentarPdf`) ou do estado editável da tela (para o PDF
 * refletir o que está na tela, mesmo antes do autosave confirmar).
 * Nutriente ausente é `null` e aparece como "—", nunca como zero:
 * total com algum dado faltando é parcial e marcado com "*"; total sem
 * nenhum dado é "—".
 */

export type NutrientesPdf = {
  energiaKcal: number | null;
  proteinaG: number | null;
  lipidiosG: number | null;
  carboidratoG: number | null;
  fibraG: number | null;
  sodioMg: number | null;
};

export type SubstitutoPdf = {
  nome: string;
  /**
   * Alimento do substituto, para buscar a medida padrão cadastrada
   * quando o PDF inclui medidas caseiras e o substituto não tem
   * medida na tela (mesma regra do item). Null/ausente sai só em
   * gramas, salvo medida já prescrita nele.
   */
  alimentoId?: string | null;
  gramas: number;
  /** Medida caseira da porção, quando prescrita nela (null = só gramas). */
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  nutrientes: NutrientesPdf;
};

/** Alimento de dentro de um "alimento especial" no documento. */
export type ComposicaoPdf = {
  nome: string;
  /** Alimento da composição, para a medida padrão no PDF (como o item). */
  alimentoId?: string | null;
  gramas: number;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
};

export type ItemPlanoPdf = {
  nome: string;
  /**
   * Alimento do item, para buscar a medida padrão cadastrada quando o
   * PDF inclui medidas caseiras e o item não tem medida na tela.
   * Null/ausente (alimento especial) sai só em gramas.
   */
  alimentoId?: string | null;
  gramas: number;
  /** Medida caseira, quando o item foi lançado nela (ex.: "colher de sopa"). */
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  nutrientes: NutrientesPdf;
  /** Substitutos salvos no plano; não somam nos totais. */
  substitutos: SubstitutoPdf[];
  /**
   * Alimentos de uma receita que entrou como um item só ("alimento
   * especial"); os nutrientes do item já são a soma deles.
   */
  composicao: ComposicaoPdf[] | null;
  /** Descrição da receita do alimento especial, quando houver. */
  descricaoEspecial: string | null;
};

export type RefeicaoPlanoPdf = {
  nome: string;
  horario: string | null;
  /** Rótulo da categoria ("Almoço"); omitido no documento se igual ao nome. */
  categoria: string | null;
  descricao: string | null;
  itens: ItemPlanoPdf[];
  /**
   * Nutrientes gravados da refeição quando ela não tem itens (receita
   * preparada aplicada como refeição): são os valores da porção, sem
   * inventar alimentos. Null nos demais casos.
   */
  nutrientesSemItens: NutrientesPdf | null;
  porcaoGramas: number | null;
};

export type DadosPlanoAlimentarPdf = {
  nome: string;
  pacienteNome: string;
  /** Data de criação do plano já formatada (dd/mm/aaaa); null se não salvo. */
  criadoEm: string | null;
  metaKcal: number | null;
  objetivo: string | null;
  /** Descrição do plano, exibida como observações; null omite a seção. */
  descricao: string | null;
  refeicoes: RefeicaoPlanoPdf[];
};

const CATEGORIA_LABELS: Record<string, string> = {
  cafe_da_manha: "Café da manhã",
  lanche: "Lanche",
  almoco: "Almoço",
  jantar: "Jantar",
  ceia: "Ceia",
  outro: "Outro",
};

const fmt = (valor: number, casas = 0) =>
  valor.toLocaleString("pt-BR", {
    maximumFractionDigits: casas,
    minimumFractionDigits: casas,
  });

/** Gramas sem casa decimal desnecessária ("200 g", "12,5 g"). */
const fmtGramas = (gramas: number) =>
  `${fmt(gramas, Number.isInteger(gramas) ? 0 : 1)} g`;

/** Valor de nutriente ou "—" quando o dado não existe (nunca zero falso). */
function fmtNutriente(
  valor: number | null,
  unidade: string,
  casas = 0,
): string {
  return valor === null ? "—" : `${fmt(valor, casas)} ${unidade}`;
}

type CampoNutriente = keyof NutrientesPdf;

const NUTRIENTE_LABELS: Record<CampoNutriente, string> = {
  energiaKcal: "Energia",
  carboidratoG: "Carboidrato",
  proteinaG: "Proteína",
  lipidiosG: "Lipídios",
  fibraG: "Fibra",
  sodioMg: "Sódio",
};

type TotalNutriente = {
  /** Soma dos valores existentes; null quando nenhum item tem o dado. */
  valor: number | null;
  /** True quando algum item não tem o dado (total parcial). */
  parcial: boolean;
};

function totalNutriente(
  valores: (number | null)[],
): TotalNutriente {
  const existentes = valores.filter(
    (valor): valor is number => valor !== null,
  );
  return {
    valor:
      existentes.length === 0
        ? null
        : existentes.reduce((soma, valor) => soma + valor, 0),
    parcial: existentes.length > 0 && existentes.length < valores.length,
  };
}

type TotaisRefeicao = Record<CampoNutriente, TotalNutriente>;

/** Totais de uma refeição a partir dos itens (ou dos valores gravados). */
function totaisDaRefeicao(refeicao: RefeicaoPlanoPdf): TotaisRefeicao {
  const fontes: NutrientesPdf[] =
    refeicao.itens.length > 0
      ? refeicao.itens.map((item) => item.nutrientes)
      : refeicao.nutrientesSemItens
        ? [refeicao.nutrientesSemItens]
        : [];
  const campos = Object.keys(NUTRIENTE_LABELS) as CampoNutriente[];
  return Object.fromEntries(
    campos.map((campo) => [
      campo,
      // Refeição sem itens e sem valores gravados: sem dado, não zero.
      fontes.length === 0
        ? { valor: null, parcial: false }
        : totalNutriente(fontes.map((fonte) => fonte[campo])),
    ]),
  ) as TotaisRefeicao;
}

/** Totais do dia a partir dos totais das refeições. */
function totaisDoDia(refeicoes: RefeicaoPlanoPdf[]): TotaisRefeicao {
  const porRefeicao = refeicoes.map(totaisDaRefeicao);
  const campos = Object.keys(NUTRIENTE_LABELS) as CampoNutriente[];
  return Object.fromEntries(
    campos.map((campo) => {
      const total = totalNutriente(
        porRefeicao.map((totais) => totais[campo].valor),
      );
      return [
        campo,
        {
          valor: total.valor,
          parcial:
            total.parcial ||
            porRefeicao.some((totais) => totais[campo].parcial),
        },
      ];
    }),
  ) as TotaisRefeicao;
}

/** Total formatado com "*" quando parcial; "—" sem nenhum dado. */
function fmtTotal(
  total: TotalNutriente,
  unidade: string,
  casas = 0,
): string {
  if (total.valor === null) return "—";
  return `${fmt(total.valor, casas)} ${unidade}${total.parcial ? "*" : ""}`;
}

/** "2 × colher de sopa (30 g)" ou só "200 g" sem medida caseira. */
function fmtQuantidade(item: {
  gramas: number;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
}): string {
  if (item.medidaDescricao && item.quantidadeMedida !== null) {
    const quantidade = fmt(
      item.quantidadeMedida,
      Number.isInteger(item.quantidadeMedida) ? 0 : 1,
    );
    return `${quantidade} × ${item.medidaDescricao} (${fmtGramas(item.gramas)})`;
  }
  return fmtGramas(item.gramas);
}

function detalheDoItem(item: ItemPlanoPdf): string | null {
  const partes: string[] = [];
  if (item.composicao && item.composicao.length > 0) {
    partes.push(
      `Composição: ${item.composicao
        .map((sub) => `${sub.nome} (${fmtQuantidade(sub)})`)
        .join("; ")}`,
    );
  }
  if (item.descricaoEspecial) partes.push(item.descricaoEspecial);
  for (const substituto of item.substitutos) {
    const n = substituto.nutrientes;
    partes.push(
      `Substituto: ${substituto.nome} — ${fmtQuantidade(substituto)} · ` +
        `${fmtNutriente(n.energiaKcal, "kcal")} · ` +
        `C ${fmtNutriente(n.carboidratoG, "g", 1)} · ` +
        `P ${fmtNutriente(n.proteinaG, "g", 1)} · ` +
        `L ${fmtNutriente(n.lipidiosG, "g", 1)}`,
    );
  }
  return partes.length > 0 ? partes.join(" | ") : null;
}

function linhasDaRefeicao(refeicao: RefeicaoPlanoPdf): LinhaTabela[] {
  if (refeicao.itens.length === 0) {
    if (!refeicao.nutrientesSemItens) return [];
    const n = refeicao.nutrientesSemItens;
    return [
      {
        celulas: [
          refeicao.nome,
          refeicao.porcaoGramas !== null
            ? fmtGramas(refeicao.porcaoGramas)
            : "—",
          fmtNutriente(n.energiaKcal, "kcal"),
          fmtNutriente(n.carboidratoG, "g", 1),
          fmtNutriente(n.proteinaG, "g", 1),
          fmtNutriente(n.lipidiosG, "g", 1),
        ],
        detalhe: "Receita preparada — valores gravados na receita.",
      },
    ];
  }

  const linhas: LinhaTabela[] = refeicao.itens.map((item) => ({
    celulas: [
      item.nome,
      fmtQuantidade(item),
      fmtNutriente(item.nutrientes.energiaKcal, "kcal"),
      fmtNutriente(item.nutrientes.carboidratoG, "g", 1),
      fmtNutriente(item.nutrientes.proteinaG, "g", 1),
      fmtNutriente(item.nutrientes.lipidiosG, "g", 1),
    ],
    detalhe: detalheDoItem(item),
  }));

  const totais = totaisDaRefeicao(refeicao);
  const gramasTotal = refeicao.itens.reduce(
    (soma, item) => soma + item.gramas,
    0,
  );
  linhas.push({
    celulas: [
      "Total da refeição",
      fmtGramas(gramasTotal),
      fmtTotal(totais.energiaKcal, "kcal"),
      fmtTotal(totais.carboidratoG, "g", 1),
      fmtTotal(totais.proteinaG, "g", 1),
      fmtTotal(totais.lipidiosG, "g", 1),
    ],
    destaque: true,
  });
  return linhas;
}

/** Nutrientes ausentes nos itens (para a nota de dados ausentes). */
function dadosAusentes(refeicoes: RefeicaoPlanoPdf[]): string[] {
  const ausentes: string[] = [];
  const campos = Object.keys(NUTRIENTE_LABELS) as CampoNutriente[];
  for (const refeicao of refeicoes) {
    for (const item of refeicao.itens) {
      for (const campo of campos) {
        if (item.nutrientes[campo] === null) {
          ausentes.push(`${item.nome} — ${NUTRIENTE_LABELS[campo]}`);
        }
      }
    }
  }
  return ausentes;
}

/**
 * Converte o registro salvo do plano (API) nos dados do documento,
 * ordenando refeições e itens pela ordem gravada.
 */
export function dadosPlanoAlimentarPdf(
  plano: PlanoPacienteRecord,
  pacienteNome: string,
): DadosPlanoAlimentarPdf {
  return {
    nome: plano.nome,
    pacienteNome,
    criadoEm: plano.criadoEm
      ? new Date(plano.criadoEm).toLocaleDateString("pt-BR")
      : null,
    metaKcal: plano.metaKcal,
    objetivo: plano.objetivo,
    descricao: plano.descricao,
    refeicoes: [...plano.refeicoes]
      .sort((a, b) => a.ordem - b.ordem)
      .map((refeicao) => ({
        nome: refeicao.nome,
        horario: refeicao.horario,
        categoria: CATEGORIA_LABELS[refeicao.categoria] ?? refeicao.categoria,
        descricao: refeicao.descricao,
        porcaoGramas: refeicao.porcaoGramas,
        nutrientesSemItens:
          refeicao.itens.length === 0
            ? {
                energiaKcal: refeicao.energiaKcal,
                proteinaG: refeicao.proteinaG,
                lipidiosG: refeicao.lipidiosG,
                carboidratoG: refeicao.carboidratoG,
                fibraG: refeicao.fibraG,
                sodioMg: refeicao.sodioMg,
              }
            : null,
        itens: [...refeicao.itens]
          .sort((a, b) => a.ordem - b.ordem)
          .map((item) => ({
            nome: item.alimentoNome,
            alimentoId: item.alimentoId,
            gramas: item.gramas,
            medidaDescricao: item.medidaDescricao,
            quantidadeMedida: item.quantidadeMedida,
            nutrientes: {
              energiaKcal: item.energiaKcal,
              proteinaG: item.proteinaG,
              lipidiosG: item.lipidiosG,
              carboidratoG: item.carboidratoG,
              fibraG: item.fibraG,
              sodioMg: item.sodioMg,
            },
            substitutos: (item.substitutos ?? []).map((substituto) => ({
              nome: substituto.alimentoNome,
              alimentoId: substituto.alimentoId ?? null,
              gramas: substituto.gramas,
              medidaDescricao: substituto.medidaDescricao ?? null,
              quantidadeMedida: substituto.quantidadeMedida ?? null,
              nutrientes: {
                energiaKcal: substituto.energiaKcal ?? null,
                proteinaG: substituto.proteinaG ?? null,
                lipidiosG: substituto.lipidiosG ?? null,
                carboidratoG: substituto.carboidratoG ?? null,
                fibraG: substituto.fibraG ?? null,
                sodioMg: substituto.sodioMg ?? null,
              },
            })),
            composicao: item.refeicaoEspecial
              ? item.refeicaoEspecial.itens.map((sub) => ({
                  nome: sub.alimentoNome,
                  alimentoId: sub.alimentoId ?? null,
                  gramas: sub.gramas,
                  medidaDescricao: sub.medidaDescricao ?? null,
                  quantidadeMedida: sub.quantidadeMedida ?? null,
                }))
              : null,
            descricaoEspecial: item.refeicaoEspecial?.descricao ?? null,
          })),
      })),
  };
}

/** "plano-alimentar-maria-silva-2026-12-14.pdf" (data de geração). */
export function nomeArquivoPlanoAlimentarPdf(
  pacienteNome: string,
  geradoEm: Date = new Date(),
  tipo: TipoPdfPlanoAlimentar = "nutricionista",
): string {
  const nome = pacienteNome
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
  const data = [
    geradoEm.getFullYear(),
    String(geradoEm.getMonth() + 1).padStart(2, "0"),
    String(geradoEm.getDate()).padStart(2, "0"),
  ].join("-");
  const sufixo = tipo === "paciente" ? "-paciente" : "";
  return nome
    ? `plano-alimentar-${nome}${sufixo}-${data}.pdf`
    : `plano-alimentar${sufixo}-${data}.pdf`;
}

/**
 * Documento do plano alimentar: paciente e data em destaque no cartão
 * inicial, refeições como seções com tabela de alimentos/quantidades/
 * macros e total da refeição em destaque, total do dia em destaque,
 * observações quando o plano tem descrição e nota de dados ausentes.
 */
export function DocumentoPlanoAlimentar({
  dados,
  perfil,
}: {
  dados: DadosPlanoAlimentarPdf;
  perfil: PerfilConsultorio;
}) {
  const hoje = new Date().toLocaleDateString("pt-BR");
  const totaisDia = totaisDoDia(dados.refeicoes);
  const ausentes = dadosAusentes(dados.refeicoes);

  const cartao: ItemCartaoDados[] = [
    {
      rotulo: "Paciente",
      valor: dados.pacienteNome.trim() || "—",
      destaque: true,
    },
    { rotulo: "Plano", valor: dados.nome.trim() || "Plano alimentar" },
  ];
  if (dados.objetivo) {
    cartao.push({ rotulo: "Objetivo", valor: dados.objetivo });
  }
  if (dados.criadoEm) {
    cartao.push({ rotulo: "Data do plano", valor: dados.criadoEm });
  }
  if (dados.metaKcal !== null) {
    cartao.push({
      rotulo: "Meta energética",
      valor: `${fmt(dados.metaKcal)} kcal/dia`,
      numerico: true,
    });
  }

  const cartaoTotalDia: ItemCartaoDados[] = [
    {
      rotulo: "Energia",
      valor: fmtTotal(totaisDia.energiaKcal, "kcal"),
      numerico: true,
      destaque: true,
    },
    {
      rotulo: "Carboidratos",
      valor: fmtTotal(totaisDia.carboidratoG, "g", 1),
      numerico: true,
    },
    {
      rotulo: "Proteínas",
      valor: fmtTotal(totaisDia.proteinaG, "g", 1),
      numerico: true,
    },
    {
      rotulo: "Lipídios",
      valor: fmtTotal(totaisDia.lipidiosG, "g", 1),
      numerico: true,
    },
    {
      rotulo: "Fibra",
      valor: fmtTotal(totaisDia.fibraG, "g", 1),
      numerico: true,
    },
    {
      rotulo: "Sódio",
      valor: fmtTotal(totaisDia.sodioMg, "mg"),
      numerico: true,
    },
  ];
  if (dados.metaKcal !== null && totaisDia.energiaKcal.valor !== null) {
    const diferenca = totaisDia.energiaKcal.valor - dados.metaKcal;
    cartaoTotalDia.push({
      rotulo: "Diferença para a meta",
      valor: `${diferenca > 0 ? "+" : ""}${fmt(diferenca)} kcal${
        totaisDia.energiaKcal.parcial ? "*" : ""
      }`,
      numerico: true,
    });
  }

  return (
    <PdfLayout
      titulo="Plano alimentar"
      tituloCurto="Plano alimentar"
      perfil={perfil}
      geradoEm={hoje}
      rotuloDocumento="Plano alimentar"
    >
      <CartaoDados itens={cartao} />

      {dados.refeicoes.length === 0 ? (
        <Secao titulo="Refeições">
          <TextoVazio>Nenhuma refeição neste plano ainda.</TextoVazio>
        </Secao>
      ) : (
        dados.refeicoes.map((refeicao, indice) => {
          const linhas = linhasDaRefeicao(refeicao);
          const totais = totaisDaRefeicao(refeicao);
          // Só os nutrientes exibidos na tabela geram a nota aqui;
          // fibra/sódio parciais aparecem na nota do total do dia.
          const parcial = [
            totais.energiaKcal,
            totais.carboidratoG,
            totais.proteinaG,
            totais.lipidiosG,
          ].some((total) => total.parcial);
          const meta = [
            refeicao.categoria &&
            refeicao.categoria !== refeicao.nome &&
            !refeicao.nome.startsWith(refeicao.categoria)
              ? refeicao.categoria
              : null,
            refeicao.descricao,
          ]
            .filter(Boolean)
            .join(" — ");
          return (
            <Secao
              key={`${refeicao.nome}-${indice}`}
              titulo={
                refeicao.horario
                  ? `${refeicao.nome} · ${refeicao.horario}`
                  : refeicao.nome
              }
            >
              {meta ? <Text style={estilosPdf.meta}>{meta}</Text> : null}
              {linhas.length === 0 ? (
                <TextoVazio>Nenhum alimento nesta refeição.</TextoVazio>
              ) : (
                <>
                  <Tabela
                    colunas={[
                      { titulo: "Alimento", flex: 2.6 },
                      { titulo: "Quantidade", flex: 1.5, alinhamento: "direita" },
                      { titulo: "Energia", flex: 1.1, alinhamento: "direita" },
                      { titulo: "Carboidratos", flex: 1.2, alinhamento: "direita" },
                      { titulo: "Proteínas", flex: 1.1, alinhamento: "direita" },
                      { titulo: "Lipídios", flex: 1, alinhamento: "direita" },
                    ]}
                    linhas={linhas}
                  />
                  {parcial ? (
                    <Text style={estilosPdf.nota}>
                      * Total parcial — há dados nutricionais ausentes
                      nesta refeição (ver nota no total do dia).
                    </Text>
                  ) : null}
                </>
              )}
            </Secao>
          );
        })
      )}

      {dados.refeicoes.length > 0 ? (
        <Secao titulo="Total do dia">
          <CartaoDados itens={cartaoTotalDia} />
          {ausentes.length > 0 ? (
            <Text style={estilosPdf.nota}>
              {`Dados nutricionais ausentes (não somados como zero): ${ausentes.join("; ")}. Totais com * são parciais; — indica dado ausente.`}
            </Text>
          ) : null}
        </Secao>
      ) : null}

      {dados.descricao ? (
        <Secao titulo="Observações">
          <Text style={estilosPdf.paragrafo}>{dados.descricao}</Text>
        </Secao>
      ) : null}
    </PdfLayout>
  );
}

/**
 * Gera o PDF do plano alimentar no cliente (web estático, sem servidor
 * para gerar documentos) e devolve o Blob; quem chama baixa o arquivo.
 * Este módulo só é carregado por import dinâmico (ver
 * `lib/baixar-plano-alimentar-pdf.ts`), então o renderer não pesa no
 * bundle inicial da ficha.
 */
export async function gerarPlanoAlimentarPdf(
  dados: DadosPlanoAlimentarPdf,
  perfil: PerfilConsultorio,
  tipo: TipoPdfPlanoAlimentar = "nutricionista",
): Promise<Blob> {
  const { pdf } = await import("@react-pdf/renderer");
  return pdf(
    tipo === "paciente" ? (
      <DocumentoPlanoAlimentarPaciente dados={dados} perfil={perfil} />
    ) : (
      <DocumentoPlanoAlimentar dados={dados} perfil={perfil} />
    ),
  ).toBlob();
}

/** Qual dos dois documentos do plano gerar (decisão do usuário, 2026-12-15). */
export type TipoPdfPlanoAlimentar = "nutricionista" | "paciente";

/** Detalhe do item no PDF do paciente: composição e substitutos, sem macros. */
function detalheDoItemPaciente(item: ItemPlanoPdf): string | null {
  const partes: string[] = [];
  if (item.composicao && item.composicao.length > 0) {
    partes.push(
      `Composição: ${item.composicao
        .map((sub) => `${sub.nome} (${fmtQuantidade(sub)})`)
        .join("; ")}`,
    );
  }
  if (item.descricaoEspecial) partes.push(item.descricaoEspecial);
  for (const substituto of item.substitutos) {
    partes.push(
      `Substituto: ${substituto.nome} — ${fmtQuantidade(substituto)}`,
    );
  }
  return partes.length > 0 ? partes.join(" | ") : null;
}

/**
 * PDF do paciente (decisão do usuário, 2026-12-15): o papel que ele
 * leva para casa e o anexo do envio por e-mail. Simplificado de
 * propósito — alimento, quantidade em medida caseira + gramas juntos,
 * refeições com horário e observações; SEM macros, kcal, meta ou
 * qualquer dado técnico (isso fica no PDF do nutricionista, o
 * documento completo). Mesma identidade SalgaApp: cabeçalho do
 * consultório (profissional), paciente/plano no cartão e rodapé
 * discreto "gerado pelo SalgaApp" do layout.
 */
export function DocumentoPlanoAlimentarPaciente({
  dados,
  perfil,
}: {
  dados: DadosPlanoAlimentarPdf;
  perfil: PerfilConsultorio;
}) {
  const hoje = new Date().toLocaleDateString("pt-BR");
  const cartao: ItemCartaoDados[] = [
    {
      rotulo: "Paciente",
      valor: dados.pacienteNome.trim() || "—",
      destaque: true,
    },
    { rotulo: "Plano", valor: dados.nome.trim() || "Plano alimentar" },
  ];
  if (dados.objetivo) {
    cartao.push({ rotulo: "Objetivo", valor: dados.objetivo });
  }
  if (dados.criadoEm) {
    cartao.push({ rotulo: "Data do plano", valor: dados.criadoEm });
  }

  return (
    <PdfLayout
      titulo="Plano alimentar"
      tituloCurto="Plano alimentar"
      perfil={perfil}
      geradoEm={hoje}
      rotuloDocumento="Plano alimentar"
    >
      <CartaoDados itens={cartao} />

      {dados.refeicoes.length === 0 ? (
        <Secao titulo="Refeições">
          <TextoVazio>Nenhuma refeição neste plano ainda.</TextoVazio>
        </Secao>
      ) : (
        dados.refeicoes.map((refeicao, indice) => {
          const meta = [
            refeicao.categoria &&
            refeicao.categoria !== refeicao.nome &&
            !refeicao.nome.startsWith(refeicao.categoria)
              ? refeicao.categoria
              : null,
            refeicao.descricao,
          ]
            .filter(Boolean)
            .join(" — ");
          const linhas: LinhaTabela[] =
            refeicao.itens.length > 0
              ? refeicao.itens.map((item) => ({
                  celulas: [item.nome, fmtQuantidade(item)],
                  detalhe: detalheDoItemPaciente(item),
                }))
              : refeicao.porcaoGramas !== null
                ? [
                    {
                      celulas: [
                        refeicao.nome,
                        fmtGramas(refeicao.porcaoGramas),
                      ],
                      detalhe: null,
                    },
                  ]
                : [];
          return (
            <Secao
              key={`${refeicao.nome}-${indice}`}
              titulo={
                refeicao.horario
                  ? `${refeicao.nome} · ${refeicao.horario}`
                  : refeicao.nome
              }
            >
              {meta ? <Text style={estilosPdf.meta}>{meta}</Text> : null}
              {linhas.length === 0 ? (
                <TextoVazio>Nenhum alimento nesta refeição.</TextoVazio>
              ) : (
                <Tabela
                  colunas={[
                    { titulo: "Alimento", flex: 2.6 },
                    { titulo: "Quantidade", flex: 1.5, alinhamento: "direita" },
                  ]}
                  linhas={linhas}
                />
              )}
            </Secao>
          );
        })
      )}

      {dados.descricao ? (
        <Secao titulo="Observações">
          <Text style={estilosPdf.paragrafo}>{dados.descricao}</Text>
        </Secao>
      ) : null}
    </PdfLayout>
  );
}
