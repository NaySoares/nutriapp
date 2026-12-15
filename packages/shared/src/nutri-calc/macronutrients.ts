import type { MealListData, MealRecord } from "../domain/meal/index.js";

type Macronutrients = Pick<
  MealRecord,
  | "energiaKcal"
  | "proteinaG"
  | "carboidratoG"
  | "lipidiosG"
  | "fibraG"
  | "sodioMg"
>;

export type NutrientesPorcao = Macronutrients;

const arredondar2 = (valor: number) => Math.round(valor * 100) / 100;

/**
 * Distribuição de macros padrão (50% carboidrato, 30% proteína, 20%
 * gordura), usada como alvo quando o plano não define a sua própria.
 * É só um padrão de exibição — nunca é gravado como dado do plano.
 */
export const DISTRIBUICAO_MACROS_PADRAO = {
  carboidratoPct: 50,
  proteinaPct: 30,
  gorduraPct: 20,
} as const;

/**
 * Metas de macros em gramas para um alvo energético, dada a distribuição
 * do plano (carboidrato e proteína: 4 kcal/g; gordura: 9 kcal/g).
 */
export function metasMacros(
  alvoKcal: number,
  distribuicao: { carboidratoPct: number; proteinaPct: number; gorduraPct: number },
): { proteinaG: number; carboidratoG: number; lipidiosG: number } {
  return {
    proteinaG: arredondar2((alvoKcal * distribuicao.proteinaPct) / 100 / 4),
    carboidratoG: arredondar2((alvoKcal * distribuicao.carboidratoPct) / 100 / 4),
    lipidiosG: arredondar2((alvoKcal * distribuicao.gorduraPct) / 100 / 9),
  };
}

export type CampoDistribuicaoMacros =
  | "carboidratoPct"
  | "proteinaPct"
  | "gorduraPct";

/**
 * Ajusta um campo da distribuição de macros. O valor informado é fixado
 * (0–100, inteiro) e a ordem dos campos é sempre carboidrato, proteína,
 * gordura. Os outros dois só se movem quando a soma estouraria 100%: aí a
 * diferença é distribuída entre eles, proporcionalmente ao valor atual de
 * cada um, até a soma voltar a 100. Abaixo de 100% nada se move —
 * 20/20/20 fica 20/20/20.
 */
export function ajustarDistribuicaoMacros(
  distribuicao: {
    carboidratoPct: number;
    proteinaPct: number;
    gorduraPct: number;
  },
  campo: CampoDistribuicaoMacros,
  valor: number,
): { carboidratoPct: number; proteinaPct: number; gorduraPct: number } {
  const fixo = Math.min(100, Math.max(0, Math.round(valor)));
  const outros: CampoDistribuicaoMacros[] = (
    ["carboidratoPct", "proteinaPct", "gorduraPct"] as CampoDistribuicaoMacros[]
  ).filter((item) => item !== campo);
  const somaOutrosAtual = distribuicao[outros[0]!] + distribuicao[outros[1]!];

  // Soma dentro do limite: só fixa o campo, os outros ficam como estão.
  if (fixo + somaOutrosAtual <= 100) {
    return { ...distribuicao, [campo]: fixo };
  }

  // Soma estouraria 100: os outros dois encolhem até sobrar `100 - fixo`.
  const alvoOutros = 100 - fixo;
  const atualOutros = outros.map((item) => distribuicao[item]);
  const somaOutros = atualOutros[0]! + atualOutros[1]!;
  // Inalcançável com entradas 0–100 (fixo ≤ 100 e soma > 100 exigem
  // somaOutros > 0), mas sem ele uma entrada inválida geraria NaN.
  if (somaOutros === 0) {
    return { ...distribuicao, [campo]: fixo, [outros[0]!]: alvoOutros, [outros[1]!]: 0 };
  }

  // Maior resto: os pisos somam `alvoOutros - resto`; o resto (0 ou 1
  // por campo, com inteiros) vai para os maiores restos fracionários.
  const brutos = atualOutros.map((atual) => (atual * alvoOutros) / somaOutros);
  const pisos = brutos.map((bruto) => Math.floor(bruto));
  let resto = alvoOutros - (pisos[0]! + pisos[1]!);
  const ordem = [0, 1].sort(
    (a, b) => brutos[b]! - Math.floor(brutos[b]!) - (brutos[a]! - Math.floor(brutos[a]!)),
  );
  for (const indice of ordem) {
    if (resto <= 0) break;
    pisos[indice]! += 1;
    resto -= 1;
  }

  return {
    ...distribuicao,
    [campo]: fixo,
    [outros[0]!]: pisos[0]!,
    [outros[1]!]: pisos[1]!,
  };
}

/**
 * Valores nutricionais de `gramas` de um alimento cujos valores são dados
 * por `porcaoReferencia` gramas. Nutriente ausente (null) continua null —
 * nunca vira zero, para o plano saber que o dado não existe.
 */
export function nutrientesParaGramas(
  valores: NutrientesPorcao,
  porcaoReferencia: number,
  gramas: number,
): NutrientesPorcao {
  const fator = gramas / porcaoReferencia;
  const converter = (valor: number | null) =>
    valor === null ? null : arredondar2(valor * fator);
  return {
    energiaKcal: converter(valores.energiaKcal),
    proteinaG: converter(valores.proteinaG),
    carboidratoG: converter(valores.carboidratoG),
    lipidiosG: converter(valores.lipidiosG),
    fibraG: converter(valores.fibraG),
    sodioMg: converter(valores.sodioMg),
  };
}

/** Soma os nutrientes de uma lista (null soma como 0, como em calculateMacronutrients). */
export function somarNutrientes(valores: NutrientesPorcao[]): {
  energiaKcal: number;
  proteinaG: number;
  carboidratoG: number;
  lipidiosG: number;
  fibraG: number;
  sodioMg: number;
} {
  const total = {
    energiaKcal: 0,
    proteinaG: 0,
    carboidratoG: 0,
    lipidiosG: 0,
    fibraG: 0,
    sodioMg: 0,
  };
  for (const item of valores) {
    total.energiaKcal = arredondar2(total.energiaKcal + (item.energiaKcal ?? 0));
    total.proteinaG = arredondar2(total.proteinaG + (item.proteinaG ?? 0));
    total.carboidratoG = arredondar2(total.carboidratoG + (item.carboidratoG ?? 0));
    total.lipidiosG = arredondar2(total.lipidiosG + (item.lipidiosG ?? 0));
    total.fibraG = arredondar2(total.fibraG + (item.fibraG ?? 0));
    total.sodioMg = arredondar2(total.sodioMg + (item.sodioMg ?? 0));
  }
  return total;
}

type MacronutrientInput = Pick<
  MealListData["itens"][number],
  "gramas" | "alimento"
>;

/** Nutriente sem valor (null) num item de plano, para o resumo de dados ausentes. */
export type DadoAusente = {
  alimento: string;
  nutriente: string;
};

const NUTRIENTE_LABELS = {
  energiaKcal: "Energia",
  proteinaG: "Proteína",
  lipidiosG: "Lipídios",
  carboidratoG: "Carboidrato",
  fibraG: "Fibra",
  sodioMg: "Sódio",
} as const;

/**
 * Lista os nutrientes ausentes (null) dos itens de um plano: um item por
 * nutriente sem valor. Nunca inventa zero — o resumo mostra o que falta.
 */
export function listarDadosAusentes(
  itens: ({ alimentoNome: string } & NutrientesPorcao)[],
): DadoAusente[] {
  const ausentes: DadoAusente[] = [];
  for (const item of itens) {
    (Object.keys(NUTRIENTE_LABELS) as (keyof typeof NUTRIENTE_LABELS)[]).forEach(
      (campo) => {
        if (item[campo] === null) {
          ausentes.push({
            alimento: item.alimentoNome,
            nutriente: NUTRIENTE_LABELS[campo],
          });
        }
      },
    );
  }
  return ausentes;
}

export function calculateMacronutrients(
  items: MacronutrientInput[]
): Macronutrients {
  const total = items.reduce(
    (total, item) => {
      const factor = item.gramas / item.alimento.porcaoReferencia;
      const food = item.alimento;

      total.energiaKcal += (food.energiaKcal ?? 0) * factor;
      total.proteinaG += (food.proteinaG ?? 0) * factor;
      total.carboidratoG += (food.carboidratoG ?? 0) * factor;
      total.lipidiosG += (food.lipidiosG ?? 0) * factor;
      total.fibraG += (food.fibraG ?? 0) * factor;
      total.sodioMg += (food.sodioMg ?? 0) * factor;

      return total;
    },
    {
      energiaKcal: 0,
      proteinaG: 0,
      carboidratoG: 0,
      lipidiosG: 0,
      fibraG: 0,
      sodioMg: 0,
    }
  );

  return {
    energiaKcal: Math.round(total.energiaKcal),
    proteinaG: Number(total.proteinaG.toFixed(2)),
    carboidratoG: Number(total.carboidratoG.toFixed(2)),
    lipidiosG: Number(total.lipidiosG.toFixed(2)),
    fibraG: Number(total.fibraG.toFixed(2)),
    sodioMg: Number(total.sodioMg.toFixed(2)),
  };
}
/** Macros comparados entre o alimento principal e o substituto. */
export type CampoComparacaoSubstituto =
  | "energiaKcal"
  | "proteinaG"
  | "carboidratoG"
  | "lipidiosG";

export type ComparacaoMacroSubstituto = {
  campo: CampoComparacaoSubstituto;
  /** Valor na porção prescrita do alimento principal (null = sem dado). */
  principal: number | null;
  /** Valor na porção prescrita do substituto (null = sem dado). */
  substituto: number | null;
  /**
   * Diferença percentual com sinal, relativa ao principal:
   * `(substituto − principal) / principal × 100`. Null quando não dá
   * para calcular: macro ausente em qualquer um dos lados, ou
   * principal zero com substituto maior que zero (diferença relativa
   * indefinida). Principal e substituto ambos zero = 0%.
   */
  diferencaPct: number | null;
};

export type ComparacaoSubstituto = {
  macros: ComparacaoMacroSubstituto[];
  /**
   * True só quando os quatro macros (kcal, proteína, carboidrato e
   * lipídios) têm diferença calculável e nenhuma passa de 20% em
   * módulo. Macro ausente ou principal zero com substituto positivo
   * bloqueia a tag "Alimento compatível": sem o dado não dá para
   * afirmar compatibilidade — a tela mostra "—" nesse macro.
   */
  compativel: boolean;
};

/** Tolerância da tag "Alimento compatível": ±20% por macro. */
export const TOLERANCIA_COMPATIBILIDADE_SUBSTITUTO_PCT = 20;

/**
 * Compara o substituto com o alimento principal NAS PORÇÕES
 * PRESCRITAS de cada um (os valores já vêm calculados para as gramas
 * de cada porção — não é comparação por 100 g). Critério orientado
 * pelo usuário (2026-12-15): diferença relativa por macro, compatível
 * se todos ficarem em até 20%.
 */
export function compararSubstituto(
  principal: NutrientesPorcao,
  substituto: NutrientesPorcao,
): ComparacaoSubstituto {
  const campos: CampoComparacaoSubstituto[] = [
    "energiaKcal",
    "proteinaG",
    "carboidratoG",
    "lipidiosG",
  ];
  const macros = campos.map((campo) => {
    const valorPrincipal = principal[campo];
    const valorSubstituto = substituto[campo];
    let diferencaPct: number | null = null;
    if (valorPrincipal !== null && valorSubstituto !== null) {
      if (valorPrincipal === 0) {
        diferencaPct = valorSubstituto === 0 ? 0 : null;
      } else {
        diferencaPct =
          ((valorSubstituto - valorPrincipal) / valorPrincipal) * 100;
      }
    }
    return {
      campo,
      principal: valorPrincipal,
      substituto: valorSubstituto,
      diferencaPct,
    };
  });
  return {
    macros,
    compativel: macros.every(
      (macro) =>
        macro.diferencaPct !== null &&
        Math.abs(macro.diferencaPct) <=
          TOLERANCIA_COMPATIBILIDADE_SUBSTITUTO_PCT + 1e-9,
    ),
  };
}
