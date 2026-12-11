import type { FastifyReply, FastifyRequest } from "fastify";
import { patientIdSchema, prontuarioUpsertSchema } from "@salgaapp/shared";
import type { ProntuarioService } from "../services/prontuarioService.js";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createProntuarioController(service: ProntuarioService) {
  return {
    get: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patient = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!patient.success)
        return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, patient.error.flatten());

      const result = await service.get(sessionId, patient.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ prontuario: result.data });
    },

    upsert: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patient = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = prontuarioUpsertSchema.safeParse(request.body);
      if (!patient.success)
        return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, patient.error.flatten());
      if (!input.success)
        return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.upsert(sessionId, patient.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ prontuario: result.data });
    },
  };
}
