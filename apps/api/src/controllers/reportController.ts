import type { FastifyReply, FastifyRequest } from "fastify";
import {
  patientIdSchema,
  relatorioPeriodoQuerySchema,
} from "@salgaapp/shared";
import type { ReportService } from "../services/reportService.js";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createReportController(service: ReportService) {
  return {
    overview: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const query = relatorioPeriodoQuerySchema.safeParse(request.query);
      if (!query.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          query.error.flatten(),
        );

      const result = await service.overview(
        sessionId,
        query.data.inicio,
        query.data.fim,
        personaAlvoId(request)
      );
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ relatorio: result.data });
    },

    clinicalEvolution: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const sessionId = requireSession(request);
      const query = relatorioPeriodoQuerySchema.safeParse(request.query);
      if (!query.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          query.error.flatten(),
        );

      const result = await service.clinicalEvolution(
        sessionId,
        query.data.inicio,
        query.data.fim,
        personaAlvoId(request)
      );
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ evolucao: result.data });
    },

    patientReport: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patientId = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!patientId.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          patientId.error.flatten(),
        );

      const query = relatorioPeriodoQuerySchema.safeParse(request.query);
      if (!query.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          query.error.flatten(),
        );

      const result = await service.patientReport(
        sessionId,
        patientId.data,
        query.data.inicio,
        query.data.fim,
        personaAlvoId(request)
      );
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ relatorio: result.data });
    },

    clinicalProfile: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const sessionId = requireSession(request);

      const result = await service.clinicalProfile(sessionId, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ perfil: result.data });
    },
  };
}
