import { PREFIXO_NOME_LABELS, type PrefixoNome } from "./constants.js";

/**
 * Nome de exibição do nutricionista: prefixo escolhido ("Dr."/"Dra.")
 * antes do nome, sem duplicar quando a pessoa já escreveu o prefixo no
 * próprio nome ("Dr. Ana", "dra ana", "DR Ana" continuam como estão —
 * inclusive se o prefixo escrito for o outro, quem manda é o nome
 * gravado). Sem prefixo (null/undefined), devolve o nome como está.
 * Buscas e ordenações continuam pelo nome puro; isto é só exibição.
 */
export function nomeComPrefixo(
  nome: string,
  prefixo: PrefixoNome | null | undefined,
): string {
  const nomeLimpo = nome.trim();
  if (!prefixo || !nomeLimpo) return nomeLimpo;
  if (/^(dr|dra)(\.|\s|$)/i.test(nomeLimpo)) return nomeLimpo;
  return `${PREFIXO_NOME_LABELS[prefixo]} ${nomeLimpo}`;
}
