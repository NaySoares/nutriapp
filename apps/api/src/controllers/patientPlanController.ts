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

    /**
     * Envia o PDF do plano ao e-mail cadastrado do paciente. Recebe
     * multipart/form-data com `arquivo` (o PDF gerado no front, até
     * 5 MB). O arquivo é consumido DENTRO do loop de parts — guardar
     * o stream para depois trava o parser (lição do upload de logo).
     */
    enviarEmail: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = planoPacienteIdSchema.safeParse((request.params as { id?: string }).id);
      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      let file: { filename: string; body: Buffer } | null = null;
      try {
        for await (const part of request.parts()) {
          if (part.type !== "file") continue;
          const body = await part.toBuffer();
          file = { filename: part.filename, body };
        }
      } catch (error) {
        const code = (error as { code?: unknown } | null)?.code;
        if (code === "FST_REQ_FILE_TOO_LARGE" || code === "FST_FILES_LIMIT") {
          return reply.status(400).send({
            codigo: "VALIDACAO_INVALIDA",
            mensagem: "O PDF do plano deve ter no máximo 5 MB.",
          });
        }
        request.log.error({ err: error }, "Falha ao ler o PDF do plano para envio");
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Não foi possível ler o arquivo enviado. Tente novamente.",
        });
      }
      if (!file || file.body.length === 0) {
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Envie o PDF do plano alimentar.",
        });
      }
      // Magic bytes: o anexo precisa ser PDF de verdade, não um
      // arquivo renomeado.
      if (!file.body.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "O arquivo do plano deve ser um PDF válido.",
        });
      }

      const result = await service.enviarEmail(
        sessionId,
        id.data,
        file.body,
        file.filename || "plano-alimentar.pdf",
        personaAlvoId(request),
      );
      if (!result.success) {
        if (result.reason === "FALHA_ENVIO_EMAIL") {
          request.log.error(
            { err: result.erro },
            "Falha ao enviar o plano alimentar por e-mail",
          );
        }
        return sendErrorReply(result, reply);
      }
      return reply.send({ status: "ok", destinatario: result.data.destinatario });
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
