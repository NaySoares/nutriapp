import type { FastifyReply, FastifyRequest } from "fastify";
import {
  metaPacienteIdSchema,
  metasConjuntoInputSchema,
  metasFichaResponseSchema,
  metasPacienteResponseSchema,
  patientIdSchema,
  registroMetaInputSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { requirePacienteSession } from "../middleware/pacienteAuth.js";
import type { MetaPacienteService } from "../services/metaPacienteService.js";
import { sendErrorReply } from "../utils/errorReply.js";
import { personaAlvoId } from "../utils/personaHeader.js";

/**
 * Metas do paciente (pacote 6 — ver docs/decisoes.md): conjunto
 * montado pela nutricionista na ficha (sessão web + CSRF + persona) e
 * progresso/anotação do paciente no aplicativo (Bearer próprio,
 * atrás do guard do paciente). Atendimento pausado não bloqueia as
 * rotas do paciente aqui: as metas são dele, como o diário.
 */
export function createMetaPacienteController(service: MetaPacienteService) {
  function pacienteIdDaRota(request: FastifyRequest) {
    return patientIdSchema.safeParse(
      (request.params as { id?: string }).id,
    );
  }

  return {
    getFicha: async (request: FastifyRequest, reply: FastifyReply) => {
      const pacienteId = pacienteIdDaRota(request);
      if (!pacienteId.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          pacienteId.error.flatten(),
        );
      }
      const result = await service.getFicha(
        requireSession(request),
        pacienteId.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(metasFichaResponseSchema.parse(result.data));
    },

    salvarConjunto: async (request: FastifyRequest, reply: FastifyReply) => {
      const pacienteId = pacienteIdDaRota(request);
      if (!pacienteId.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          pacienteId.error.flatten(),
        );
      }
      const input = metasConjuntoInputSchema.safeParse(request.body);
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
      const result = await service.salvarConjunto(
        requireSession(request),
        pacienteId.data,
        input.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(metasFichaResponseSchema.parse(result.data));
    },

    listarDoPaciente: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.listarDoPaciente(
        requirePacienteSession(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(metasPacienteResponseSchema.parse(result.data));
    },

    registrar: async (request: FastifyRequest, reply: FastifyReply) => {
      const metaId = metaPacienteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!metaId.success) {
        return sendErrorReply(
          { success: false, reason: "META_NOT_FOUND" },
          reply,
        );
      }
      const input = registroMetaInputSchema.safeParse(request.body);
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
      const result = await service.registrar(
        requirePacienteSession(request),
        metaId.data,
        input.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(metasPacienteResponseSchema.parse(result.data));
    },

    desfazerRegistro: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const metaId = metaPacienteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!metaId.success) {
        return sendErrorReply(
          { success: false, reason: "META_NOT_FOUND" },
          reply,
        );
      }
      const result = await service.desfazerRegistro(
        requirePacienteSession(request),
        metaId.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(metasPacienteResponseSchema.parse(result.data));
    },
  };
}
