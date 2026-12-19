import { senhaNovaSchema } from "@salgaapp/shared";
import { textosAcesso } from "./textos";

/**
 * Validação dos formulários de acesso, antes de chamar a API: erro
 * aparece no campo, sem ida ao servidor. A política da senha nova é
 * a mesma do shared (mín. 8, número e símbolo, sem senha comum).
 */

export function emailValido(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validarLogin(
  email: string,
  senha: string,
): { email?: string; senha?: string } {
  const erros: { email?: string; senha?: string } = {};
  if (!emailValido(email)) erros.email = textosAcesso.login.emailInvalido;
  if (!senha) erros.senha = textosAcesso.login.senhaVazia;
  return erros;
}

export function validarTrocaSenha(
  senhaAtual: string,
  senhaNova: string,
  confirmacao: string,
): { senhaAtual?: string; senhaNova?: string; confirmacao?: string } {
  const erros: {
    senhaAtual?: string;
    senhaNova?: string;
    confirmacao?: string;
  } = {};
  if (!senhaAtual) erros.senhaAtual = textosAcesso.login.senhaVazia;
  const nova = senhaNovaSchema("A nova senha").safeParse(senhaNova);
  if (!nova.success) {
    erros.senhaNova =
      nova.error.issues[0]?.message ?? "Escolha uma senha mais forte.";
  } else if (senhaNova === senhaAtual) {
    erros.senhaNova =
      "A nova senha precisa ser diferente da senha atual. Escolha uma senha só sua.";
  }
  if (confirmacao !== senhaNova) {
    erros.confirmacao = textosAcesso.trocarSenha.confirmacaoDiferente;
  }
  return erros;
}
