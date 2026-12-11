import type { FastifyReply, FastifyRequest } from "fastify";
import { mealIdSchema , TYPE_MEAL, TypeMeal, MealCreateSchema, MealUpdateSchema } from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import { MealService, MealFilters } from "../services/mealService.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createMealController(service: MealService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const filters = toFilter(request.query)
      const result = await service.list(sessionId, filters, personaAlvoId(request));

      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ refeicoes: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const input = MealCreateSchema.safeParse(request.body);

      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.create(sessionId, input.data, personaAlvoId(request));

      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ refeicoes: result.data });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = mealIdSchema.safeParse((request.params as { id?: string }).id);
      const input = MealUpdateSchema.safeParse(request.body);

      if (!id.success) return sendErrorReply({success: false, reason: "NOT_FOUND"}, reply);
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.update(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ refeicoes: result.data });
    },

    remove: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = mealIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({success: false, reason: "NOT_FOUND"}, reply);

      const result = await service.remove(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ status: "ok" });
    },

    archive: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = mealIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.archive(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ refeicoes: result.data });
    },

    restore: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = mealIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.restore(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ refeicoes: result.data });
    },

    duplicate: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = mealIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.duplicate(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ refeicoes: result.data });
    }
  };
}

function toFilter(filters: unknown): MealFilters {
  if (!filters || typeof filters !== "object") return {};
  const f = filters as Record<string, unknown>;
  const result: MealFilters = {};
  if (typeof f.q === "string") result.q = f.q;
  if (typeof f.tipo === "string" && Object.values(TYPE_MEAL).includes(f.tipo as TypeMeal)) result.tipo = f.tipo as TypeMeal;
  if (typeof f.page === "string" && !isNaN(parseInt(f.page))) result.page = parseInt(f.page);
  if (typeof f.pageSize === "string" && !isNaN(parseInt(f.pageSize))) result.pageSize = parseInt(f.pageSize);
  if (f.incluirArquivados === "true") result.incluirArquivados = true;
  return result;
}