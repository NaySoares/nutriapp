import type { FastifyReply, FastifyRequest } from "fastify";
import {
  notificationIdSchema,
  notificationListQuerySchema,
} from "@salgaapp/shared";
import type { createNotificationService } from "../services/notificationService.js";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import { sendErrorReply } from "../utils/errorReply.js";

const UNAUTHORIZED = { success: false, reason: "UNAUTHORIZED" } as const;

export function createNotificationController(
  service: ReturnType<typeof createNotificationService>
) {
  return {
    async list(request: FastifyRequest, reply: FastifyReply) {
      const sessionId = requireSession(request);
      if (!sessionId) return sendErrorReply(UNAUTHORIZED, reply);
      const query = notificationListQuerySchema.safeParse(request.query);
      if (!query.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          query.error.flatten()
        );
      }
      const result = await service.list(sessionId, query.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ notificacoes: result.data });
    },

    async markAsRead(request: FastifyRequest, reply: FastifyReply) {
      const sessionId = requireSession(request);
      if (!sessionId) return sendErrorReply(UNAUTHORIZED, reply);
      const id = notificationIdSchema.safeParse(
        (request.params as { id: string }).id
      );
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await service.markAsRead(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ notificacao: result.data });
    },

    async markAllAsRead(request: FastifyRequest, reply: FastifyReply) {
      const sessionId = requireSession(request);
      if (!sessionId) return sendErrorReply(UNAUTHORIZED, reply);
      const result = await service.markAllAsRead(sessionId, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ atualizadas: result.data.atualizadas });
    },

    async remove(request: FastifyRequest, reply: FastifyReply) {
      const sessionId = requireSession(request);
      if (!sessionId) return sendErrorReply(UNAUTHORIZED, reply);
      const id = notificationIdSchema.safeParse(
        (request.params as { id: string }).id
      );
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await service.remove(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ status: "ok" });
    },

    // "Limpar lidas" do sino: apaga em lote só as notificações já lidas
    // do dono. As não lidas nunca são apagadas.
    async clearRead(request: FastifyRequest, reply: FastifyReply) {
      const sessionId = requireSession(request);
      if (!sessionId) return sendErrorReply(UNAUTHORIZED, reply);
      const result = await service.limparLidas(sessionId, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },
  };
}
