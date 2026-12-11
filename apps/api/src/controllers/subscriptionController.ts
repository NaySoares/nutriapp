import type { FastifyReply, FastifyRequest } from "fastify";
import { checkoutInputSchema } from "@salgaapp/shared";
import type { SubscriptionService } from "../services/subscriptionService.js";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId, bloquearEmPersona } from "../utils/personaHeader.js";
import { sendErrorReply } from "../utils/errorReply.js";

export function createSubscriptionController(service: SubscriptionService) {
  return {
    get: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const result = await service.getSubscription(sessionId, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    checkout: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      // Bloqueado em modo persona (ver docs/decisoes.md): o admin nunca
      // movimenta dinheiro na assinatura do nutricionista-alvo.
      if (bloquearEmPersona(request, reply)) return;
      const input = checkoutInputSchema.safeParse(request.body);
      if (!input.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );
      }
      const result = await service.createCheckout(sessionId, input.data.planoId);
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    portal: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      if (bloquearEmPersona(request, reply)) return;
      const result = await service.createPortal(sessionId);
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    /**
     * Webhook do Stripe (rota pública, sem sessão). O corpo bruto é
     * capturado pelo parser de JSON do app (ver `app.ts`) para a
     * verificação da assinatura HMAC — sem ele, qualquer um poderia
     * forjar eventos.
     */
    webhook: async (request: FastifyRequest, reply: FastifyReply) => {
      const rawBody = (request as FastifyRequest & { rawBody?: string })
        .rawBody;
      const signature = request.headers["stripe-signature"];
      if (rawBody === undefined) {
        return reply.status(400).send({
          codigo: "WEBHOOK_INVALIDO",
          mensagem: "O webhook não trouxe o corpo da requisição.",
        });
      }
      const result = await service.handleWebhook(
        rawBody,
        typeof signature === "string" ? signature : undefined,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ received: true });
    },
  };
}
