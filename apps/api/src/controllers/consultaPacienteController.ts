import type { FastifyReply, FastifyRequest } from "fastify";
import {
  consultaPacienteIdSchema,
  consultaPacienteResponseSchema,
  consultasPacienteResponseSchema,
  horariosConsultaPacienteQuerySchema,
  horariosConsultaPacienteResponseSchema,
  marcarConsultaPacienteInputSchema,
  remarcarConsultaPacienteInputSchema,
} from "@salgaapp/shared";
import { requirePacienteSession } from "../middleware/pacienteAuth.js";
import type { ConsultaPacienteService } from "../services/consultaPacienteService.js";
import { sendErrorReply } from "../utils/errorReply.js";

/**
 * Consultas do paciente no aplicativo (pacote 8 — ver
 * docs/decisoes.md): histórico e próximas, horários livres do
 * expediente dela, marcar, remarcar e cancelar com prazo. Bearer do
 * paciente, atrás do guard do paciente; marcar e remarcar ligam
 * ainda o guard de permissão `marcarConsulta` nas rotas
 * (atendimento pausado pausa as duas) — listar, ver horários e
 * cancelar não, porque as já marcadas e o histórico continuam e
 * cancelar continua permitido na pausa.
 */
export function createConsultaPacienteController(
  service: ConsultaPacienteService,
) {
  function consultaIdDaRota(request: FastifyRequest) {
    return consultaPacienteIdSchema.safeParse(
      (request.params as { id?: string }).id,
    );
  }

  return {
    listar: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.listar(requirePacienteSession(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(consultasPacienteResponseSchema.parse(result.data));
    },

    horarios: async (request: FastifyRequest, reply: FastifyReply) => {
      const query = horariosConsultaPacienteQuerySchema.safeParse(
        request.query,
      );
      if (!query.success) {
        return sendErrorReply(
          {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              query.error.issues[0]?.message ??
              "Os dados enviados são inválidos.",
          },
          reply,
          query.error.flatten(),
        );
      }
      const result = await service.horarios(
        requirePacienteSession(request),
        query.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(
        horariosConsultaPacienteResponseSchema.parse(result.data),
      );
    },

    marcar: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = marcarConsultaPacienteInputSchema.safeParse(request.body);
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
      const result = await service.marcar(
        requirePacienteSession(request),
        input.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply
        .status(201)
        .send(consultaPacienteResponseSchema.parse(result.data));
    },

    remarcar: async (request: FastifyRequest, reply: FastifyReply) => {
      const consultaId = consultaIdDaRota(request);
      if (!consultaId.success) {
        return sendErrorReply(
          { success: false, reason: "CONSULTA_PACIENTE_NOT_FOUND" },
          reply,
        );
      }
      const input = remarcarConsultaPacienteInputSchema.safeParse(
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
      const result = await service.remarcar(
        requirePacienteSession(request),
        consultaId.data,
        input.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(consultaPacienteResponseSchema.parse(result.data));
    },

    cancelar: async (request: FastifyRequest, reply: FastifyReply) => {
      const consultaId = consultaIdDaRota(request);
      if (!consultaId.success) {
        return sendErrorReply(
          { success: false, reason: "CONSULTA_PACIENTE_NOT_FOUND" },
          reply,
        );
      }
      const result = await service.cancelar(
        requirePacienteSession(request),
        consultaId.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(consultaPacienteResponseSchema.parse(result.data));
    },
  };
}
