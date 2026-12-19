import type { FastifyReply, FastifyRequest } from "fastify";
import {
  notificacoesPacienteResponseSchema,
  preferenciasNotificacaoPacienteInputSchema,
  registrarDispositivoPacienteInputSchema,
  removerDispositivoPacienteInputSchema,
} from "@salgaapp/shared";
import { requirePacienteSession } from "../middleware/pacienteAuth.js";
import type { NotificacaoPacienteService } from "../services/notificacaoPacienteService.js";
import { sendErrorReply } from "../utils/errorReply.js";

/**
 * Notificações do paciente no aplicativo (pacote 10 — ver
 * docs/decisoes.md): preferências por tipo + horário de silêncio e
 * registro do aparelho para push, atrás do guard de sessão do
 * paciente (pendências do primeiro acesso e atendimento encerrado
 * já barrados lá). Atendimento pausado não bloqueia: os avisos são
 * do paciente, como diário e metas. O token nunca volta na resposta.
 */
export function createNotificacaoPacienteController(
  service: NotificacaoPacienteService,
) {
  return {
    getPreferencias: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const result = await service.getPreferencias(
        requirePacienteSession(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(notificacoesPacienteResponseSchema.parse(result.data));
    },

    salvarPreferencias: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const input = preferenciasNotificacaoPacienteInputSchema.safeParse(
        request.body,
      );
      if (!input.success) {
        return sendErrorReply(
          {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              input.error.issues[0]?.message ??
              "Os dados enviados são inválidos.",
          },
          reply,
          input.error.flatten(),
        );
      }
      const result = await service.salvarPreferencias(
        requirePacienteSession(request),
        input.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(notificacoesPacienteResponseSchema.parse(result.data));
    },

    registrarDispositivo: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const input = registrarDispositivoPacienteInputSchema.safeParse(
        request.body,
      );
      if (!input.success) {
        return sendErrorReply(
          {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              input.error.issues[0]?.message ??
              "Os dados enviados são inválidos.",
          },
          reply,
          input.error.flatten(),
        );
      }
      const result = await service.registrarDispositivo(
        requirePacienteSession(request),
        input.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(notificacoesPacienteResponseSchema.parse(result.data));
    },

    removerDispositivo: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const input = removerDispositivoPacienteInputSchema.safeParse(
        request.body,
      );
      if (!input.success) {
        return sendErrorReply(
          {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              input.error.issues[0]?.message ??
              "Os dados enviados são inválidos.",
          },
          reply,
          input.error.flatten(),
        );
      }
      const result = await service.removerDispositivo(
        requirePacienteSession(request),
        input.data.token,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(notificacoesPacienteResponseSchema.parse(result.data));
    },
  };
}
