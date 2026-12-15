import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  adminContasApagadasResponseSchema,
  adminContasInativasResponseSchema,
  adminBroadcastCreateSchema,
  adminBroadcastListQuerySchema,
  adminFinanceiroQuerySchema,
  adminFinanceiroResponseSchema,
  adminRelatorioPlataformaQuerySchema,
  adminRelatorioPlataformaResponseSchema,
  adminUsuariosQuerySchema,
  atualizarPapelInputSchema,
  bloquearUsuarioInputSchema,
  cancelarAssinaturaInputSchema,
  concederVipInputSchema,
  desbloquearUsuarioInputSchema,
  emailBroadcastCreateResponseSchema,
  emailBroadcastCreateSchema,
  emailBroadcastListQuerySchema,
  personaInputSchema,
  personaResponseSchema,
  resetarSenhaResponseSchema,
  revogarVipInputSchema,
  senhaPadraoResponseSchema,
  senhaPadraoUpdateSchema,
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

    // Contas apagadas pelo usuário (soft-delete), com dias desde a
    // exclusão. Só conferência — sem exclusão permanente.
    listarContasApagadas: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.listarContasApagadas(requireSession(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(adminContasApagadasResponseSchema.parse(result.data));
    },

    // Contas inativas: sem login há pelo menos 10 dias, contando os
    // dias (cadastro como referência de quem nunca logou).
    listarContasInativas: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.listarContasInativas(requireSession(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(adminContasInativasResponseSchema.parse(result.data));
    },

    metrics: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.metrics(requireSession(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    // Financeiro da plataforma: receita de assinaturas e cobranças de
    // todos os nutricionistas no mês (ver docs/decisoes.md).
    financeiroAdmin: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = adminFinanceiroQuerySchema.safeParse(request.query);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.financeiroAdmin(
        requireSession(request),
        input.data
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(
        adminFinanceiroResponseSchema.parse(result.data)
      );
    },

    // Relatórios da plataforma: cadastros, atendimentos, medições,
    // planos e receita de assinaturas no período (ver docs/decisoes.md).
    relatorioPlataforma: async (
      request: FastifyRequest,
      reply: FastifyReply
    ) => {
      const input = adminRelatorioPlataformaQuerySchema.safeParse(
        request.query
      );
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.relatorioPlataforma(
        requireSession(request),
        input.data
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(
        adminRelatorioPlataformaResponseSchema.parse(result.data)
      );
    },

    // Cancelar assinatura: ação independente do bloqueio, com motivo
    // obrigatório (ver docs/decisoes.md).
    cancelarAssinatura: async (request: FastifyRequest, reply: FastifyReply) => {
      const params = usuarioIdSchema.safeParse(request.params);
      if (!params.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const input = cancelarAssinaturaInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.cancelarAssinatura(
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

    // Conceder VIP: acesso como plano pago, sem cobrança, com motivo
    // obrigatório (ver docs/decisoes.md).
    concederVip: async (request: FastifyRequest, reply: FastifyReply) => {
      const params = usuarioIdSchema.safeParse(request.params);
      if (!params.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const input = concederVipInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.concederVip(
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

    // Revogar VIP: o acesso VIP termina e a assinatura fica cancelada,
    // com motivo obrigatório (ver docs/decisoes.md).
    revogarVip: async (request: FastifyRequest, reply: FastifyReply) => {
      const params = usuarioIdSchema.safeParse(request.params);
      if (!params.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const input = revogarVipInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.revogarVip(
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

    // Bloquear usuário: ação independente do cancelamento, com motivo
    // obrigatório (ver docs/decisoes.md).
    bloquearUsuario: async (request: FastifyRequest, reply: FastifyReply) => {
      const params = usuarioIdSchema.safeParse(request.params);
      if (!params.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const input = bloquearUsuarioInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.bloquearUsuario(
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

    // Desbloquear usuário: reverte o bloqueio, com motivo obrigatório.
    desbloquearUsuario: async (request: FastifyRequest, reply: FastifyReply) => {
      const params = usuarioIdSchema.safeParse(request.params);
      if (!params.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const input = desbloquearUsuarioInputSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }

      const result = await service.desbloquearUsuario(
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

    // Central de notificações: excluir um aviso enviado por este admin.
    // Apaga o lote inteiro (todas as cópias nos sinos); notificações
    // automáticas do motor de eventos não entram.
    removerAviso: async (request: FastifyRequest, reply: FastifyReply) => {
      const params = usuarioIdSchema.safeParse(request.params);
      if (!params.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await notificacoes.removerAviso(
        requireSession(request),
        params.data.id
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ aviso: result.data });
    },

    // E-mail do admin: só o status de configuração do envio (SES).
    emailStatus: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.emailStatus(requireSession(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    // E-mail do admin: envia para todos os nutricionistas ativos ou
    // para um só (destino, igual ao aviso) e devolve o registro.
    criarBroadcastEmail: async (
      request: FastifyRequest,
      reply: FastifyReply
    ) => {
      const input = emailBroadcastCreateSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }
      const result = await service.criarBroadcastEmail(
        requireSession(request),
        input.data
      );
      if (!result.success) {
        return sendErrorReply(
          result,
          reply,
          result.mensagem ? { erro: result.mensagem } : undefined
        );
      }
      return reply.send(
        emailBroadcastCreateResponseSchema.parse(result.data)
      );
    },

    // E-mails enviados pelo admin (broadcast e individual).
    listarBroadcastsEmail: async (
      request: FastifyRequest,
      reply: FastifyReply
    ) => {
      const input = emailBroadcastListQuerySchema.safeParse(request.query);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }
      const result = await service.listarBroadcastsEmail(
        requireSession(request),
        input.data.page,
        input.data.pageSize
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    // Senha padrão do sistema: lida e alterada só pelo admin (ver
    // docs/decisoes.md). A senha viaja em texto claro porque o admin
    // precisa vê-la e o reset a usa como senha nova.
    getSenhaPadrao: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.getSenhaPadrao(requireSession(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(senhaPadraoResponseSchema.parse(result.data));
    },

    atualizarSenhaPadrao: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = senhaPadraoUpdateSchema.safeParse(request.body);
      if (!input.success) {
        return validacaoInvalida(reply, input.error.flatten());
      }
      const result = await service.atualizarSenhaPadrao(
        requireSession(request),
        input.data
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(senhaPadraoResponseSchema.parse(result.data));
    },

    // Reset de senha: volta a senha do usuário para a senha padrão e
    // marca a troca obrigatória no próximo login.
    resetarSenha: async (request: FastifyRequest, reply: FastifyReply) => {
      const params = usuarioIdSchema.safeParse(request.params);
      if (!params.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await service.resetarSenha(
        requireSession(request),
        params.data.id
      );
      if (!result.success) {
        return sendErrorReply(
          result,
          reply,
          result.mensagem ? { erro: result.mensagem } : undefined
        );
      }
      return reply.send(resetarSenhaResponseSchema.parse(result.data));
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
