import type { FastifyReply, FastifyRequest } from "fastify";
import {
  checkoutInputSchema,
  metodoPagamentoInputSchema,
} from "@salgaapp/shared";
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
      const result = await service.createCheckout(
        sessionId,
        input.data.planoId,
        input.data.confirmarInicioImediato ?? false,
        input.data.metodo ?? "pix",
      );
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
     * Troca a forma de pagamento da próxima cobrança (cartão, Pix ou boleto).
     * Bloqueado em modo persona, como checkout e portal: o admin nunca
     * movimenta dinheiro na assinatura do nutricionista-alvo.
     */
    metodoPagamento: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      if (bloquearEmPersona(request, reply)) return;
      const input = metodoPagamentoInputSchema.safeParse(request.body);
      if (!input.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          input.error.flatten(),
        );
      }
      const result = await service.updatePaymentMethod(
        sessionId,
        input.data.metodo,
      );
      if (!result.success) {
        return sendErrorReply(
          result,
          reply,
          result.mensagem ? { erro: result.mensagem } : undefined,
        );
      }
      return reply.send(result.data);
    },

    /**
     * Cancelamento da renovação pelo próprio nutricionista.
     * Bloqueado em modo persona, como checkout e portal: o admin
     * nunca movimenta a assinatura do nutricionista-alvo — para
     * cancelar a de outra pessoa existe a ação do admin.
     */
    cancelar: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      if (bloquearEmPersona(request, reply)) return;
      const result = await service.cancelarAssinatura(sessionId);
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    /**
     * Webhook do Asaas (rota pública, sem sessão). A autenticação é o
     * token do webhook (`asaas-access-token`, configurado no painel do
     * Asaas) — sem ele, qualquer um poderia forjar eventos. O corpo já
     * vem parseado como JSON; não há HMAC de corpo bruto como no Stripe.
     */
    webhook: async (request: FastifyRequest, reply: FastifyReply) => {
      const token = request.headers["asaas-access-token"];
      const result = await service.handleWebhook(
        request.body,
        typeof token === "string" ? token : undefined,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ received: true });
    },
  };
}
