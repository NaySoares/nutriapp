import { z } from "zod";

/**
 * Política de senha (segurança M8): vale só onde a senha é DEFINIDA
 * (cadastro, redefinição, troca e senha padrão do admin) — nunca no
 * login, para não trancar quem já tem uma senha antiga mais fraca.
 *
 * Regras (decisão do usuário em 2026-12-14, substituindo a regra
 * anterior de 12 caracteres + 3 de 4 classes — exigir maiúscula e
 * minúscula atrapalha muitos usuários e grandes empresas não exigem):
 * - ao menos 8 caracteres (teto de 128);
 * - ao menos 1 número e 1 símbolo (sem exigência de maiúscula/
 *   minúscula);
 * - não pode ser uma senha comum/conhecida da lista local abaixo
 *   (comparação sem caixa e ignorando dígitos/símbolos no fim, para
 *   "Senha123456!" cair em "senha").
 *
 * A lista é embutida de propósito: nenhuma chamada externa na hora de
 * definir a senha. Verificar contra senhas vazadas (ex.: Have I Been
 * Pwned com k-anonymity) fica como passo futuro — ganha cobertura,
 * mas adiciona dependência externa, latência no cadastro/reset e o
 * envio do prefixo do hash da senha a um terceiro.
 */
export const SENHA_TAMANHO_MINIMO = 8;
export const SENHA_TAMANHO_MAXIMO = 128;

/** Senhas/palavras-base mais comuns (pt-BR e internacionais), em minúsculas. */
const SENHAS_COMUNS: ReadonlySet<string> = new Set([
  // Numéricas e sequências
  "123456", "123456789", "12345678", "12345", "1234567", "1234567890",
  "123123", "111111", "12345678910", "123321", "654321", "123qwe",
  "qwerty", "qwerty123", "qwertyuiop", "1q2w3e4r", "1q2w3e", "qazwsx",
  "zxcvbnm", "asdfgh", "asdfghjkl", "abc123", "abcd1234", "a1b2c3d4",
  "0123456789", "987654321", "112233", "121212", "123654", "7777777",
  "000000", "123000", "159753", "102030", "11223344", "12344321",
  // Internacionais clássicas
  "password", "password1", "passw0rd", "p@ssw0rd", "letmein", "welcome",
  "admin", "administrator", "login", "master", "sunshine", "princess",
  "football", "baseball", "dragon", "monkey", "shadow", "superman",
  "batman", "trustno1", "iloveyou", "starwars", "whatever", "freedom",
  "hello", "world", "computer", "internet", "samsung", "google",
  "charlie", "thomas", "jordan", "michael", "hunter", "buster",
  "soccer", "hockey", "killer", "george", "sexy", "andrew", "joshua",
  "daniel", "jessica", "pepper", "1111", "zxcvbn", "555555", "11111111",
  "131313", "baseball1", "football1", "welcome1", "welcome123",
  "admin123", "root", "toor", "changeme", "default", "secret",
  "pokemon", "naruto", "lol123", "password123", "qwerty1", "abc1234",
  "abcd123", "aaaaaa", "aaaa1111", "password1234", "pass123",
  // pt-BR
  "senha", "senha123", "senha1234", "senha123456", "minhasenha",
  "brasil", "brasil123", "futebol", "flamengo", "corinthians",
  "palmeiras", "saopaulo", "gremio", "internacional", "vasco",
  "botafogo", "santos", "cruzeiro", "atletico", "bahia", "fortaleza",
  "teamo", "amor", "deus", "jesus", "cristo", "familia", "felicidade",
  "vitoria", "sucesso", "dinheiro", "trabalho", "empresa", "sistema",
  "usuario", "cadastro", "acesso", "entrar", "bemvindo", "obrigado",
  "maria", "joao", "jose", "ana", "carlos", "paulo", "lucas",
  "gabriel", "rafael", "felipe", "bruno", "fernanda", "juliana",
  "mariana", "beatriz", "camila", "amanda", "larissa", "gustavo",
  "vinicius", "matheus", "pedro", "thiago", "rodrigo", "marcelo",
  "alexandre", "ricardo", "eduardo", "leonardo", "guilherme",
  "cachorro", "gato", "princesa", "rainha", "rei", "anjo", "estrela",
  "coração", "coracao", "saudade", "liberdade", "esperanca", "fe",
  "nutricionista", "nutricao", "dieta", "saude", "clinica",
  "salgaapp", "salgaappadmin", "nutriapp",
  // Datas e padrões
  "01012000", "01011990", "01011980", "31121999", "123456789a",
  "a123456", "a123456789", "aa123456", "abc123456", "abcd12345",
  "qwerty1234", "zxcvbnm123", "asdf1234", "1qaz2wsx", "q1w2e3r4",
  "p@ssword", "passw0rd123", "password123!", "senha123!",
]);

export type MotivoSenhaFraca =
  | "curta"
  | "sem-numero"
  | "sem-simbolo"
  | "comum";

function ehComum(senha: string): boolean {
  const minuscula = senha.toLowerCase();
  if (SENHAS_COMUNS.has(minuscula)) return true;
  // Ignora dígitos/símbolos no fim: "Futebol2024!" -> "futebol".
  const base = minuscula.replace(/[\d\p{P}\p{S}]+$/u, "");
  return base.length >= 2 && SENHAS_COMUNS.has(base);
}

/**
 * Avalia uma senha nova. Retorna o motivo da recusa ou null se ela
 * atende à política. Usado pelo schema compartilhado (API) e pelas
 * telas (mensagem antes de enviar).
 */
export function avaliarSenhaNova(senha: string): MotivoSenhaFraca | null {
  if (senha.length < SENHA_TAMANHO_MINIMO) return "curta";
  if (ehComum(senha)) return "comum";
  if (!/\p{Nd}/u.test(senha)) return "sem-numero";
  if (!/[^\p{L}\p{N}\s]/u.test(senha)) return "sem-simbolo";
  return null;
}

/** Mensagem pt-BR para cada motivo, com o nome do campo ("A senha", "A nova senha"...). */
export function mensagemSenhaFraca(
  motivo: MotivoSenhaFraca,
  rotulo = "A senha"
): string {
  switch (motivo) {
    case "curta":
      return `${rotulo} deve ter ao menos ${SENHA_TAMANHO_MINIMO} caracteres.`;
    case "comum":
      return `${rotulo} é muito comum e fácil de adivinhar. Escolha outra, menos previsível.`;
    case "sem-numero":
      return `${rotulo} deve ter ao menos um número.`;
    case "sem-simbolo":
      return `${rotulo} deve ter ao menos um símbolo (como !, @, # ou $).`;
  }
}

/** Texto curto da regra, para exibir sob o campo de senha nova. */
export const SENHA_REGRA_TEXTO =
  "Mínimo de 8 caracteres, com ao menos um número e um símbolo. Evite senhas comuns.";

/**
 * Schema zod de senha nova com a política completa. `rotulo` é o
 * começo da mensagem de erro ("A senha", "A nova senha",
 * "A senha padrão").
 */
export function senhaNovaSchema(rotulo = "A senha") {
  return z
    .string()
    .max(SENHA_TAMANHO_MAXIMO, `${rotulo} deve ter no máximo ${SENHA_TAMANHO_MAXIMO} caracteres.`)
    .superRefine((senha, ctx) => {
      const motivo = avaliarSenhaNova(senha);
      if (motivo) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: mensagemSenhaFraca(motivo, rotulo),
        });
      }
    });
}
