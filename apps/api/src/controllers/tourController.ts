import type { FastifyReply, FastifyRequest } from "fastify";
import { requireSession } from "../middleware/authenticate.js";
import type { TourService } from "../services/tourService.js";
import { bloquearEmPersona } from "../utils/personaHeader.js";

function naoAutenticado(reply: FastifyReply) {
  return reply.status(401).send({
    codigo: "NAO_AUTENTICADO",
    mensagem: "É necessário estar autenticado.",
  });
}

/**
 * Tour de boas-vindas (ver docs/decisoes.md). Bloqueado em persona:
 * o "já vi" é do dono da sessão — o admin navegando como o alvo não
 * marca o tour do alvo como visto nem lê o estado dele.
 */
export function createTourController(service: TourService) {
  return {
    status: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return reply;
      const status = await service.status(requireSession(request));
      if (!status) return naoAutenticado(reply);
      return reply.send(status);
    },

    marcarVisto: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return reply;
      const result = await service.marcarVisto(requireSession(request));
      if (!result) return naoAutenticado(reply);
      return reply.send(result);
    },
  };
}
