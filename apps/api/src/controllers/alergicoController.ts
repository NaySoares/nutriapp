import type { FastifyReply, FastifyRequest } from "fastify";
import { alergicoCreateSchema, alergicoListQuerySchema } from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import type { AlergicoService } from "../services/alergicoService.js";
import type { AlergicoFilters } from "../repositories/alergicoRepository.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createAlergicoController(service: AlergicoService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const filters = toFilter(request.query);
      const result = await service.list(sessionId, filters);

      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const input = alergicoCreateSchema.safeParse(request.body);

      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.create(sessionId, input.data);

      if (!result.success) return sendErrorReply(result, reply);
      return reply.status(201).send({
        alergico: result.data,
        ...(result.jaExistia ? { jaExistia: true } : {}),
      });
    },
  };
}

function toFilter(filters: unknown): AlergicoFilters {
  if (!filters || typeof filters !== "object") return {};
  const parsed = alergicoListQuerySchema.safeParse(filters);
  if (!parsed.success) return {};
  return {
    ...(parsed.data.q ? { q: parsed.data.q } : {}),
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
  };
}
