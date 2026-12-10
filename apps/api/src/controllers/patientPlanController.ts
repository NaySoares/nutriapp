import type { FastifyReply, FastifyRequest } from "fastify";
import {
  planoPacienteCreateSchema,
  planoPacienteFiltersSchema,
  planoPacienteIdSchema,
  planoPacienteMealsSchema,
  planoPacienteUpdateSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import type { PatientPlanService } from "../services/patientPlanService.js";
import type { PlanoPacienteFilters } from "../repositories/patientPlanRepository.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createPatientPlanController(service: PatientPlanService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const pacienteId = planoPacienteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!pacienteId.success) return sendErrorReply({ success: false, reason: "PATIENT_NOT_FOUND" }, reply);

      const filters = toFilter(request.query);
      const result = await service.list(sessionId, pacienteId.data, filters, personaAlvoId(request));

      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ planos: result.data });
    },

    get: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoPacienteIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.get(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ plano: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const pacienteId = planoPacienteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = planoPacienteCreateSchema.safeParse(request.body);

      if (!pacienteId.success) return sendErrorReply({ success: false, reason: "PATIENT_NOT_FOUND" }, reply);
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.create(sessionId, pacienteId.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ plano: result.data });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoPacienteIdSchema.safeParse((request.params as { id?: string }).id);
      const input = planoPacienteUpdateSchema.safeParse(request.body);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.update(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ plano: result.data });
    },

    remove: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoPacienteIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.remove(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ status: "ok" });
    },

    duplicate: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoPacienteIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.duplicate(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ plano: result.data });
    },

    replaceMeals: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoPacienteIdSchema.safeParse((request.params as { id?: string }).id);
      const input = planoPacienteMealsSchema.safeParse(request.body);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.replaceMeals(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ plano: result.data });
    },

    summary: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoPacienteIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.summary(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ resumo: result.data });
    },
  };
}

function toFilter(filters: unknown): PlanoPacienteFilters {
  const parsed = planoPacienteFiltersSchema.safeParse(filters ?? {});
  if (!parsed.success) return {};
  const { q, page, pageSize } = parsed.data;
  return {
    ...(q ? { q } : {}),
    ...(page !== undefined ? { page } : {}),
    ...(pageSize !== undefined ? { pageSize } : {}),
  };
}
