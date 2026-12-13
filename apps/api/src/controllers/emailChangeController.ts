import type { FastifyReply, FastifyRequest } from "fastify";
import { emailChangeConfirmSchema, emailChangeRequestSchema } from "@salgaapp/shared";
import type { EmailChangeService } from "../services/emailChangeService.js";
import { requireSession } from "../middleware/authenticate.js";
import { bloquearEmPersona } from "../utils/personaHeader.js";

export function createEmailChangeController(service: EmailChangeService) {
  return {
    /**
     * POST /me/email/change-request (autenticado): pede a troca e envia
     * o link de confirmação para o endereço novo. O e-mail da conta não
     * muda aqui — só depois da confirmação.
     */
    request: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      // Bloqueado em modo persona (ver docs/decisoes.md): o admin nunca
      // troca o e-mail do nutricionista-alvo.
      if (bloquearEmPersona(request, reply)) return;
      const input = emailChangeRequestSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem: "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });
      const result = await service.requestEmailChange(sessionId, input.data.novoEmail);
      if (result === null) {
        return reply.status(401).send({ codigo: "NAO_AUTENTICADO", mensagem: "É necessário estar autenticado." });
      }
      if (!result.ok && result.motivo === "MESMO_EMAIL") {
        return reply.status(400).send({
          codigo: "EMAIL_IGUAL_ATUAL",
          mensagem: "O novo e-mail é igual ao atual.",
        });
      }
      if (!result.ok && result.motivo === "EMAIL_JA_CADASTRADO") {
        return reply.status(409).send({
          codigo: "EMAIL_JA_CADASTRADO",
          mensagem: "Já existe uma conta com este e-mail.",
        });
      }
      return reply.send({
        status: "ok",
        mensagem: "Enviamos um e-mail de confirmação para o novo endereço. A troca só vale depois da confirmação.",
      });
    },

    /**
     * POST /me/email/confirm (público, como o reset de senha): o token
     * do link é a credencial — confirma a troca e devolve o novo e-mail.
     */
    confirm: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = emailChangeConfirmSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem: "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });
      const result = await service.confirmEmailChange(input.data.token);
      if (!result) {
        return reply.status(400).send({ codigo: "TOKEN_INVALIDO", mensagem: "O link é inválido ou expirou." });
      }
      return reply.send({ status: "ok", email: result.email });
    },
  };
}
