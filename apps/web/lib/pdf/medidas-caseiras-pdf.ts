import { escolherMedidaPadraoMaisProxima } from "@salgaapp/shared";
import type {
  ComposicaoPdf,
  DadosPlanoAlimentarPdf,
  ItemPlanoPdf,
  NutrientesPdf,
  SubstitutoPdf,
} from "./plano-alimentar";

/**
 * Opção "incluir medidas caseiras" ao gerar o PDF do plano (decisão
 * do usuário, 2026-12-15), valendo para os dois documentos
 * (nutricionista e paciente) e para todos os alimentos do documento:
 * item principal, substitutos e composição de alimento especial.
 *
 * - Incluindo: quem já tem medida na tela usa essa medida, como está
 *   ("quantidade × medida (gramas)", também no substituto); quem não
 *   tem usa a medida PADRÃO do sistema cadastrada mais próxima da
 *   quantidade (critério em `escolherMedidaPadraoMaisProxima`: menor
 *   excesso no ajuste para cima, empate para a medida de mais
 *   gramas); sem medida padrão cadastrada, sai só em gramas.
 * - Não incluindo: todos saem só em gramas, mesmo os que têm medida
 *   na tela — inclusive substitutos e composição, que antes vazavam
 *   com a medida mesmo com a opção desligada.
 *
 * Ao preencher a padrão, os gramas sobem para o múltiplo da medida
 * (sempre para cima, mesma regra da tela) e os nutrientes acompanham
 * na mesma proporção — é a "leve alteração de valores" que a
 * pergunta de geração avisa conferir.
 *
 * As medidas padrão chegam pelo caminho de dados existente
 * (`GET /foods/:id/medidas`, filtrado `padrao`) — quem busca é
 * `lib/baixar-plano-alimentar-pdf.ts`; aqui fica só a transformação.
 */

export type MedidaPadraoPdf = {
  descricao: string;
  gramas: number;
};

/** Parte comum de item, substituto e composição para a opção. */
type ComMedidaPdf = {
  alimentoId?: string | null;
  gramas: number;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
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

/**
 * Aplica a opção a um alimento do documento. Devolve também o fator
 * de escala dos gramas (1 quando nada mudou) para quem tem nutrientes
 * acompanharem o ajuste para cima da medida padrão.
 */
function comOpcao<T extends ComMedidaPdf>(
  alimento: T,
  incluir: boolean,
  medidasPadraoPorAlimento: ReadonlyMap<string, readonly MedidaPadraoPdf[]>,
): { alimento: T; fator: number } {
  if (!incluir) {
    return {
      alimento: { ...alimento, medidaDescricao: null, quantidadeMedida: null },
      fator: 1,
    };
  }
  // Medida já na tela: usa como está, sem tocar gramas/nutrientes.
  if (alimento.medidaDescricao && alimento.quantidadeMedida !== null) {
    return { alimento, fator: 1 };
  }
  const padroes = alimento.alimentoId
    ? (medidasPadraoPorAlimento.get(alimento.alimentoId) ?? [])
    : [];
  const escolha = escolherMedidaPadraoMaisProxima(alimento.gramas, padroes);
  if (!escolha) return { alimento, fator: 1 };
  return {
    alimento: {
      ...alimento,
      medidaDescricao: escolha.medida.descricao,
      quantidadeMedida: escolha.ajuste.quantidadeMedida,
      gramas: escolha.ajuste.gramas,
    },
    fator: alimento.gramas > 0 ? escolha.ajuste.gramas / alimento.gramas : 1,
  };
}

function substitutoComOpcao(
  substituto: SubstitutoPdf,
  incluir: boolean,
  medidasPadraoPorAlimento: ReadonlyMap<string, readonly MedidaPadraoPdf[]>,
): SubstitutoPdf {
  const { alimento, fator } = comOpcao(
    substituto,
    incluir,
    medidasPadraoPorAlimento,
  );
  return fator === 1
    ? alimento
    : { ...alimento, nutrientes: escalarNutrientes(alimento.nutrientes, fator) };
}

function composicaoComOpcao(
  composicao: ComposicaoPdf,
  incluir: boolean,
  medidasPadraoPorAlimento: ReadonlyMap<string, readonly MedidaPadraoPdf[]>,
): ComposicaoPdf {
  return comOpcao(composicao, incluir, medidasPadraoPorAlimento).alimento;
}

function itemComOpcao(
  item: ItemPlanoPdf,
  incluir: boolean,
  medidasPadraoPorAlimento: ReadonlyMap<string, readonly MedidaPadraoPdf[]>,
): ItemPlanoPdf {
  const { alimento, fator } = comOpcao(
    item,
    incluir,
    medidasPadraoPorAlimento,
  );
  return {
    ...alimento,
    nutrientes:
      fator === 1
        ? alimento.nutrientes
        : escalarNutrientes(alimento.nutrientes, fator),
    substitutos: item.substitutos.map((substituto) =>
      substitutoComOpcao(substituto, incluir, medidasPadraoPorAlimento),
    ),
    composicao: item.composicao
      ? item.composicao.map((sub) =>
          composicaoComOpcao(sub, incluir, medidasPadraoPorAlimento),
        )
      : null,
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
 * Alimentos sem medida na tela — item, substitutos e composição —
 * são os que precisam da busca de medidas padrão quando a opção é
 * incluir.
 */
export function alimentosSemMedidaNoPdf(
  dados: DadosPlanoAlimentarPdf,
): string[] {
  const ids = new Set<string>();
  const coletar = (alimento: ComMedidaPdf) => {
    if (
      alimento.alimentoId &&
      !(alimento.medidaDescricao && alimento.quantidadeMedida !== null)
    ) {
      ids.add(alimento.alimentoId);
    }
  };
  for (const refeicao of dados.refeicoes) {
    for (const item of refeicao.itens) {
      coletar(item);
      for (const substituto of item.substitutos) coletar(substituto);
      for (const sub of item.composicao ?? []) coletar(sub);
    }
  }
  return [...ids];
}
