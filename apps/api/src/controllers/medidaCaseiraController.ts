import type { FastifyReply, FastifyRequest } from "fastify";
import {
  foodIdSchema,
  medidaCaseiraCreateSchema,
  medidaCaseiraIdSchema,
  medidaCaseiraPromoverSchema,
  medidaCaseiraUpdateSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import type { MedidaCaseiraService } from "../services/medidaCaseiraService.js";
import { sendErrorReply } from "../utils/errorReply.js";

/**
 * Medidas caseiras de um alimento: lista utilizável (padrão do sistema
 * + pessoais da dona), cadastro pessoal, edição/arquivamento pela dona
 * ou admin (padrão só admin) e a curadoria do admin (todos os
 * cadastros + "Tornar padrão" por cópia, nas rotas /admin).
 */
export function createMedidaCaseiraController(service: MedidaCaseiraService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const alimentoId = foodIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!alimentoId.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await service.list(
        sessionId,
        alimentoId.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ medidas: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const alimentoId = foodIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = medidaCaseiraCreateSchema.safeParse(request.body);
      if (!alimentoId.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      if (!input.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );
      }
      const result = await service.create(
        sessionId,
        alimentoId.data,
        input.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.status(201).send({ medida: result.data });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = medidaCaseiraIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = medidaCaseiraUpdateSchema.safeParse(request.body);
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      if (!input.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );
      }
      const result = await service.update(
        sessionId,
        id.data,
        input.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ medida: result.data });
    },

    archive: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = medidaCaseiraIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await service.archive(
        sessionId,
        id.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ medida: result.data });
    },

    restore: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = medidaCaseiraIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await service.restore(
        sessionId,
        id.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ medida: result.data });
    },

    /** Curadoria do admin (rota /admin): todos os cadastros. */
    listTodas: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const incluirArquivadas =
        (request.query as { incluirArquivadas?: string })
          .incluirArquivadas === "true";
      const result = await service.listTodas(
        sessionId,
        incluirArquivadas,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ medidas: result.data });
    },

    /** "Tornar padrão" (rota /admin): promove copiando, renomeando se pedido. */
    promover: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = medidaCaseiraIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const input = medidaCaseiraPromoverSchema.safeParse(request.body ?? {});
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      if (!input.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );
      }
      const result = await service.promover(
        sessionId,
        id.data,
        input.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.status(201).send({ medida: result.data });
    },
  };
}
