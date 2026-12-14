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
  verificarReciboSchema,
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

    /**
     * Emissão do recibo (autenticada): garante o código verificador
     * persistido e devolve o lançamento para gerar o PDF com QR.
     */
    emitirRecibo: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = lancamentoIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

      const result = await service.emitirRecibo(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ lancamento: result.data });
    },

    /**
     * Conferência pública do recibo (sem login, layout R1). O código
     * vai no corpo (não na URL da API, para não cair em log de acesso
     * junto do caminho) e a resposta é sempre `no-store` + `noindex`:
     * nada de cache compartilhado guardando dado de recibo. Código
     * inválido/inexistente/excluído: mesmo 404 genérico.
     */
    verificarReciboPublico: async (request: FastifyRequest, reply: FastifyReply) => {
      reply.header("Cache-Control", "no-store");
      reply.header("X-Robots-Tag", "noindex, nofollow");
      const input = verificarReciboSchema.safeParse(request.body);
      const result = input.success
        ? await service.verificarReciboPublico(input.data.codigo)
        : { success: false as const, reason: "RECIBO_NAO_ENCONTRADO" as const };
      if (!result.success) {
        return reply.status(404).send({
          codigo: "RECIBO_NAO_ENCONTRADO",
          mensagem:
            "Não foi possível conferir este recibo. Confira o código impresso e tente novamente.",
        });
      }
      return reply.send({ recibo: result.data });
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
