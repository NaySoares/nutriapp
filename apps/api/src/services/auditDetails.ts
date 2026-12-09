/**
 * Formatação dos `detalhes` legíveis da auditoria (texto curto em pt-BR).
 * Os detalhes nunca carregam senhas, hashes ou tokens — só identificam
 * o que mudou (nome do paciente, valor, data) para a tela de auditoria.
 */

/** Data AAAA-MM-DD -> DD/MM/AAAA. */
export function formatarDataBR(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : data;
}

/** Valor em reais formatado (R$ 150,00). */
export function formatarReais(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/** Número com uma casa decimal no formato pt-BR (ex.: IMC 24,5). */
export function formatarUmaCasa(valor: number): string {
  return Number(valor.toFixed(1)).toLocaleString("pt-BR");
}
