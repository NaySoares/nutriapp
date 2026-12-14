export const API_BASE_URL = "/api";

// CSRF (double-submit, ver docs/decisoes.md): a API emite o token neste
// cookie legível pelo JS (não-httpOnly) e o web o devolve neste header
// em toda mutação autenticada por cookie. Com cookie Secure (produção
// ou HTTPS, critério B5/A4) o nome leva o prefixo `__Host-`, igual aos
// cookies de sessão; em dev HTTP vale o nome sem prefixo. Sem fallback
// entre os nomes: aceitar o sem prefixo em produção anularia a proteção.
export const CSRF_COOKIE = "nutri_csrf";
export const CSRF_COOKIE_HOST = "__Host-nutri_csrf";
export const CSRF_HEADER = "x-csrf-token";

export function csrfCookieName(secure: boolean): string {
  return secure ? CSRF_COOKIE_HOST : CSRF_COOKIE;
}
