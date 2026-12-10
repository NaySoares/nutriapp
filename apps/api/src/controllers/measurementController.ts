import type { FastifyReply, FastifyRequest } from "fastify";
import {
  measurementCreateSchema,
  measurementIdSchema,
  measurementUpdateSchema,
  patientIdSchema,
} from "@salgaapp/shared";
import type { MeasurementService } from "../services/measurementService.js";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createMeasurementController(service: MeasurementService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patient = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!patient.success)
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.list(sessionId, patient.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ medicoes: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patient = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = measurementCreateSchema.safeParse(request.body);

      if (!patient.success)
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );
      const result = await service.create(sessionId, patient.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.status(201).send({ medicao: result.data });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const id = measurementIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = measurementUpdateSchema.safeParse(request.body);

      if (!id.success)
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );
      const result = await service.update(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ medicao: result.data });
    },

    remove: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const id = measurementIdSchema.safeParse(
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
