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

/** Só os dígitos de um valor (CPF, CEP e telefone são guardados assim). */
export function somenteDigitosCadastro(valor: string): string {
  return valor.replace(/\D/g, "");
}

/**
 * CPF válido: 11 dígitos, nem todos iguais, com os dois dígitos
 * verificadores conferindo. Aceita com ou sem máscara. É a validação
 * que a tela e a API compartilham — o Asaas exige `cpfCnpj` na criação
 * do cliente e recusa CPF inválido, então barrar aqui evita o erro cru
 * do gateway na hora de assinar.
 */
export function cpfValido(valor: string): boolean {
  const digitos = somenteDigitosCadastro(valor);
  if (digitos.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digitos)) return false;
  const conferir = (tamanho: number): boolean => {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) {
      soma += Number(digitos[i]) * (tamanho + 1 - i);
    }
    const resto = (soma * 10) % 11;
    return (resto === 10 ? 0 : resto) === Number(digitos[tamanho]);
  };
  return conferir(9) && conferir(10);
}

/**
 * Máscara do CPF para digitar e exibir na aba Conta (000.000.000-00),
 * aplicada conforme a pessoa digita: formata o que já tem e ignora o
 * resto. Só a própria pessoa vê o CPF dela, no campo editável — ele não
 * vai para log, auditoria, admin nem modo persona.
 */
export function formatarCpf(valor: string): string {
  const digitos = somenteDigitosCadastro(valor).slice(0, 11);
  if (digitos.length <= 3) return digitos;
  if (digitos.length <= 6) return `${digitos.slice(0, 3)}.${digitos.slice(3)}`;
  if (digitos.length <= 9) {
    return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6)}`;
  }
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

/** Máscara do CEP para digitar e exibir (00000-000). */
export function formatarCep(valor: string): string {
  const digitos = somenteDigitosCadastro(valor).slice(0, 8);
  if (digitos.length <= 5) return digitos;
  return `${digitos.slice(0, 5)}-${digitos.slice(5)}`;
}

/** Máscara do telefone para digitar e exibir: (00) 00000-0000 ou (00) 0000-0000. */
export function formatarTelefone(valor: string): string {
  const digitos = somenteDigitosCadastro(valor).slice(0, 11);
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  if (digitos.length <= 10) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  }
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
}
