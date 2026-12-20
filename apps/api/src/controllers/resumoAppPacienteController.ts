import type { FastifyReply, FastifyRequest } from "fastify";
import {
  patientIdSchema,
  resumoAppPacienteResponseSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import type { ResumoAppPacienteService } from "../services/resumoAppPacienteService.js";
import { sendErrorReply } from "../utils/errorReply.js";
import { personaAlvoId } from "../utils/personaHeader.js";

/**
 * Resumo rápido do aplicativo do paciente para o modal da listagem
 * (`GET /patients/:id/resumo-app`): diário, metas, saúde e mensagens
 * num relance, somente leitura — não marca mensagem como lida.
 */
export function createResumoAppPacienteController(
  service: ResumoAppPacienteService,
) {
  return {
    getResumo: async (request: FastifyRequest, reply: FastifyReply) => {
      const pacienteId = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!pacienteId.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          pacienteId.error.flatten(),
        );
      }
      const result = await service.getResumo(
        requireSession(request),
        pacienteId.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(
        resumoAppPacienteResponseSchema.parse({ resumo: result.data }),
      );
    },
  };
}
