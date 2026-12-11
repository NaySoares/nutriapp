import type { FastifyReply, FastifyRequest } from "fastify";
import { AppointmentCreateInput, appointmentIdSchema, appointmentUpdateSchema } from "@salgaapp/shared";
import type { AppointmentService } from "../services/appointmentService.js";
import { requireSession } from "../middleware/authenticate.js";
import { sendErrorReply } from "../utils/errorReply.js";
import { personaAlvoId } from "../utils/personaHeader.js";

export function createAppointmentController(service: AppointmentService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const result = await service.list(sessionId, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ agendamentos: result.data });
    },

    // Próxima consulta futura válida de um paciente (aviso de agendamento
    // duplicado no formulário de agendamento): null quando não há nenhuma.
    upcomingByPatient: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const patientId = appointmentIdSchema.safeParse((request.params as { pacienteId?: string }).pacienteId);

      if (!patientId.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.findUpcomingByPatient(sessionId, patientId.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ proximo: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const patientName = (request.body as { paciente?: string }).paciente;

      if (!patientName) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply);

      const input = AppointmentCreateInput.safeParse(request.body);

      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.create(sessionId, input.data, personaAlvoId(request));

      if (!result.success) {
        return sendErrorReply(result, reply);
      }

      return reply.status(201).send({ agendamento: result.data });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = appointmentIdSchema.safeParse((request.params as { id?: string }).id);
      const input = appointmentUpdateSchema.safeParse(request.body);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.update(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({
        agendamento: result.data,
        ...(result.lancamento ? { lancamento: result.lancamento } : {}),
      });
    },

    remove: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = appointmentIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      const result = await service.remove(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ status: "ok" });
    }
  };
}