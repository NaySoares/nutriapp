import type { FastifyReply, FastifyRequest } from "fastify";
import {
  despesaRecorrenteCreateSchema,
  despesaRecorrenteIdSchema,
  despesaRecorrenteUpdateSchema,
  evolucaoFinanceiraQuerySchema,
  lancamentoCreateSchema,
  lancamentoIdSchema,
  lancamentoListQuerySchema,
  lancamentoUpdateSchema,
  resumoFinanceiroQuerySchema,
} from "@salgaapp/shared";
import type { FinanceService } from "../services/financeService.js";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createFinanceController(service: FinanceService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const query = lancamentoListQuerySchema.safeParse(request.query);
      if (!query.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          query.error.flatten(),
        );

      const result = await service.list(sessionId, query.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ lancamentos: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const input = lancamentoCreateSchema.safeParse(request.body);
      if (!input.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );

      const result = await service.create(sessionId, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ lancamento: result.data });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = lancamentoIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = lancamentoUpdateSchema.safeParse(request.body);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );

      const result = await service.update(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ lancamento: result.data });
    },

    remove: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = lancamentoIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      const removed = await service.remove(sessionId, id.data, personaAlvoId(request));
      if (!removed.success) return sendErrorReply(removed, reply);

      return reply.send({ status: "ok" });
    },

    summary: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const query = resumoFinanceiroQuerySchema.safeParse(request.query);
      if (!query.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          query.error.flatten(),
        );

      const result = await service.summary(sessionId, query.data.mes, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ resumo: result.data });
    },

    evolution: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const query = evolucaoFinanceiraQuerySchema.safeParse(request.query);
      if (!query.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          query.error.flatten(),
        );

      const result = await service.evolution(sessionId, query.data.meses, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ evolucao: result.data });
    },

    listRecurring: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const result = await service.listRecurring(sessionId, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ recorrencias: result.data });
    },

    createRecurring: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const input = despesaRecorrenteCreateSchema.safeParse(request.body);
      if (!input.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );

      const result = await service.createRecurring(sessionId, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.status(201).send({ recorrencia: result.data });
    },

    updateRecurring: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = despesaRecorrenteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = despesaRecorrenteUpdateSchema.safeParse(request.body);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success)
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );

      const result = await service.updateRecurring(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ recorrencia: result.data });
    },

    removeRecurring: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = despesaRecorrenteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      const removed = await service.removeRecurring(sessionId, id.data, personaAlvoId(request));
      if (!removed.success) return sendErrorReply(removed, reply);

      return reply.send({ status: "ok" });
    },
  };
}
