import type { FastifyReply, FastifyRequest } from "fastify";
import {
  acessoPacienteAppResponseSchema,
  consentimentoInputSchema,
  consentimentoResponseSchema,
  pacienteAppLoginInputSchema,
  pacienteAppLoginResponseSchema,
  pacienteAppLogoutInputSchema,
  pacienteAppOkResponseSchema,
  pacienteAppContaResponseSchema,
  pacienteAppPerfilResponseSchema,
  pacienteAppRefreshInputSchema,
  pacienteAppRefreshResponseSchema,
  pacienteAppSenhaInputSchema,
  pacienteAppSenhaResponseSchema,
  patientIdSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import {
  bearerToken,
  requirePacienteSession,
} from "../middleware/pacienteAuth.js";
import {
  RATE_LIMIT_ERROR_CODE,
  rateLimitMessageFromMs,
} from "../rateLimit.js";
import { readPacienteAccessToken } from "../sessionSecret.js";
import type { AcessoPacienteService } from "../services/acessoPacienteService.js";
import type { PacienteAuthService } from "../services/pacienteAuthService.js";
import { sendErrorReply } from "../utils/errorReply.js";
import { personaAlvoId } from "../utils/personaHeader.js";

/**
 * Contas do paciente no aplicativo (ver docs/decisoes.md): ações da
 * nutricionista na ficha (estado/liberar/revogar/resetar, atrás da
 * sessão web + CSRF + persona) e autenticação do paciente (login e
 * refresh públicos com rate limit; perfil/senha/consentimento/logout
 * atrás do guard Bearer do paciente). Respostas validadas com os
 * schemas do shared — senha e hash nunca viajam.
 */
export function createContaPacienteController({
  acesso,
  pacienteAuth,
}: {
  acesso: AcessoPacienteService;
  pacienteAuth: PacienteAuthService;
}) {
  function validacaoInvalida(reply: FastifyReply, detalhes: unknown) {
    return reply.status(400).send({
      codigo: "VALIDACAO_INVALIDA",
      mensagem: "Os dados enviados são inválidos.",
      detalhes,
    });
  }

  function naoAutenticado(reply: FastifyReply) {
    return reply.status(401).send({
      codigo: "NAO_AUTENTICADO",
      mensagem: "É necessário estar autenticado.",
    });
  }

  async function acaoNaFicha(
    request: FastifyRequest,
    reply: FastifyReply,
    acao: "getEstado" | "liberar" | "revogar" | "resetarSenha",
  ) {
    const pacienteId = patientIdSchema.safeParse(
      (request.params as { id?: string }).id,
    );
    if (!pacienteId.success) {
      return sendErrorReply(
        { success: false, reason: "INVALID_INPUT" },
        reply,
        pacienteId.error.flatten(),
      );
    }
    const result = await acesso[acao](
      requireSession(request),
      pacienteId.data,
      personaAlvoId(request),
    );
    if (!result.success) return sendErrorReply(result, reply);
    return reply.send(
      acessoPacienteAppResponseSchema.parse({ acesso: result.data }),
    );
  }

  return {
    getEstado: (request: FastifyRequest, reply: FastifyReply) =>
      acaoNaFicha(request, reply, "getEstado"),
    liberar: (request: FastifyRequest, reply: FastifyReply) =>
      acaoNaFicha(request, reply, "liberar"),
    revogar: (request: FastifyRequest, reply: FastifyReply) =>
      acaoNaFicha(request, reply, "revogar"),
    resetarSenha: (request: FastifyRequest, reply: FastifyReply) =>
      acaoNaFicha(request, reply, "resetarSenha"),

    login: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = pacienteAppLoginInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }
      const result = await pacienteAuth.login(input.data);
      if (!result) {
        // Genérico, sem enumeração: e-mail sem acesso, senha errada,
        // revogado e arquivado respondem igual.
        return reply.status(401).send({
          codigo: "CREDENCIAIS_INVALIDAS",
          mensagem: "E-mail ou senha inválidos.",
        });
      }
      if ("limitado" in result) {
        return reply
          .status(429)
          .header("retry-after", String(Math.ceil(result.retryAfterMs / 1000)))
          .send({
            codigo: RATE_LIMIT_ERROR_CODE,
            mensagem: rateLimitMessageFromMs(result.retryAfterMs),
          });
      }
      return reply.send(pacienteAppLoginResponseSchema.parse(result));
    },

    refresh: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = pacienteAppRefreshInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }
      const result = await pacienteAuth.refresh(input.data.refreshToken);
      if (!result) return naoAutenticado(reply);
      return reply.send(pacienteAppRefreshResponseSchema.parse(result));
    },

    /**
     * Logout atrás do guard do paciente, mas também aceita só o
     * refresh no corpo (access token já vencido): por isso a rota é
     * pública e a sessão é resolvida aqui — sem nenhum dos dois, a
     * resposta continua o ok genérico.
     */
    logout: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = pacienteAppLogoutInputSchema.safeParse(
        request.body ?? {},
      );
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }
      const sessionId = readPacienteAccessToken(bearerToken(request));
      const result = await pacienteAuth.logout(
        sessionId,
        input.data.refreshToken,
      );
      return reply.send(pacienteAppOkResponseSchema.parse(result));
    },

    perfil: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await pacienteAuth.perfil(
        requirePacienteSession(request),
      );
      if (!result) return naoAutenticado(reply);
      return reply.send(pacienteAppPerfilResponseSchema.parse(result));
    },

    /** Conta e direitos (pacote 11): dados da ficha + termo aceito. */
    conta: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await pacienteAuth.conta(
        requirePacienteSession(request),
      );
      if (!result) return naoAutenticado(reply);
      return reply.send(pacienteAppContaResponseSchema.parse(result));
    },

    trocarSenha: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = pacienteAppSenhaInputSchema.safeParse(request.body);
      if (!input.success) {
        // A política de senha tem mensagem própria por motivo (shared).
        const mensagem =
          input.error.issues[0]?.message ?? "Os dados enviados são inválidos.";
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem,
          detalhes: input.error.flatten(),
        });
      }
      const result = await pacienteAuth.trocarSenha(
        requirePacienteSession(request),
        input.data,
      );
      if (!result.success) {
        if (result.reason === "UNAUTHORIZED") return naoAutenticado(reply);
        if (result.reason === "SENHA_ATUAL_INVALIDA") {
          return reply.status(401).send({
            codigo: "SENHA_ATUAL_INVALIDA",
            mensagem: "A senha atual não confere.",
          });
        }
        return reply.status(400).send({
          codigo: "DADOS_INVALIDOS",
          mensagem: result.mensagem ?? "Os dados enviados são inválidos.",
        });
      }
      return reply.send(
        pacienteAppSenhaResponseSchema.parse({
          status: "ok",
          pendencias: result.pendencias,
        }),
      );
    },

    consentir: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = consentimentoInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }
      const result = await pacienteAuth.consentir(
        requirePacienteSession(request),
        input.data,
        request.ip,
      );
      if (!result.success) {
        if (result.reason === "INVALID_INPUT") {
          return reply.status(409).send({
            codigo: "TERMO_ATUALIZADO",
            mensagem:
              result.mensagem ??
              "Os termos foram atualizados. Recarregue o aplicativo.",
          });
        }
        return naoAutenticado(reply);
      }
      return reply.send(consentimentoResponseSchema.parse(result.data));
    },
  };
}
