import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  adminBroadcastCreateSchema,
  adminBroadcastListQuerySchema,
  adminUsuariosQuerySchema,
  atualizarPapelInputSchema,
  personaInputSchema,
  personaResponseSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { sendErrorReply } from "../utils/errorReply.js";
import type { AdminService } from "../services/adminService.js";
import type { createNotificationService } from "../services/notificationService.js";

const usuarioIdSchema = z.object({ id: z.string().uuid() });

function validacaoInvalida(reply: FastifyReply, detalhes: unknown) {
  return reply.status(400).send({
    codigo: "VALIDACAO_INVALIDA",
    mensagem: "Os dados enviados são inválidos.",
    detalhes,
  });
}

export function createAdminController(deps: {
  admin: AdminService;
  notificacoes: ReturnType<typeof createNotificationService>;
}) {
  const { admin: service, notificacoes } = deps;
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

    // Central de notificações: criar aviso para os nutricionistas.
    criarAviso: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = adminBroadcastCreateSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }
      const result = await notificacoes.criarAviso(
        requireSession(request),
        input.data
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ aviso: result.data });
    },

    // Central de notificações: avisos enviados por este admin.
    listarAvisos: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = adminBroadcastListQuerySchema.safeParse(request.query);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }
      const result = await notificacoes.listarAvisos(
        requireSession(request),
        input.data.page,
        input.data.pageSize
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ avisos: result.data });
    },

    // E-mail do admin: só o status de configuração do envio (SES).
    emailStatus: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.emailStatus(requireSession(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    // Modo persona: valida o alvo e registra a entrada em auditoria.
    // O estado do modo vive no cliente (ver docs/decisoes.md).
    iniciarPersona: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = personaInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.iniciarPersona(
        requireSession(request),
        input.data.nutricionistaId
      );
      if (!result.success) {
        return sendErrorReply(
          result,
          reply,
          result.mensagem ? { erro: result.mensagem } : undefined
        );
      }
      return reply.send(personaResponseSchema.parse(result.data));
    },

    // Modo persona: registra a saída em auditoria.
    encerrarPersona: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = personaInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.encerrarPersona(
        requireSession(request),
        input.data.nutricionistaId
      );
      if (!result.success) {
        return sendErrorReply(
          result,
          reply,
          result.mensagem ? { erro: result.mensagem } : undefined
        );
      }
      return reply.send(personaResponseSchema.parse(result.data));
    },
  };
}
