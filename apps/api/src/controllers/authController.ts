import type { FastifyReply, FastifyRequest } from "fastify";
import { forgotPasswordSchema, loginSchema, registerSchema, resendVerificationSchema, resetPasswordSchema, verifyEmailSchema } from "@salgaapp/shared";
import type { AuthService } from "../services/authService.js";
import { bloquearEmPersona } from "../utils/personaHeader.js";
import { ACCESS_TTL_SECONDS, REFRESH_TTL_MS } from "../sessionPolicy.js";
import {
  createAccessToken,
  readAccessToken,
} from "../sessionSecret.js";
import { RATE_LIMIT_ERROR_CODE, rateLimitMessageFromMs } from "../rateLimit.js";
import { clearCsrfCookie, setCsrfCookie } from "../middleware/csrf.js";

export { createAccessToken, readAccessToken };

/**
 * Cookies de sessão (B5). Em produção os nomes levam o prefixo
 * `__Host-`, que o navegador só aceita com `Secure`, `Path=/` e sem
 * `Domain` — um subdomínio ou outra origem não consegue plantar nem
 * sobrescrever o cookie de sessão. Consequências explícitas:
 *
 * - O refresh sai do `Path=/api/auth` e passa a `Path=/` em produção
 *   (exigência do prefixo): ele viaja em toda requisição same-origin,
 *   continua `httpOnly` + `Secure` + `SameSite=Lax` e rotaciona a
 *   cada refresh.
 * - `__Host-` exige `Secure`, então em dev local sem HTTPS o prefixo
 *   quebraria o login (o navegador descartaria o cookie). Por isso o
 *   prefixo só entra quando o cookie é `Secure` pelo critério da
 *   #111 (`authCookieSecure`): `NODE_ENV=production` ou requisição
 *   HTTPS. Em dev HTTP os nomes são os de sempre
 *   (`nutri_access`/`nutri_refresh`, refresh em `Path=/api/auth`) e
 *   produção sem HTTPS não é um ambiente suportado.
 * - Nome, caminho e atributos vêm de uma fonte só
 *   (`sessionCookieConfig`): set, clear/logout, refresh e leitura
 *   (middleware) usam a mesma configuração do ambiente, sem fallback
 *   para o nome antigo em produção — aceitar o cookie sem prefixo
 *   anularia a proteção. Quem estiver logado no deploy entra de novo
 *   uma vez; os cookies antigos são limpos no login/logout/refresh.
 */
export type SessionCookieConfig = {
  secure: boolean;
  accessName: string;
  refreshName: string;
  accessPath: string;
  refreshPath: string;
};

const LEGACY_ACCESS_COOKIE = "nutri_access";
const LEGACY_REFRESH_COOKIE = "nutri_refresh";
const LEGACY_REFRESH_PATH = "/api/auth";

/** `Secure` da #111 (A4): sempre em produção e sempre em HTTPS. */
export function authCookieSecure(
  protocol?: string,
  nodeEnv: string | undefined = process.env.NODE_ENV
): boolean {
  return nodeEnv === "production" || protocol === "https";
}

export function sessionCookieConfig(
  protocol?: string,
  nodeEnv: string | undefined = process.env.NODE_ENV
): SessionCookieConfig {
  const secure = authCookieSecure(protocol, nodeEnv);
  return secure
    ? {
        secure,
        accessName: "__Host-nutri_access",
        refreshName: "__Host-nutri_refresh",
        accessPath: "/",
        refreshPath: "/",
      }
    : {
        secure,
        accessName: LEGACY_ACCESS_COOKIE,
        refreshName: LEGACY_REFRESH_COOKIE,
        accessPath: "/",
        refreshPath: LEGACY_REFRESH_PATH,
      };
}

export function accessCookieName(
  protocol?: string,
  nodeEnv: string | undefined = process.env.NODE_ENV
): string {
  return sessionCookieConfig(protocol, nodeEnv).accessName;
}

export function refreshCookieName(
  protocol?: string,
  nodeEnv: string | undefined = process.env.NODE_ENV
): string {
  return sessionCookieConfig(protocol, nodeEnv).refreshName;
}

/** Lê os cookies de sessão pelos nomes do ambiente atual (sem fallback). */
export function readSessionCookies(
  cookies: { [name: string]: string | undefined },
  protocol?: string
): { accessToken: string | undefined; refreshToken: string | undefined } {
  const config = sessionCookieConfig(protocol);
  return {
    accessToken: cookies[config.accessName],
    refreshToken: cookies[config.refreshName],
  };
}

export function createAuthController(service: AuthService) {
  return {
    register: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = registerSchema.safeParse(request.body);
      if (!input.success) return invalidInput(reply, input.error.flatten());

      await service.register(input.data);
      // Sem sessão: a conta só entra depois de confirmar o e-mail
      // (ver docs/decisoes.md). O web mostra o aviso de verificação.
      // Sem enumeração (segurança A2): a resposta é a mesma — status
      // e corpo — tenha o e-mail conta ou não; antes, e-mail já
      // cadastrado respondia 409 EMAIL_JA_CADASTRADO e entregava a
      // existência da conta. Quem fica sabendo da tentativa é o dono
      // do e-mail, avisado pelo serviço.
      return reply.status(201).send(genericRegisterResponse);
    },

    login: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = loginSchema.safeParse(request.body);
      if (!input.success) return invalidInput(reply, input.error.flatten());

      const result = await service.login(input.data);
      if (!result) return reply.status(401).send({ codigo: "CREDENCIAIS_INVALIDAS", mensagem: "E-mail ou senha inválidos." });

      // Limite por conta (falhas repetidas contra o mesmo e-mail):
      // mesmo 429 e mesma mensagem genérica do limite por IP, sem
      // revelar se a conta existe.
      if ("limitado" in result) {
        return reply
          .status(429)
          .header("retry-after", String(Math.ceil(result.retryAfterMs / 1000)))
          .send({
            codigo: RATE_LIMIT_ERROR_CODE,
            mensagem: rateLimitMessageFromMs(result.retryAfterMs),
          });
      }

      // Conta bloqueada: sem sessão e sem redirecionar para dentro — o
      // web mostra o modal do bloqueio (sem o motivo) e volta para a
      // página pública (ver docs/decisoes.md).
      if ("bloqueado" in result) {
        return reply.status(403).send({
          codigo: "USUARIO_BLOQUEADO",
          mensagem: "Sua conta está bloqueada. Entre em contato com o administrador do sistema.",
        });
      }

      // E-mail não confirmado: sem sessão — o web mostra o aviso com o
      // botão de reenvio do link (ver docs/decisoes.md).
      if ("naoVerificado" in result) {
        return reply.status(403).send({
          codigo: "EMAIL_NAO_VERIFICADO",
          mensagem: "Confirme seu e-mail antes de entrar. Enviamos um link de confirmação para o seu e-mail.",
        });
      }

      setAuthCookies(request, reply, result.session.id, result.session.refreshToken);
      return reply.send({ nutricionista: result.nutricionista, acesso: result.acesso });
    },

    verifyEmail: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = verifyEmailSchema.safeParse(request.body);
      if (!input.success) return invalidInput(reply, input.error.flatten());
      if (!await service.verifyEmail(input.data.token)) {
        return reply.status(400).send({ codigo: "TOKEN_INVALIDO", mensagem: "O link de confirmação é inválido ou expirou." });
      }

      return reply.send({ status: "ok" });
    },

    resendVerification: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = resendVerificationSchema.safeParse(request.body);
      if (!input.success) return invalidInput(reply, input.error.flatten());

      await service.resendVerification(input.data.email);
      return reply.send(genericResendVerificationResponse);
    },

    forgotPassword: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = forgotPasswordSchema.safeParse(request.body);
      if (!input.success) return invalidInput(reply, input.error.flatten());

      await service.requestPasswordReset(input.data.email);
      return reply.send(genericResetResponse);
    },

    resetPassword: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = resetPasswordSchema.safeParse(request.body);
      if (!input.success) return invalidInput(reply, input.error.flatten());
      if (!await service.resetPassword(input.data.token, input.data.novaSenha)) {
        return reply.status(400).send({ codigo: "TOKEN_INVALIDO", mensagem: "O token é inválido ou expirou." });
      }

      return reply.send({ status: "ok" });
    },

    refresh: async (request: FastifyRequest, reply: FastifyReply) => {
      const { refreshToken } = readSessionCookies(request.cookies, request.protocol);
      if (!refreshToken) {
        // Sem refresh válido (inclusive só cookie antigo sem prefixo
        // em produção): limpa os cookies de sessão e os legados.
        clearAuthCookies(request, reply);
        return invalidSession(reply, "A sessão é inválida ou expirou.");
      }

      const result = await service.refresh(refreshToken);
      if (!result) {
        clearAuthCookies(request, reply);
        return invalidSession(reply, "A sessão é inválida ou expirou.");
      }

      setAuthCookies(request, reply, result.sessionId, result.refreshToken);
      return reply.send({ status: "ok" });
    },

    // "Encerrar outras sessões" (segurança item 5 — M1): mantém a
    // sessão atual e revoga as demais. Bloqueado em modo persona,
    // como troca de senha/e-mail: é identidade do alvo.
    revokeOtherSessions: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return reply;
      // Sem importar o middleware aqui (ele importa este controller
      // para ler o cookie): a rota é privada e o `authenticate` já
      // preencheu `authSession`; sem ele, a sessão é inválida.
      if (!request.authSession) {
        return invalidSession(reply, "A sessão é inválida ou expirou.");
      }
      const encerradas = await service.revokeOtherSessions(request.authSession);
      if (encerradas === null) {
        return invalidSession(reply, "A sessão é inválida ou expirou.");
      }
      return reply.send({ status: "ok", sessoesEncerradas: encerradas });
    },

    logout: async (request: FastifyRequest, reply: FastifyReply) => {
      const { accessToken, refreshToken } = readSessionCookies(request.cookies, request.protocol);
      await service.revokeSession(readAccessToken(accessToken), refreshToken);
      clearAuthCookies(request, reply);

      return reply.send({ status: "ok" });
    }
  };
}

// Cadastro sem enumeração (segurança A2): idêntica para e-mail novo
// e para e-mail que já tem conta — não confirma nem nega a existência.
const genericRegisterResponse = {
  status: "ok",
  precisaVerificarEmail: true,
  mensagem: "Se o e-mail ainda não tiver conta, enviaremos um link de confirmação para ele. Se já tiver, avisaremos o dono do e-mail.",
};

const genericResetResponse = {
  status: "ok",
  mensagem: "Se o e-mail estiver cadastrado, enviaremos instruções para redefinir a senha."
};

// Sem enumeração, como a recuperação de senha: não revela se o e-mail
// existe ou se já foi confirmado.
const genericResendVerificationResponse = {
  status: "ok",
  mensagem: "Se o e-mail estiver cadastrado e ainda não confirmado, enviaremos um novo link de confirmação."
};

function invalidInput(reply: FastifyReply, detalhes: unknown) {
  return reply.status(400).send({ codigo: "VALIDACAO_INVALIDA", mensagem: "Os dados enviados são inválidos.", detalhes });
}

function invalidSession(reply: FastifyReply, mensagem: string) {
  return reply.status(401).send({ codigo: "SESSAO_INVALIDA", mensagem });
}


function setAuthCookies(request: FastifyRequest, reply: FastifyReply, sessionId: string, refreshToken: string): void {
  const config = sessionCookieConfig(request.protocol);
  // Transição: com cookie Secure, apaga os cookies sem prefixo de
  // sessões anteriores ao deploy para não ficarem órfãos no navegador.
  if (config.secure) clearLegacyAuthCookies(reply, config);
  reply.setCookie(config.accessName, createAccessToken(sessionId), { httpOnly: true, secure: config.secure, sameSite: "lax", path: config.accessPath, maxAge: ACCESS_TTL_SECONDS });
  reply.setCookie(config.refreshName, refreshToken, { httpOnly: true, secure: config.secure, sameSite: "lax", path: config.refreshPath, maxAge: REFRESH_TTL_MS / 1000 });
  // Token anti-CSRF (double-submit) rotaciona junto da sessão: login
  // e refresh emitem um novo (ver middleware/csrf.ts).
  setCsrfCookie(request, reply);
}

export function clearAuthCookies(request: FastifyRequest, reply: FastifyReply): void {
  const config = sessionCookieConfig(request.protocol);
  // O clear precisa dos mesmos atributos do set: um `__Host-` sem
  // `Secure`/`Path=/` é descartado pelo navegador e o cookie ficaria.
  reply.clearCookie(config.accessName, { httpOnly: true, secure: config.secure, sameSite: "lax", path: config.accessPath });
  reply.clearCookie(config.refreshName, { httpOnly: true, secure: config.secure, sameSite: "lax", path: config.refreshPath });
  if (config.secure) clearLegacyAuthCookies(reply, config);
  clearCsrfCookie(request, reply);
}

function clearLegacyAuthCookies(reply: FastifyReply, config: SessionCookieConfig): void {
  reply.clearCookie(LEGACY_ACCESS_COOKIE, { httpOnly: true, secure: config.secure, sameSite: "lax", path: "/" });
  reply.clearCookie(LEGACY_REFRESH_COOKIE, { httpOnly: true, secure: config.secure, sameSite: "lax", path: LEGACY_REFRESH_PATH });
}

