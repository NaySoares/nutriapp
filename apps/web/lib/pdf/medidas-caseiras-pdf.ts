import { escolherMedidaPadraoMaisProxima } from "@salgaapp/shared";
import type {
  DadosPlanoAlimentarPdf,
  ItemPlanoPdf,
  NutrientesPdf,
} from "./plano-alimentar";

/**
 * Opção "incluir medidas caseiras" ao gerar o PDF do plano (decisão
 * do usuário, 2026-12-15), valendo para os dois documentos
 * (nutricionista e paciente):
 *
 * - Incluindo: item que já tem medida na tela usa essa medida, como
 *   está; item sem medida usa a medida PADRÃO do sistema cadastrada
 *   mais próxima da quantidade (critério em
 *   `escolherMedidaPadraoMaisProxima`: menor excesso no ajuste para
 *   cima, empate para a medida de mais gramas); sem medida padrão
 *   cadastrada, o item sai só em gramas.
 * - Não incluindo: todos os itens saem só em gramas, mesmo os que têm
 *   medida na tela.
 *
 * Ao preencher a padrão, os gramas do item sobem para o múltiplo da
 * medida (sempre para cima, mesma regra da tela) e os nutrientes
 * acompanham na mesma proporção — é a "leve alteração de valores" que
 * a pergunta de geração avisa conferir. Substitutos e composição de
 * alimento especial não têm medida e continuam só em gramas.
 *
 * As medidas padrão chegam pelo caminho de dados existente
 * (`GET /foods/:id/medidas`, filtrado `padrao`) — quem busca é
 * `lib/baixar-plano-alimentar-pdf.ts`; aqui fica só a transformação.
 */

export type MedidaPadraoPdf = {
  descricao: string;
  gramas: number;
};

function escalarNutrientes(
  nutrientes: NutrientesPdf,
  fator: number,
): NutrientesPdf {
  const escalar = (valor: number | null) =>
    valor === null ? null : valor * fator;
  return {
    energiaKcal: escalar(nutrientes.energiaKcal),
    proteinaG: escalar(nutrientes.proteinaG),
    lipidiosG: escalar(nutrientes.lipidiosG),
    carboidratoG: escalar(nutrientes.carboidratoG),
    fibraG: escalar(nutrientes.fibraG),
    sodioMg: escalar(nutrientes.sodioMg),
  };
}

function itemComOpcao(
  item: ItemPlanoPdf,
  incluir: boolean,
  medidasPadraoPorAlimento: ReadonlyMap<string, readonly MedidaPadraoPdf[]>,
): ItemPlanoPdf {
  if (!incluir) {
    return { ...item, medidaDescricao: null, quantidadeMedida: null };
  }
  // Medida já na tela: usa como está, sem tocar gramas/nutrientes.
  if (item.medidaDescricao && item.quantidadeMedida !== null) return item;
  const padroes = item.alimentoId
    ? (medidasPadraoPorAlimento.get(item.alimentoId) ?? [])
    : [];
  const escolha = escolherMedidaPadraoMaisProxima(item.gramas, padroes);
  if (!escolha) return item;
  return {
    ...item,
    medidaDescricao: escolha.medida.descricao,
    quantidadeMedida: escolha.ajuste.quantidadeMedida,
    gramas: escolha.ajuste.gramas,
    nutrientes:
      item.gramas > 0
        ? escalarNutrientes(item.nutrientes, escolha.ajuste.gramas / item.gramas)
        : item.nutrientes,
  };
}

/** Aplica a opção de medidas caseiras aos dados do documento. */
export function aplicarOpcaoMedidasCaseirasPdf(
  dados: DadosPlanoAlimentarPdf,
  incluir: boolean,
  medidasPadraoPorAlimento: ReadonlyMap<
    string,
    readonly MedidaPadraoPdf[]
  > = new Map(),
): DadosPlanoAlimentarPdf {
  return {
    ...dados,
    refeicoes: dados.refeicoes.map((refeicao) => ({
      ...refeicao,
      itens: refeicao.itens.map((item) =>
        itemComOpcao(item, incluir, medidasPadraoPorAlimento),
      ),
    })),
  };
}

/**
 * Alimentos dos itens sem medida na tela — são os que precisam da
 * busca de medidas padrão quando a opção é incluir.
 */
export function alimentosSemMedidaNoPdf(
  dados: DadosPlanoAlimentarPdf,
): string[] {
  const ids = new Set<string>();
  for (const refeicao of dados.refeicoes) {
    for (const item of refeicao.itens) {
      if (
        item.alimentoId &&
        !(item.medidaDescricao && item.quantidadeMedida !== null)
      ) {
        ids.add(item.alimentoId);
      }
    }
  }
  return [...ids];
}
