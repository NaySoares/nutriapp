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

export const ACCESS_COOKIE = "nutri_access";
export const REFRESH_COOKIE = "nutri_refresh";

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
      const refreshToken = request.cookies[REFRESH_COOKIE];
      if (!refreshToken) return invalidSession(reply, "A sessão é inválida ou expirou.");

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
      await service.revokeSession(readAccessToken(request.cookies[ACCESS_COOKIE]), request.cookies[REFRESH_COOKIE]);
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


/**
 * `Secure` nos cookies de sessão (achado A4): sempre em produção e
 * sempre que a requisição chegou por HTTPS — atrás do Caddy de
 * produção o `request.protocol` é "https" (X-Forwarded-Proto, com o
 * trustProxy restrito a loopback/rede privada em app.ts). A segunda
 * condição é a rede de segurança: mesmo que o deploy esqueça o
 * NODE_ENV=production, cookie emitido sobre HTTPS nunca sai sem
 * `Secure`. Em dev HTTP (localhost) fica sem, senão o navegador
 * descartaria o cookie e o login local quebraria.
 */
export function authCookieSecure(protocol: string): boolean {
  return process.env.NODE_ENV === "production" || protocol === "https";
}

function setAuthCookies(request: FastifyRequest, reply: FastifyReply, sessionId: string, refreshToken: string): void {
  const secure = authCookieSecure(request.protocol);
  reply.setCookie(ACCESS_COOKIE, createAccessToken(sessionId), { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: ACCESS_TTL_SECONDS });
  reply.setCookie(REFRESH_COOKIE, refreshToken, { httpOnly: true, secure, sameSite: "lax", path: "/api/auth", maxAge: REFRESH_TTL_MS / 1000 });
  // Token anti-CSRF (double-submit) rotaciona junto da sessão: login
  // e refresh emitem um novo (ver middleware/csrf.ts).
  setCsrfCookie(request, reply);
}

function clearAuthCookies(request: FastifyRequest, reply: FastifyReply): void {
  const secure = authCookieSecure(request.protocol);
  reply.clearCookie(ACCESS_COOKIE, { httpOnly: true, secure, sameSite: "lax", path: "/" });
  reply.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure, sameSite: "lax", path: "/api/auth" });
  clearCsrfCookie(request, reply);
}

