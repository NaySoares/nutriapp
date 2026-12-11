import type { FastifyReply, FastifyRequest } from "fastify";
import {
  planoModeloCreateSchema,
  planoModeloUpdateSchema,
  planoModeloIdSchema,
  planoModeloFiltersSchema,
  aplicarModeloSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import type { PlanService } from "../services/planService.js";
import type { PlanoModeloFilters } from "../repositories/planRepository.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createPlanController(service: PlanService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const filters = toFilter(request.query);
      const result = await service.list(sessionId, filters, personaAlvoId(request));

      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ modelos: result.data });
    },

    get: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoModeloIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.get(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ modelo: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const input = planoModeloCreateSchema.safeParse(request.body);

      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.create(sessionId, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ modelo: result.data });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoModeloIdSchema.safeParse((request.params as { id?: string }).id);
      const input = planoModeloUpdateSchema.safeParse(request.body);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.update(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ modelo: result.data });
    },

    remove: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoModeloIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.remove(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ status: "ok" });
    },

    duplicate: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoModeloIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.duplicate(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ modelo: result.data });
    },

    aplicar: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoModeloIdSchema.safeParse((request.params as { id?: string }).id);
      const input = aplicarModeloSchema.safeParse(request.body);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.aplicar(sessionId, id.data, input.data.pacienteId, input.data.refeicaoIds, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ plano: result.data });
    },
  };
}

function toFilter(filters: unknown): PlanoModeloFilters {
  const parsed = planoModeloFiltersSchema.safeParse(filters ?? {});
  if (!parsed.success) return {};
  const { q, objetivo, categoria, publicado, page, pageSize } = parsed.data;
  return {
    ...(q ? { q } : {}),
    ...(objetivo ? { objetivo } : {}),
    ...(categoria ? { categoria } : {}),
    ...(publicado !== undefined ? { publicado: publicado === "true" } : {}),
    ...(page !== undefined ? { page } : {}),
    ...(pageSize !== undefined ? { pageSize } : {}),
  };
}
