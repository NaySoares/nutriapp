import { normalizeSearchName } from "./csv.js";

/**
 * Aviso de duplicado na criação de alimentos: dois nomes são "parecidos"
 * quando um contém o outro ("arroz integral" × "arroz integral cozido") ou
 * quando compartilham pelo menos metade das palavras ("banana prata" ×
 * "banana"). A comparação usa o nome normalizado (sem acento, minúsculo).
 */
export function ehNomeSimilar(a: string, b: string): boolean {
  const normalizadoA = normalizeSearchName(a);
  const normalizadoB = normalizeSearchName(b);
  if (!normalizadoA || !normalizadoB) return false;
  if (normalizadoA === normalizadoB) return true;
  if (normalizadoA.includes(normalizadoB) || normalizadoB.includes(normalizadoA)) return true;

  const palavrasA = new Set(normalizadoA.split(/\s+/));
  const palavrasB = new Set(normalizadoB.split(/\s+/));
  let emComum = 0;
  for (const palavra of palavrasA) {
    if (palavrasB.has(palavra)) emComum++;
  }
  const uniao = palavrasA.size + palavrasB.size - emComum;
  return uniao > 0 && emComum / uniao >= 0.5;
}

/** Primeira palavra com 3+ letras do nome, para buscar candidatos no banco. */
export function palavraChave(nome: string): string | null {
  const palavras = normalizeSearchName(nome).split(/\s+/).filter(Boolean);
  return palavras.find((palavra) => palavra.length >= 3) ?? null;
}

/** Filtra uma lista de nomes mantendo só os parecidos com o nome dado. */
export function buscarSimilares<T extends { nomeBusca: string }>(
  nome: string,
  candidatos: T[],
): T[] {
  return candidatos.filter((candidato) => ehNomeSimilar(nome, candidato.nomeBusca));
}
