/**
 * Medidas caseiras (decisão do usuário, 2026-12-15): cada nutricionista
 * cadastra as suas medidas para qualquer alimento (inclusive TACO, sem
 * editar o alimento) e só ela as vê; as medidas padrão do sistema são
 * visíveis para todas e as duas convivem lado a lado, com as tags
 * "Padrão do sistema" / "Criada por você". O admin vê todos os cadastros
 * e "Tornar padrão" promove COPIANDO — a original continua pessoal e
 * editar/arquivar a original não altera a padrão.
 *
 * No banco, padrão é `criadoPor` nulo (mesmo padrão de governança de
 * alimentos/receitas: sem criador = base, só o admin gerencia). As
 * medidas de seed existentes nascem assim e viram padrão do sistema.
 *
 * O cadastro é estruturado: utensílio de lista fixa + qualificador
 * opcional curto e livre ("cheia", "rasa", "média"...) + gramas livres;
 * a descrição é montada ("colher de sopa cheia"). A opção "outra" aceita
 * texto livre, nasce só pessoal e o admin pode renomear na promoção.
 */
export const UTENSILIOS_MEDIDA_CASEIRA = [
  "colher de café",
  "colher de chá",
  "colher de sobremesa",
  "colher de sopa",
  "colher de servir",
  "concha",
  "escumadeira",
  "xícara",
  "copo",
  "prato",
  "unidade",
  "fatia",
  "filé",
  "pote",
  "pacote",
  "ramo",
  "folha",
  "punhado",
] as const;

export type UtensilioMedidaCaseira =
  (typeof UTENSILIOS_MEDIDA_CASEIRA)[number];

/** Opção de texto livre do cadastro; nasce só pessoal. */
export const UTENSILIO_OUTRA = "outra" as const;

export type UtensilioMedidaInput =
  | UtensilioMedidaCaseira
  | typeof UTENSILIO_OUTRA;

export const TAG_MEDIDA_PADRAO = "Padrão do sistema";
/** Tag da medida pessoal na tela da própria nutricionista. */
export const TAG_MEDIDA_PESSOAL = "Criada por você";
/**
 * Tag da medida pessoal na listagem do admin (curadoria): lá "você" seria
 * o admin, que não criou a medida — quem criou foi uma nutricionista.
 */
export const TAG_MEDIDA_PESSOAL_ADMIN = "Criada por nutricionista";

/**
 * Monta a descrição gravada da medida a partir do cadastro estruturado:
 * "colher de sopa" + "cheia" → "colher de sopa cheia"; "outra" usa o
 * texto livre como está. Retorna null quando falta o texto da "outra".
 */
export function montarDescricaoMedida(input: {
  utensilio: string;
  qualificador?: string | null;
  descricaoLivre?: string | null;
}): string | null {
  if (input.utensilio === UTENSILIO_OUTRA) {
    const livre = input.descricaoLivre?.trim().replace(/\s+/g, " ");
    return livre ? livre : null;
  }
  const qualificador = input.qualificador?.trim().replace(/\s+/g, " ");
  return qualificador
    ? `${input.utensilio} ${qualificador}`
    : input.utensilio;
}

/**
 * Converte quantidade de medidas em gramas (2 × colher de sopa de 15 g =
 * 30 g), com 2 casas — a precisão das colunas Decimal(8,2) do banco.
 * Os macros do item são sempre calculados pelas gramas resultantes.
 */
export function converterMedidaParaGramas(
  quantidadeMedida: number,
  gramasPorMedida: number,
): number {
  return Math.round(quantidadeMedida * gramasPorMedida * 100) / 100;
}

/**
 * Decompõe uma descrição gravada de volta no cadastro estruturado, para
 * pré-preencher a edição: casa o utensílio mais longo no início do texto
 * ("colher de sopa cheia" → utensílio + qualificador "cheia"); sem
 * casamento, é texto livre ("outra").
 */
export function decomporDescricaoMedida(descricao: string): {
  utensilio: UtensilioMedidaInput;
  qualificador: string;
  descricaoLivre: string;
} {
  const texto = descricao.trim().replace(/\s+/g, " ");
  const utensilios = [...UTENSILIOS_MEDIDA_CASEIRA].sort(
    (a, b) => b.length - a.length,
  );
  for (const utensilio of utensilios) {
    if (texto === utensilio) {
      return { utensilio, qualificador: "", descricaoLivre: "" };
    }
    if (texto.startsWith(`${utensilio} `)) {
      return {
        utensilio,
        qualificador: texto.slice(utensilio.length + 1),
        descricaoLivre: "",
      };
    }
  }
  return {
    utensilio: UTENSILIO_OUTRA,
    qualificador: "",
    descricaoLivre: texto,
  };
}
