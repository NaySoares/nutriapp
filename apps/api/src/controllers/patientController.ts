import type { FastifyReply, FastifyRequest } from "fastify";
import { patientCreateSchema, patientIdSchema, patientListQuerySchema, patientUpdateSchema } from "@salgaapp/shared";
import type { PatientService } from "../services/patientService.js";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createPatientController(service: PatientService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const query = patientListQuerySchema.safeParse(request.query);

      if (!query.success) {
        return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, query.error.flatten());
      }

      const result = await service.list(
        sessionId,
        query.data.incluirArquivados === "true",
        {
          q: query.data.q,
          page: query.data.page,
          pageSize: query.data.pageSize,
        },
        personaAlvoId(request)
      );

      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ pacientes: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const input = patientCreateSchema.safeParse(request.body);
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.create(sessionId, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ paciente: result.data });
    },

    get: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patientId = patientIdSchema.safeParse((request.params as { id?: string }).id);
      if (!patientId.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, patientId.error.flatten());

      const result = await service.get(sessionId, patientId.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ paciente: result.data });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patientId = patientIdSchema.safeParse((request.params as { id?: string }).id);
      const input = patientUpdateSchema.safeParse(request.body);
      if (!patientId.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, patientId.error.flatten());
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.update(sessionId, patientId.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ paciente: result.data });
    },

    archive: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patientId = patientIdSchema.safeParse((request.params as { id?: string }).id);
      if (!patientId.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, patientId.error.flatten());

      const result = await service.archive(sessionId, patientId.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ status: "ok", consultasCanceladas: result.consultasCanceladas });
    },

    restore: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const patientId = patientIdSchema.safeParse((request.params as { id?: string }).id);
      if (!patientId.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, patientId.error.flatten());

      const result = await service.restore(sessionId, patientId.data);
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ paciente: result.data });
    }
  };
}