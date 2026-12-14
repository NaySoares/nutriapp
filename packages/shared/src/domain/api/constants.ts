export const API_BASE_URL = "/api";

// CSRF (double-submit, ver docs/decisoes.md): a API emite o token neste
// cookie legível pelo JS (não-httpOnly) e o web o devolve neste header
// em toda mutação autenticada por cookie.
export const CSRF_COOKIE = "nutri_csrf";
export const CSRF_HEADER = "x-csrf-token";
