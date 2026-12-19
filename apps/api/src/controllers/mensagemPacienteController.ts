import type { FastifyReply, FastifyRequest } from "fastify";
import {
  mensagemInputSchema,
  mensagensResponseSchema,
  patientIdSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { requirePacienteSession } from "../middleware/pacienteAuth.js";
import type { MensagemPacienteService } from "../services/mensagemPacienteService.js";
import { sendErrorReply } from "../utils/errorReply.js";
import { personaAlvoId } from "../utils/personaHeader.js";

/**
 * Mensagens paciente–nutricionista (pacote 9 — ver docs/decisoes.md):
 * caixa de correios lida e respondida na ficha (sessão web + CSRF +
 * persona) e no aplicativo (Bearer próprio, atrás do guard do
 * paciente). Enviar mensagem nova do paciente liga o guard de
 * permissão na rota: atendimento pausado recusa o envio com aviso
 * acolhedor, e o histórico continua legível.
 */
export function createMensagemPacienteController(
  service: MensagemPacienteService,
) {
  function pacienteIdDaRota(request: FastifyRequest) {
    return patientIdSchema.safeParse(
      (request.params as { id?: string }).id,
    );
  }

  function textoDoCorpo(request: FastifyRequest) {
    return mensagemInputSchema.safeParse(request.body);
  }

  return {
    listarNaFicha: async (request: FastifyRequest, reply: FastifyReply) => {
      const pacienteId = pacienteIdDaRota(request);
      if (!pacienteId.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          pacienteId.error.flatten(),
        );
      }
      const result = await service.listarNaFicha(
        requireSession(request),
        pacienteId.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(mensagensResponseSchema.parse(result.data));
    },

    responderNaFicha: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const pacienteId = pacienteIdDaRota(request);
      if (!pacienteId.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          pacienteId.error.flatten(),
        );
      }
      const input = textoDoCorpo(request);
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
      const result = await service.responderNaFicha(
        requireSession(request),
        pacienteId.data,
        input.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(mensagensResponseSchema.parse(result.data));
    },

    listarDoPaciente: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const result = await service.listarDoPaciente(
        requirePacienteSession(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(mensagensResponseSchema.parse(result.data));
    },

    enviarDoPaciente: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const input = textoDoCorpo(request);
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
      const result = await service.enviarDoPaciente(
        requirePacienteSession(request),
        input.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(mensagensResponseSchema.parse(result.data));
    },
  };
}
