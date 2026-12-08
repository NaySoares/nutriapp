import type { FastifyReply, FastifyRequest } from "fastify";
import { relatorioPeriodoQuerySchema } from "@salgaapp/shared";
import type { ReportService } from "../services/reportService.js";
import { requireSession } from "../middleware/authenticate.js";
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
      );
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ relatorio: result.data });
    },
  };
}
