import type { FastifyReply, FastifyRequest } from "fastify";
import { nutritionistUpdateSchema, settingsSchema } from "@salgaapp/shared";
import type { ProfileService } from "../services/profileService.js";
import { requireSession } from "../middleware/authenticate.js";

export function createProfileController(service: ProfileService) {
  return {
    get: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const profile = await service.getProfile(sessionId);
      if (!profile) return reply.status(404).send({ codigo: "NAO_ENCONTRADO", mensagem: "Perfil não encontrado." });

      return reply.send({ nutricionista: profile });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const input = nutritionistUpdateSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem: "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });

      const profile = await service.updateProfile(sessionId, input.data);
      if (!profile) return unauthorized(reply);

      return reply.send({ nutricionista: profile });
    },

    getSettings: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const settings = await service.getSettings(sessionId);
      if (!settings) return unauthorized(reply);
      return reply.send({ configuracoes: settings });
    },

    updateSettings: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const input = settingsSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem: "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });
      const settings = await service.updateSettings(sessionId, input.data);
      if (!settings) return unauthorized(reply);
      return reply.send({ configuracoes: settings });
    }
  };
}


function unauthorized(reply: FastifyReply) {
  return reply.status(401).send({ codigo: "NAO_AUTENTICADO", mensagem: "É necessário estar autenticado." });
}
