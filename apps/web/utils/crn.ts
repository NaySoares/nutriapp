/**
 * Máscara do CRN: guarda só o número do registro, no máximo 6 dígitos.
 * Um prefixo "CRN" digitado ou colado (com a região, ex.: "CRN-1 12345")
 * é descartado, assim como letras e símbolos.
 */
export function somenteDigitos(valor: string): string {
  // O dígito da região só é descartado quando vem separado do número
  // ("CRN-1 12345"); sem separador, "CRN 12345" mantém o número inteiro.
  const semPrefixo = valor.replace(/^crn(?:[-\s]\d[-\s]|[-\s])?/i, "");
  return semPrefixo.replace(/\D/g, "").slice(0, 6);
}
