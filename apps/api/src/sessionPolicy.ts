/**
 * Prazos da sessão (segurança item 5 — M1).
 *
 * - Access token: 15 minutos (cookie `nutri_access`).
 * - Refresh token: 30 dias, com rotação a cada uso.
 * - Validade ABSOLUTA da sessão: 30 dias desde a criação (o login),
 *   mesmo renovando. Antes, cada refresh estendia a validade por mais
 *   30 dias e uma sessão ativa nunca expirava — um refresh token
 *   roubado valia por tempo indefinido. O teto usa o mesmo prazo do
 *   refresh (30 dias): quem usa o sistema todo dia faz login de novo
 *   uma vez por mês, e nenhum token passa disso.
 *
 * A validade absoluta deriva de `sessoes.criado_em` (já existia), sem
 * coluna nova: `expira_em` de cada rotação é o menor entre
 * "agora + 30 dias" e "criado_em + 30 dias", e as leituras de sessão
 * também filtram `criado_em` para sessões antigas, criadas antes do
 * teto, não passarem dele.
 */
export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_ABSOLUTE_TTL_MS = REFRESH_TTL_MS;

/** Instante em que a sessão morre de qualquer jeito. */
export function sessionAbsoluteExpiry(criadoEm: Date): Date {
  return new Date(criadoEm.getTime() + SESSION_ABSOLUTE_TTL_MS);
}

/**
 * Corte para filtrar sessões ainda dentro da validade absoluta:
 * só vale sessão criada depois deste instante.
 */
export function sessionCreatedAfter(now = new Date()): Date {
  return new Date(now.getTime() - SESSION_ABSOLUTE_TTL_MS);
}
