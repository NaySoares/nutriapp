import type { FastifyReply, FastifyRequest } from "fastify";
import { forgotPasswordSchema, loginSchema, registerSchema, resendVerificationSchema, resetPasswordSchema, verifyEmailSchema } from "@salgaapp/shared";
import { z } from "zod";
import type { AuthService } from "../services/authService.js";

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

    logout: async (request: FastifyRequest, reply: FastifyReply) => {
      const { accessToken, refreshToken } = readSessionCookies(request.cookies, request.protocol);
      await service.revokeSession(readAccessToken(accessToken), refreshToken);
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

function setAuthCookies(request: FastifyRequest, reply: FastifyReply, sessionId: string, refreshToken: string): void {
  const config = sessionCookieConfig(request.protocol);
  // Transição: com cookie Secure, apaga os cookies sem prefixo de
  // sessões anteriores ao deploy para não ficarem órfãos no navegador.
  if (config.secure) clearLegacyAuthCookies(reply, config);
  reply.setCookie(config.accessName, createAccessToken(sessionId), { httpOnly: true, secure: config.secure, sameSite: "lax", path: config.accessPath, maxAge: 15 * 60 });
  reply.setCookie(config.refreshName, refreshToken, { httpOnly: true, secure: config.secure, sameSite: "lax", path: config.refreshPath, maxAge: 30 * 24 * 60 * 60 });
}

function clearAuthCookies(request: FastifyRequest, reply: FastifyReply): void {
  const config = sessionCookieConfig(request.protocol);
  // O clear precisa dos mesmos atributos do set: um `__Host-` sem
  // `Secure`/`Path=/` é descartado pelo navegador e o cookie ficaria.
  reply.clearCookie(config.accessName, { httpOnly: true, secure: config.secure, sameSite: "lax", path: config.accessPath });
  reply.clearCookie(config.refreshName, { httpOnly: true, secure: config.secure, sameSite: "lax", path: config.refreshPath });
  if (config.secure) clearLegacyAuthCookies(reply, config);
}

function clearLegacyAuthCookies(reply: FastifyReply, config: SessionCookieConfig): void {
  reply.clearCookie(LEGACY_ACCESS_COOKIE, { httpOnly: true, secure: config.secure, sameSite: "lax", path: "/" });
  reply.clearCookie(LEGACY_REFRESH_COOKIE, { httpOnly: true, secure: config.secure, sameSite: "lax", path: LEGACY_REFRESH_PATH });
}

import { createHmac, timingSafeEqual } from "node:crypto";
