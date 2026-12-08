import type { FastifyReply, FastifyRequest } from "fastify";
import {
  lancamentoCreateSchema,
  lancamentoIdSchema,
  lancamentoListQuerySchema,
  lancamentoUpdateSchema,
  resumoFinanceiroQuerySchema,
} from "@salgaapp/shared";
import type { FinanceService } from "../services/financeService.js";
import { requireSession } from "../middleware/authenticate.js";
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

      const result = await service.list(sessionId, query.data);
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

      const result = await service.create(sessionId, input.data);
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

      const result = await service.update(sessionId, id.data, input.data);
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ lancamento: result.data });
    },

    remove: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = lancamentoIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      const removed = await service.remove(sessionId, id.data);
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

      const result = await service.summary(sessionId, query.data.mes);
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ resumo: result.data });
    },
  };
}
