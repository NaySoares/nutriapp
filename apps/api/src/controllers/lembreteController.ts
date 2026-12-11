import type { FastifyReply, FastifyRequest } from "fastify";
import {
  lembreteCreateSchema,
  lembreteIdSchema,
  lembreteUpdateSchema,
  patientIdSchema,
} from "@salgaapp/shared";
import type { LembreteService } from "../services/lembreteService.js";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createLembreteController(service: LembreteService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patient = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!patient.success)
        return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, patient.error.flatten());

      const result = await service.list(sessionId, patient.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ lembretes: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patient = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = lembreteCreateSchema.safeParse(request.body);
      if (!patient.success)
        return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, patient.error.flatten());
      if (!input.success)
        return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.create(sessionId, patient.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.status(201).send({ lembrete: result.data });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const id = lembreteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = lembreteUpdateSchema.safeParse(request.body);
      if (!id.success)
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success)
        return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.update(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ lembrete: result.data });
    },

    remove: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const id = lembreteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!id.success)
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.remove(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ status: "ok" });
    },
  };
}
