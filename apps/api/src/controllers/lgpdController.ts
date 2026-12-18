import type { FastifyReply, FastifyRequest } from "fastify";
import {
  avaliarPedidoLgpdInputSchema,
  consentimentoInputSchema,
  pedidoLgpdInputSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import type { LgpdService } from "../services/lgpdService.js";
import { bloquearEmPersona } from "../utils/personaHeader.js";

function validacaoInvalida(reply: FastifyReply, detalhes: unknown) {
  return reply.status(400).send({
    codigo: "VALIDACAO_INVALIDA",
    mensagem: "Os dados enviados são inválidos.",
    detalhes,
  });
}

function naoAutenticado(reply: FastifyReply) {
  return reply.status(401).send({
    codigo: "NAO_AUTENTICADO",
    mensagem: "É necessário estar autenticado.",
  });
}

/**
 * Consentimento e pedidos LGPD (ver docs/decisoes.md). As rotas do
 * usuário são bloqueadas em persona: consentir e pedir exclusão/
 * exportação são atos de identidade do dono — o admin nunca consente
 * nem pede em nome do alvo. A avaliação é rota de admin.
 */
export function createLgpdController(service: LgpdService) {
  return {
    statusTermos: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return reply;
      const status = await service.statusTermos(requireSession(request));
      if (!status) return naoAutenticado(reply);
      return reply.send(status);
    },

    consentir: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return reply;
      const input = consentimentoInputSchema.safeParse(request.body);
      if (!input.success) return validacaoInvalida(reply, input.error.flatten());

      const result = await service.consentir(
        requireSession(request),
        input.data,
        request.ip,
      );
      if (!result.success) {
        if (result.reason === "INVALID_INPUT") {
          return reply.status(409).send({
            codigo: "TERMO_ATUALIZADO",
            mensagem:
              result.mensagem ??
              "Os termos foram atualizados. Recarregue a página.",
          });
        }
        return naoAutenticado(reply);
      }
      return reply.send(result.data);
    },

    meusPedidos: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return reply;
      const result = await service.meusPedidos(requireSession(request));
      if (!result) return naoAutenticado(reply);
      return reply.send(result);
    },

    criarPedido: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return reply;
      const input = pedidoLgpdInputSchema.safeParse(request.body);
      if (!input.success) return validacaoInvalida(reply, input.error.flatten());

      const result = await service.criarPedido(
        requireSession(request),
        input.data.tipo,
      );
      if (!result.success) {
        if (result.reason === "INVALID_INPUT") {
          return reply.status(400).send({
            codigo: "DADOS_INVALIDOS",
            mensagem: result.mensagem ?? "Os dados enviados são inválidos.",
          });
        }
        return naoAutenticado(reply);
      }
      return reply.status(201).send(result.data);
    },

    listarPedidosAdmin: async (
      _request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      return reply.send(await service.listarPedidosAdmin());
    },

    avaliarPedido: async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      const input = avaliarPedidoLgpdInputSchema.safeParse(request.body);
      if (!input.success) return validacaoInvalida(reply, input.error.flatten());

      const result = await service.avaliarPedido(
        requireSession(request),
        id,
        input.data,
      );
      if (!result.success) {
        if (result.reason === "NAO_ENCONTRADO") {
          return reply.status(404).send({
            codigo: "NAO_ENCONTRADO",
            mensagem: "Pedido não encontrado.",
          });
        }
        if (result.reason === "JA_AVALIADO") {
          return reply.status(409).send({
            codigo: "PEDIDO_JA_AVALIADO",
            mensagem: result.mensagem ?? "Este pedido já foi avaliado.",
          });
        }
        if (result.reason === "GATEWAY_ERRO" || result.reason === "EMAIL_ERRO") {
          return reply.status(502).send({
            codigo: result.reason,
            mensagem:
              result.mensagem ??
              "Não foi possível concluir o pedido agora. Ele continua pendente.",
          });
        }
        if (result.reason === "INVALID_INPUT") {
          return reply.status(400).send({
            codigo: "DADOS_INVALIDOS",
            mensagem: result.mensagem ?? "Os dados enviados são inválidos.",
          });
        }
        return naoAutenticado(reply);
      }
      return reply.send(result.data);
    },
  };
}
