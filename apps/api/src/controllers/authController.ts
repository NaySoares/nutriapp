import type { FastifyReply, FastifyRequest } from "fastify";
import { forgotPasswordSchema, loginSchema, registerSchema, resendVerificationSchema, resetPasswordSchema, verifyEmailSchema } from "@salgaapp/shared";
import { z } from "zod";
import type { AuthService } from "../services/authService.js";
import { RATE_LIMIT_ERROR_CODE, rateLimitMessageFromMs } from "../rateLimit.js";

export const ACCESS_COOKIE = "nutri_access";
export const REFRESH_COOKIE = "nutri_refresh";

export function createAuthController(service: AuthService) {
  return {
    register: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = registerSchema.safeParse(request.body);
      if (!input.success) return invalidInput(reply, input.error.flatten());

      try {
        const result = await service.register(input.data);
        // Sem sessão: a conta só entra depois de confirmar o e-mail
        // (ver docs/decisoes.md). O web mostra o aviso de verificação.
        return reply.status(201).send({ nutricionista: result.nutricionist, precisaVerificarEmail: true });
      } catch (error) {
        if (isUniqueConstraintError(error)) return reply.status(409).send({
          codigo: "EMAIL_JA_CADASTRADO",
          mensagem: "Já existe uma conta com este e-mail."
        });
        throw error;
      }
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

    logout: async (request: FastifyRequest, reply: FastifyReply) => {
      await service.revokeSession(readAccessToken(request.cookies[ACCESS_COOKIE]), request.cookies[REFRESH_COOKIE]);
      clearAuthCookies(request, reply);

      return reply.send({ status: "ok" });
    }
  };
}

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

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET deve ter pelo menos 32 caracteres.");
  return secret;
}

function createAccessToken(sessionId: string): string {
  const payload = Buffer.from(JSON.stringify({ sessionId, exp: Math.floor(Date.now() / 1000) + 15 * 60 })).toString("base64url");
  const signature = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function readAccessToken(token: string | undefined): string | undefined {
  if (!token) return undefined;
  const [payload, signature] = token.split(".");

  if (!payload || !signature) return undefined;

  const expected = createHmac("sha256", sessionSecret()).update(payload).digest();
  const received = Buffer.from(signature, "base64url");

  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return undefined;
  try {
    const data = z.object({ sessionId: z.string().uuid(), exp: z.number() }).parse(
      JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
    );
    return data.exp > Date.now() / 1000 ? data.sessionId : undefined;
  } catch {
    return undefined;
  }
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
  reply.setCookie(ACCESS_COOKIE, createAccessToken(sessionId), { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 15 * 60 });
  reply.setCookie(REFRESH_COOKIE, refreshToken, { httpOnly: true, secure, sameSite: "lax", path: "/api/auth", maxAge: 30 * 24 * 60 * 60 });
}

function clearAuthCookies(request: FastifyRequest, reply: FastifyReply): void {
  const secure = authCookieSecure(request.protocol);
  reply.clearCookie(ACCESS_COOKIE, { httpOnly: true, secure, sameSite: "lax", path: "/" });
  reply.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure, sameSite: "lax", path: "/api/auth" });
}

import { createHmac, timingSafeEqual } from "node:crypto";
