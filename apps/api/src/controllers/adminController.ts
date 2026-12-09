import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  adminUsuariosQuerySchema,
  atualizarPapelInputSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { sendErrorReply } from "../utils/errorReply.js";
import type { AdminService } from "../services/adminService.js";

const usuarioIdSchema = z.object({ id: z.string().uuid() });

function validacaoInvalida(reply: FastifyReply, detalhes: unknown) {
  return reply.status(400).send({
    codigo: "VALIDACAO_INVALIDA",
    mensagem: "Os dados enviados são inválidos.",
    detalhes,
  });
}

export function createAdminController(service: AdminService) {
  return {
    listUsers: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = adminUsuariosQuerySchema.safeParse(request.query);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.listUsers(
        requireSession(request),
        input.data
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    updateRole: async (request: FastifyRequest, reply: FastifyReply) => {
      const params = usuarioIdSchema.safeParse(request.params);
      if (!params.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const input = atualizarPapelInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.updateRole(
        requireSession(request),
        params.data.id,
        input.data
      );
      if (!result.success) {
        return sendErrorReply(
          result,
          reply,
          result.mensagem ? { erro: result.mensagem } : undefined
        );
      }
      return reply.send(result.data);
    },

    metrics: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.metrics(requireSession(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },
  };
}
