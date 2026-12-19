/**
 * Catálogo de metas do aplicativo do paciente (pacote 6 — Metas; ver
 * docs/decisoes.md).
 *
 * O catálogo é fixo no código nesta versão: a nutricionista não cria
 * metas livres, ela monta um conjunto individual pequeno (até
 * `LIMITE_METAS_ATIVAS`) escolhendo do catálogo e ajustando o alvo de
 * cada uma para o paciente. Três categorias:
 *
 * - `plano`: metas calculadas a partir do plano alimentar (faixa de
 *   calorias e proteína mínima). O alvo sugerido vem do plano atual
 *   do paciente (metaKcal e distribuição de macros) e a nutricionista
 *   pode ajustar antes de salvar.
 * - `habito`: hábitos do dia a dia (registrar refeições, água,
 *   frutas, vegetais, sem refrigerante, dormir, caminhada).
 * - `acompanhamento`: pesar uma vez por semana, anotar sintomas e
 *   não faltar à consulta (esta última é automática, lida da agenda).
 *
 * Progresso sem tom punitivo e sem ranking: o paciente anota o dia
 * (valor, feito ou nota) e vê quanto já caminhou. Não anotar não é
 * "falhar" — é só ainda não ter anotado. Calorias e proteína são
 * AUTOMÁTICAS do diário (fechamento de 2026-12-19): o progresso é a
 * soma do que ele registrou no dia, sem anotação manual duplicada —
 * anotação livre sem valores nutricionais não entra na soma e a
 * tela declara isso. As demais metas continuam anotadas por ele.
 */

export const CATEGORIAS_META = ["plano", "habito", "acompanhamento"] as const;
export type CategoriaMeta = (typeof CATEGORIAS_META)[number];

export const CATEGORIA_META_LABELS: Record<CategoriaMeta, string> = {
  plano: "Do plano alimentar",
  habito: "Hábitos do dia a dia",
  acompanhamento: "Acompanhamento",
};

/**
 * Como o progresso é medido:
 * - `faixa`: valor dentro de [alvoMin, alvoMax] alcança (calorias).
 * - `minimo`: valor a partir do alvo alcança (proteína, dormir).
 * - `quantidade`: somar até o alvo (água, frutas, caminhada...).
 * - `sim_nao`: o paciente marca que conseguiu hoje (sem refrigerante).
 * - `registro`: anotar já é cumprir (pesar na semana, sintomas).
 * - `automatica`: lida de outra área, sem anotação (consulta).
 */
export const TIPOS_META = [
  "faixa",
  "minimo",
  "quantidade",
  "sim_nao",
  "registro",
  "automatica",
] as const;
export type TipoMeta = (typeof TIPOS_META)[number];

export const FREQUENCIAS_META = ["diaria", "semanal", "consulta"] as const;
export type FrequenciaMeta = (typeof FREQUENCIAS_META)[number];

/**
 * De onde vem o progresso:
 * - `diario`: soma automática do diário do dia (calorias, proteína).
 * - `anotacao`: o paciente anota o período no aplicativo.
 * - `agenda`: lida da agenda, sem anotação (não faltar à consulta).
 */
export const FONTES_META = ["diario", "anotacao", "agenda"] as const;
export type FonteMeta = (typeof FONTES_META)[number];

/** Conjunto individual pequeno: no máximo 6 metas ativas por paciente. */
export const LIMITE_METAS_ATIVAS = 6;

export type MetaCatalogo = {
  codigo: string;
  categoria: CategoriaMeta;
  titulo: string;
  /** Texto que o paciente lê no aplicativo (acolhedor, sem cobrança). */
  descricao: string;
  /** Orientação curta para a nutricionista montar o conjunto na ficha. */
  orientacao: string;
  tipo: TipoMeta;
  frequencia: FrequenciaMeta;
  fonte: FonteMeta;
  unidade: string | null;
  /** Alvo inicial ao escolher (a nutricionista ajusta). Null sem alvo. */
  alvoPadrao: number | null;
  faixaPadrao: { min: number; max: number } | null;
  /** Limites de sanidade do alvo e do valor anotado. */
  valorMin: number;
  valorMax: number;
  /** O registro pede um número (peso, kcal) ou só feito/nota. */
  pedeValor: boolean;
  /** O registro aceita uma nota livre (sintomas). */
  permiteNota: boolean;
  /** Rótulo do botão de marcar no aplicativo (sim/não e registro). */
  rotuloMarcar: string | null;
};

export const CATALOGO_METAS: MetaCatalogo[] = [
  {
    codigo: "calorias_faixa",
    categoria: "plano",
    titulo: "Calorias do dia na faixa combinada",
    descricao:
      "Ficar dentro da faixa de calorias combinada com sua nutricionista, sem precisar acertar um número exato. O valor vem do seu diário, somado automaticamente.",
    orientacao:
      "Faixa sugerida a partir da meta de calorias do plano atual (±10%). Ajuste os dois extremos se quiser. O progresso é a soma automática do diário do dia — o paciente não anota calorias à mão.",
    tipo: "faixa",
    frequencia: "diaria",
    fonte: "diario",
    unidade: "kcal",
    alvoPadrao: null,
    faixaPadrao: { min: 1800, max: 2200 },
    valorMin: 0,
    valorMax: 10000,
    pedeValor: false,
    permiteNota: false,
    rotuloMarcar: null,
  },
  {
    codigo: "proteina_minima",
    categoria: "plano",
    titulo: "Proteína mínima do dia",
    descricao:
      "Chegar pelo menos à quantidade de proteína combinada para o seu plano. O valor vem do seu diário, somado automaticamente.",
    orientacao:
      "Mínimo sugerido a partir da distribuição de macros do plano atual. Ajuste se quiser. O progresso é a soma automática do diário do dia — o paciente não anota proteína à mão.",
    tipo: "minimo",
    frequencia: "diaria",
    fonte: "diario",
    unidade: "g",
    alvoPadrao: 80,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 1000,
    pedeValor: false,
    permiteNota: false,
    rotuloMarcar: null,
  },
  {
    codigo: "registrar_refeicoes",
    categoria: "habito",
    titulo: "Registrar as refeições do dia",
    descricao:
      "Anotar suas refeições ajuda sua nutricionista a acompanhar você entre uma consulta e outra.",
    orientacao: "Quantas refeições registrar por dia.",
    tipo: "quantidade",
    frequencia: "diaria",
    fonte: "anotacao",
    unidade: "refeições",
    alvoPadrao: 3,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 12,
    pedeValor: true,
    permiteNota: false,
    rotuloMarcar: null,
  },
  {
    codigo: "agua",
    categoria: "habito",
    titulo: "Beber água ao longo do dia",
    descricao: "Espalhar a água pelo dia, no seu ritmo.",
    orientacao: "Quantidade de água por dia, em mililitros.",
    tipo: "quantidade",
    frequencia: "diaria",
    fonte: "anotacao",
    unidade: "ml",
    alvoPadrao: 2000,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 10000,
    pedeValor: true,
    permiteNota: false,
    rotuloMarcar: null,
  },
  {
    codigo: "frutas",
    categoria: "habito",
    titulo: "Comer frutas no dia",
    descricao: "Incluir frutas nas suas refeições e lanches.",
    orientacao: "Porções de fruta por dia.",
    tipo: "quantidade",
    frequencia: "diaria",
    fonte: "anotacao",
    unidade: "porções",
    alvoPadrao: 2,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 20,
    pedeValor: true,
    permiteNota: false,
    rotuloMarcar: null,
  },
  {
    codigo: "vegetais",
    categoria: "habito",
    titulo: "Comer vegetais no dia",
    descricao: "Colocar vegetais no prato ao longo do dia.",
    orientacao: "Porções de vegetais por dia.",
    tipo: "quantidade",
    frequencia: "diaria",
    fonte: "anotacao",
    unidade: "porções",
    alvoPadrao: 2,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 20,
    pedeValor: true,
    permiteNota: false,
    rotuloMarcar: null,
  },
  {
    codigo: "sem_refrigerante",
    categoria: "habito",
    titulo: "Um dia sem refrigerante",
    descricao: "Trocar o refrigerante por outra bebida hoje.",
    orientacao: "O paciente marca quando consegue passar o dia sem.",
    tipo: "sim_nao",
    frequencia: "diaria",
    fonte: "anotacao",
    unidade: null,
    alvoPadrao: null,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 1,
    pedeValor: false,
    permiteNota: false,
    rotuloMarcar: "Hoje consegui",
  },
  {
    codigo: "dormir",
    categoria: "habito",
    titulo: "Dormir bem à noite",
    descricao: "Descansar as horas combinadas faz parte do cuidado.",
    orientacao: "Horas mínimas de sono por noite.",
    tipo: "minimo",
    frequencia: "diaria",
    fonte: "anotacao",
    unidade: "horas",
    alvoPadrao: 7,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 24,
    pedeValor: true,
    permiteNota: false,
    rotuloMarcar: null,
  },
  {
    codigo: "caminhada",
    categoria: "habito",
    titulo: "Caminhar um pouco hoje",
    descricao: "Um tempo de caminhada, no seu ritmo e onde for bom para você.",
    orientacao: "Minutos de caminhada por dia.",
    tipo: "quantidade",
    frequencia: "diaria",
    fonte: "anotacao",
    unidade: "minutos",
    alvoPadrao: 30,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 1440,
    pedeValor: true,
    permiteNota: false,
    rotuloMarcar: null,
  },
  {
    codigo: "pesar_semanal",
    categoria: "acompanhamento",
    titulo: "Pesar uma vez na semana",
    descricao:
      "Uma pesagem por semana, sempre no mesmo horário, ajuda a ver a evolução com calma.",
    orientacao: "O paciente anota o peso uma vez por semana.",
    tipo: "registro",
    frequencia: "semanal",
    fonte: "anotacao",
    unidade: "kg",
    alvoPadrao: null,
    faixaPadrao: null,
    valorMin: 20,
    valorMax: 500,
    pedeValor: true,
    permiteNota: false,
    rotuloMarcar: null,
  },
  {
    codigo: "sintomas",
    categoria: "acompanhamento",
    titulo: "Anotar como você se sentiu",
    descricao:
      "Contar como foi o dia — energia, fome, desconfortos — ajuda sua nutricionista a cuidar de você.",
    orientacao: "O paciente anota sintomas e como se sentiu no dia.",
    tipo: "registro",
    frequencia: "diaria",
    fonte: "anotacao",
    unidade: null,
    alvoPadrao: null,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 0,
    pedeValor: false,
    permiteNota: true,
    rotuloMarcar: "Anotar como me senti",
  },
  {
    codigo: "nao_faltar_consulta",
    categoria: "acompanhamento",
    titulo: "Não faltar à consulta",
    descricao:
      "Manter sua consulta marcada — é nela que vocês ajustam o plano juntos.",
    orientacao:
      "Automática: acompanha a agenda, sem o paciente precisar anotar nada.",
    tipo: "automatica",
    frequencia: "consulta",
    fonte: "agenda",
    unidade: null,
    alvoPadrao: null,
    faixaPadrao: null,
    valorMin: 0,
    valorMax: 0,
    pedeValor: false,
    permiteNota: false,
    rotuloMarcar: null,
  },
];

export const CODIGOS_META = CATALOGO_METAS.map((meta) => meta.codigo);

export function metaDoCatalogo(codigo: string): MetaCatalogo | null {
  return CATALOGO_METAS.find((meta) => meta.codigo === codigo) ?? null;
}

/**
 * Sugestão de alvo das metas do plano a partir do plano atual:
 * faixa de calorias = metaKcal ±10% (arredondada para múltiplos de
 * 50 kcal) e proteína mínima = % de proteína da distribuição de
 * macros sobre a metaKcal (4 kcal/g), arredondada para gramas
 * inteiras. Sem metaKcal no plano, não há sugestão — a nutricionista
 * define o alvo manualmente.
 */
export function sugerirAlvosDoPlano(plano: {
  metaKcal: number | null;
  distribuicaoMacros: { proteinaPct: number } | null;
} | null): {
  caloriasFaixa: { min: number; max: number } | null;
  proteinaMinimaG: number | null;
} {
  if (!plano?.metaKcal || plano.metaKcal <= 0) {
    return { caloriasFaixa: null, proteinaMinimaG: null };
  }
  const arredondar50 = (valor: number) => Math.round(valor / 50) * 50;
  const proteinaPct = plano.distribuicaoMacros?.proteinaPct ?? 30;
  return {
    caloriasFaixa: {
      min: arredondar50(plano.metaKcal * 0.9),
      max: arredondar50(plano.metaKcal * 1.1),
    },
    proteinaMinimaG: Math.round(((plano.metaKcal * proteinaPct) / 100) / 4),
  };
}
