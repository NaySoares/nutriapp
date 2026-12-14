import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { CSRF_COOKIE, CSRF_HEADER, csrfCookieName } from "@salgaapp/shared";

/**
 * Proteção CSRF por double-submit (achado M3 do relatório de segurança):
 * segunda camada além do SameSite=Lax dos cookies de sessão.
 *
 * A API emite o token no cookie `nutri_csrf` — legível pelo JS
 * (não-httpOnly), SameSite=Lax, Secure em produção ou sobre HTTPS
 * (mesma regra A4 dos cookies de sessão) e Path=/; com Secure o nome
 * leva o prefixo `__Host-` (B5, mesmo critério dos cookies de sessão,
 * sem fallback para o nome antigo) — e exige o mesmo valor no header `x-csrf-token`
 * em toda mutação (POST/PUT/PATCH/DELETE) autenticada por cookie: as
 * rotas privadas, as de admin e `POST /auth/refresh`/`/auth/logout`.
 * Uma página de outra origem não lê o cookie, então não consegue
 * montar o header.
 *
 * O token é assinado com HMAC-SHA256 (SESSION_SECRET): um cookie
 * plantado por um subdomínio (cookie tossing) não tem assinatura
 * válida e é recusado, mesmo que o header repita o valor plantado.
 *
 * Rotação: login e refresh emitem token novo (junto dos cookies de
 * sessão, em authController); logout e refresh inválido apagam o
 * cookie. Sessões criadas antes desta proteção não têm o cookie: um
 * GET autenticado emite um, e a mutação recusada com 403 também emite
 * um na resposta — o web refaz a requisição uma vez com o token novo
 * (ver apps/web/lib/api.ts), então ninguém precisa entrar de novo.
 * Emitir o token na resposta do 403 é seguro: quem disparou a
 * requisição de outra origem não lê a resposta nem o cookie, e segue
 * sem saber o token.
 *
 * Fora da exigência, por não autenticarem por cookie de sessão:
 * login, cadastro, verificação/reenvio de e-mail, esqueci/redefinir
 * senha e confirmação/cancelamento da troca de e-mail (a credencial
 * é a senha ou o token do corpo), o webhook do Asaas (token próprio
 * no header `asaas-access-token`) e os métodos seguros (GET/HEAD).
 */

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function csrfSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET deve ter pelo menos 32 caracteres.");
  }
  return secret;
}

function sign(value: string): string {
  return createHmac("sha256", csrfSecret())
    .update(`csrf:${value}`)
    .digest("base64url");
}

export function createCsrfToken(): string {
  const value = randomBytes(32).toString("base64url");
  return `${value}.${sign(value)}`;
}

function isValidCsrfToken(token: string | undefined): token is string {
  if (!token) return false;
  const [value, signature] = token.split(".");
  if (!value || !signature) return false;
  const expected = Buffer.from(sign(value), "base64url");
  const received = Buffer.from(signature, "base64url");
  return (
    received.length === expected.length && timingSafeEqual(received, expected)
  );
}

/**
 * Mesma regra A4 dos cookies de sessão (`authCookieSecure` em
 * authController, que importa daqui — por isso a regra é repetida
 * nesta linha em vez de importada, para não criar ciclo): Secure em
 * produção ou sempre que a requisição chegou por HTTPS.
 */
function csrfCookieSecure(request: FastifyRequest): boolean {
  return process.env.NODE_ENV === "production" || request.protocol === "https";
}

export function setCsrfCookie(request: FastifyRequest, reply: FastifyReply): void {
  const secure = csrfCookieSecure(request);
  // Transição: com `__Host-`, apaga o cookie sem prefixo de sessões
  // anteriores ao deploy para não ficar órfão (nem ser lido por engano).
  if (secure) {
    reply.clearCookie(CSRF_COOKIE, {
      httpOnly: false,
      secure,
      sameSite: "lax",
      path: "/",
    });
  }
  reply.setCookie(csrfCookieName(secure), createCsrfToken(), {
    // Legível pelo JS de propósito: é o web quem lê e devolve no header.
    httpOnly: false,
    secure,
    sameSite: "lax",
    path: "/",
    // Mesmo teto do refresh token; o refresh rotaciona antes disso.
    maxAge: 30 * 24 * 60 * 60,
  });
}

export function clearCsrfCookie(request: FastifyRequest, reply: FastifyReply): void {
  const secure = csrfCookieSecure(request);
  // O clear precisa dos mesmos atributos do set: um `__Host-` sem
  // `Secure`/`Path=/` é descartado pelo navegador e o cookie ficaria.
  reply.clearCookie(csrfCookieName(secure), {
    httpOnly: false,
    secure,
    sameSite: "lax",
    path: "/",
  });
  if (secure) {
    reply.clearCookie(CSRF_COOKIE, {
      httpOnly: false,
      secure,
      sameSite: "lax",
      path: "/",
    });
  }
}

/**
 * preHandler das rotas autenticadas por cookie (privadas, admin,
 * refresh e logout). Nos métodos seguros só garante o cookie (emite
 * um se faltar ou for inválido — é o caminho das sessões anteriores
 * a esta proteção); nas mutações exige header igual ao cookie, com
 * comparação em tempo constante.
 */
export async function requireCsrf(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const cookieToken = request.cookies[csrfCookieName(csrfCookieSecure(request))];

  if (SAFE_METHODS.has(request.method)) {
    if (!isValidCsrfToken(cookieToken)) setCsrfCookie(request, reply);
    return;
  }

  const headerToken = request.headers[CSRF_HEADER];
  const matches =
    isValidCsrfToken(cookieToken) &&
    typeof headerToken === "string" &&
    headerToken.length === cookieToken.length &&
    timingSafeEqual(Buffer.from(headerToken), Buffer.from(cookieToken));

  if (!matches) {
    // Emite um token novo para o cliente legítimo refazer a
    // requisição (sessão antiga sem cookie, cookie apagado etc.).
    setCsrfCookie(request, reply);
    return reply.status(403).send({
      codigo: "CSRF_INVALIDO",
      mensagem: "Token de segurança inválido ou ausente. Tente novamente.",
    });
  }
}
