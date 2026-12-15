import type { FastifyReply, FastifyRequest } from "fastify";
import {
  deletarContaInputSchema,
  restaurarContaConsultaInputSchema,
  restaurarContaInputSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import type { AccountService } from "../services/accountService.js";
import { bloquearEmPersona } from "../utils/personaHeader.js";
import { clearAuthCookies } from "./authController.js";

function validacaoInvalida(reply: FastifyReply, detalhes: unknown) {
  return reply.status(400).send({
    codigo: "VALIDACAO_INVALIDA",
    mensagem: "Os dados enviados são inválidos.",
    detalhes,
  });
}

/**
 * Deletar/restaurar conta (ver docs/decisoes.md). Deletar é rota
 * privada (sessão + CSRF) e bloqueada em persona: o admin nunca
 * deleta a conta do alvo. Consulta/confirmação da restauração são
 * públicas, como o reset de senha — o token do link enviado ao
 * e-mail da conta deletada é a credencial.
 */
export function createAccountController(service: AccountService) {
  return {
    deletarConta: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return reply;
      const input = deletarContaInputSchema.safeParse(request.body);
      if (!input.success) return validacaoInvalida(reply, input.error.flatten());

      const result = await service.deletarConta(
        requireSession(request),
        input.data,
      );
      if (!result.success) {
        if (result.reason === "SENHA_INCORRETA") {
          return reply.status(400).send({
            codigo: "SENHA_ATUAL_INVALIDA",
            mensagem: "A senha atual está incorreta.",
          });
        }
        if (result.reason === "GATEWAY_ERRO") {
          return reply.status(502).send({
            codigo: "GATEWAY_ERRO",
            mensagem:
              result.mensagem ??
              "Não foi possível cancelar a renovação da assinatura agora. Tente novamente mais tarde.",
          });
        }
        if (result.reason === "INVALID_INPUT") {
          return reply.status(400).send({
            codigo: "DADOS_INVALIDOS",
            mensagem: result.mensagem ?? "Os dados enviados são inválidos.",
          });
        }
        return reply.status(401).send({
          codigo: "NAO_AUTENTICADO",
          mensagem: "É necessário estar autenticado.",
        });
      }

      // Conta deletada: as sessões já foram revogadas no servidor;
      // limpa os cookies para o navegador não ficar com sessão morta.
      clearAuthCookies(request, reply);
      return reply.send(result.data);
    },

    consultarRestauracao: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const input = restaurarContaConsultaInputSchema.safeParse(request.body);
      if (!input.success) return validacaoInvalida(reply, input.error.flatten());
      const result = await service.consultarRestauracao(input.data.token);
      if (!result.success) {
        return reply.status(400).send({
          codigo: "TOKEN_INVALIDO",
          mensagem: "O link de restauração é inválido ou expirou.",
        });
      }
      return reply.send(result.data);
    },

    confirmarRestauracao: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const input = restaurarContaInputSchema.safeParse(request.body);
      if (!input.success) return validacaoInvalida(reply, input.error.flatten());
      const result = await service.confirmarRestauracao(input.data);
      if (!result.success) {
        return reply.status(400).send({
          codigo: "TOKEN_INVALIDO",
          mensagem: "O link de restauração é inválido ou expirou.",
        });
      }
      return reply.send(result.data);
    },
  };
}
