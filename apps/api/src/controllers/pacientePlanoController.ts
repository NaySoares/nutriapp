import type { FastifyReply, FastifyRequest } from "fastify";
import {
  pacienteInicioResponseSchema,
  pacienteListaComprasMarcacaoInputSchema,
  pacienteListaComprasMarcacaoResponseSchema,
  pacienteListaComprasResponseSchema,
  pacientePlanoDetalheResponseSchema,
  pacientePlanoResponseSchema,
  planoPacienteIdSchema,
} from "@salgaapp/shared";
import { requirePacienteSession } from "../middleware/pacienteAuth.js";
import type {
  PacientePlanoResult,
  PacientePlanoService,
} from "../services/pacientePlanoService.js";

/**
 * Início e plano alimentar do paciente no aplicativo (pacote 4):
 * rotas atrás do guard Bearer do paciente (sessão limitada até trocar
 * a senha e consentir; encerrado só perfil/logout). Atendimento
 * pausado não bloqueia nenhuma rota daqui. Respostas validadas com os
 * schemas do shared; plano de outro paciente é 404 genérico.
 */
export function createPacientePlanoController(service: PacientePlanoService) {
  function responder<T>(
    reply: FastifyReply,
    result: PacientePlanoResult<T>,
    schema: { parse: (valor: T) => unknown },
  ) {
    if (!result.success) {
      if (result.reason === "UNAUTHORIZED") {
        return reply.status(401).send({
          codigo: "NAO_AUTENTICADO",
          mensagem: "É necessário estar autenticado.",
        });
      }
      return reply.status(404).send({
        codigo: "NAO_ENCONTRADO",
        mensagem: "Não encontramos o que você procura.",
      });
    }
    return reply.send(schema.parse(result.data));
  }

  return {
    inicio: async (request: FastifyRequest, reply: FastifyReply) =>
      responder(
        reply,
        await service.inicio(requirePacienteSession(request)),
        pacienteInicioResponseSchema,
      ),

    plano: async (request: FastifyRequest, reply: FastifyReply) =>
      responder(
        reply,
        await service.plano(requirePacienteSession(request)),
        pacientePlanoResponseSchema,
      ),

    planoDetalhe: async (request: FastifyRequest, reply: FastifyReply) => {
      const planoId = planoPacienteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!planoId.success) {
        return reply.status(404).send({
          codigo: "NAO_ENCONTRADO",
          mensagem: "Não encontramos o que você procura.",
        });
      }
      return responder(
        reply,
        await service.planoDetalhe(
          requirePacienteSession(request),
          planoId.data,
        ),
        pacientePlanoDetalheResponseSchema,
      );
    },

    listaCompras: async (request: FastifyRequest, reply: FastifyReply) =>
      responder(
        reply,
        await service.listaCompras(requirePacienteSession(request)),
        pacienteListaComprasResponseSchema,
      ),

    marcarItemListaCompras: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const input = pacienteListaComprasMarcacaoInputSchema.safeParse(
        request.body,
      );
      if (!input.success) {
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Os dados enviados são inválidos.",
          detalhes: input.error.flatten(),
        });
      }
      return responder(
        reply,
        await service.marcarItemListaCompras(
          requirePacienteSession(request),
          input.data,
        ),
        pacienteListaComprasMarcacaoResponseSchema,
      );
    },

    limparListaCompras: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const result = await service.limparListaCompras(
        requirePacienteSession(request),
      );
      if (!result.success) {
        return reply.status(401).send({
          codigo: "NAO_AUTENTICADO",
          mensagem: "É necessário estar autenticado.",
        });
      }
      return reply.send(result.data);
    },
  };
}
