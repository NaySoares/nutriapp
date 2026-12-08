import type { FastifyReply, FastifyRequest } from "fastify";
import { auditListQuerySchema } from "@salgaapp/shared";
import type { AuditService } from "../services/auditService.js";

export function createAuditController(service: AuditService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = auditListQuerySchema.safeParse(request.query);
      if (!input.success) {
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Os dados enviados são inválidos.",
          detalhes: input.error.flatten(),
        });
      }

      // `de`/`ate` chegam como AAAA-MM-DD e valem o dia inteiro em UTC.
      const { de, ate, ...rest } = input.data;
      const result = await service.list({
        ...rest,
        ...(de ? { de: new Date(`${de}T00:00:00.000Z`) } : {}),
        ...(ate ? { ate: new Date(`${ate}T23:59:59.999Z`) } : {}),
      });
      return reply.send(result);
    },
  };
}
