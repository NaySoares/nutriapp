import type { FastifyReply, FastifyRequest } from "fastify";
import { changePasswordSchema, nutritionistUpdateSchema, settingsUpdateSchema } from "@salgaapp/shared";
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
      // Parcial: o cliente manda só o que mudou (antes validava com o schema
      // completo e exigia todos os campos).
      const input = settingsUpdateSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem: "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });
      const settings = await service.updateSettings(sessionId, input.data);
      if (!settings) return unauthorized(reply);
      return reply.send({ configuracoes: settings });
    },

    changePassword: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const input = changePasswordSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem: "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });
      const changed = await service.changePassword(sessionId, input.data);
      if (changed === null) return unauthorized(reply);
      if (!changed) return reply.status(400).send({
        codigo: "SENHA_ATUAL_INVALIDA",
        mensagem: "A senha atual está incorreta.",
      });
      return reply.send({ status: "ok" });
    }
  };
}


function unauthorized(reply: FastifyReply) {
  return reply.status(401).send({ codigo: "NAO_AUTENTICADO", mensagem: "É necessário estar autenticado." });
}
