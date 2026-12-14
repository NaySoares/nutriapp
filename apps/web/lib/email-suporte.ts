/**
 * E-mail de suporte exibido nas telas (modal de conta bloqueada,
 * página de cancelar troca de e-mail).
 *
 * Vem da variável pública NEXT_PUBLIC_EMAIL_SUPORTE — o web é export
 * estático, então ela é embutida no build: trocar o endereço é mudar
 * a variável no .env e rebuildar o web. Sem a variável, usa o
 * endereço real atual, suporte@axioslab.com.br (encaminhamento via
 * SES confirmado em 2026-12-13). Na API, o equivalente é
 * EMAIL_SUPORTE (ver apps/api/src/email.ts) — manter os dois com o
 * mesmo valor.
 */
export const EMAIL_SUPORTE =
  process.env.NEXT_PUBLIC_EMAIL_SUPORTE?.trim() ||
  "suporte@axioslab.com.br";
