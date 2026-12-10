import {
  PLANOS_ASSINATURA,
  mapStripeStatus,
  type Assinatura,
  type PlanoAssinatura,
  type PlanoAssinaturaId,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  SubscriptionRepository,
  SubscriptionRow,
} from "../repositories/subscriptionRepository.js";
import type {
  StripeGateway,
  StripeSubscriptionData,
} from "./stripeGateway.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { resolvePersonaOwner } from "./personaService.js";

export type SubscriptionResult<T> =
  | { success: true; data: T }
  | { success: false; reason: string; mensagem?: string };

type SubscriptionServiceDependencies = {
  sessions: SessionRepository;
  subscriptions: SubscriptionRepository;
  gateway: StripeGateway;
  // Opcional: sem ele não dá para validar a persona — um header de
  // persona é rejeitado com PERSONA_INVALIDA (ver personaService.ts).
  nutritionists?: NutritionistRepository;
};

function planosPublicos(): PlanoAssinatura[] {
  return PLANOS_ASSINATURA.map(
    ({ id, nome, descricao, recursos, preco }) => ({
      id,
      nome,
      descricao,
      recursos,
      preco,
    }),
  );
}

function planoPorId(planoId: string | null): PlanoAssinatura | undefined {
  return PLANOS_ASSINATURA.find((plano) => plano.id === planoId);
}

function toAssinatura(
  row: SubscriptionRow | null,
  stripeConfigurado: boolean,
): Assinatura {
  if (!row) {
    return {
      planoId: null,
      planoNome: null,
      status: "sem_plano",
      renovacaoEm: null,
      cancelamentoAgendado: false,
      stripeConfigurado,
    };
  }
  const plano = planoPorId(row.planoId);
  return {
    planoId: plano ? plano.id : null,
    planoNome: plano ? plano.nome : null,
    status: row.status,
    renovacaoEm: row.currentPeriodEnd
      ? row.currentPeriodEnd.toISOString()
      : null,
    cancelamentoAgendado: row.cancelAtPeriodEnd,
    stripeConfigurado,
  };
}

/**
 * Status do Stripe que pode ser gravado em `assinaturas`. Status
 * desconhecido devolve null: sem ele, a sincronização mantém o status
 * gravado em vez de inventar um.
 */
function toStoredStatus(
  status: string,
): "ativa" | "inadimplente" | "cancelada" | "teste" | null {
  const mapped = mapStripeStatus(status);
  return mapped === "sem_plano" ? null : mapped;
}

/**
 * Sincroniza a linha local com a assinatura do Stripe (fonte da verdade
 * do status). Devolve a linha atualizada, ou a linha existente quando o
 * Stripe não responde ou o preço não é um dos nossos — nunca quebra a
 * leitura por falha de sincronização.
 */
async function syncFromStripe(
  deps: SubscriptionServiceDependencies,
  row: SubscriptionRow,
  remote: StripeSubscriptionData | null,
): Promise<SubscriptionRow> {
  if (!remote) return row;
  const planoId = deps.gateway.planIdForPrice(remote.priceId) ?? row.planoId;
  const status = toStoredStatus(remote.status) ?? row.status;
  const mudou =
    planoId !== row.planoId ||
    status !== row.status ||
    remote.currentPeriodEnd?.getTime() !==
      row.currentPeriodEnd?.getTime() ||
    remote.cancelAtPeriodEnd !== row.cancelAtPeriodEnd;
  if (!mudou) return row;
  return deps.subscriptions.upsertByNutritionistId(row.nutricionistaId, {
    stripeCustomerId: remote.customerId,
    stripeSubscriptionId: remote.id,
    planoId: planoId as PlanoAssinaturaId,
    status,
    currentPeriodEnd: remote.currentPeriodEnd,
    cancelAtPeriodEnd: remote.cancelAtPeriodEnd,
  });
}

export function createSubscriptionService({
  sessions,
  subscriptions,
  gateway,
  nutritionists,
}: SubscriptionServiceDependencies) {
  return {
    /**
     * Plano ativo do nutricionista da sessão. Quando o Stripe está
     * configurado e há uma assinatura, o status é atualizado a partir
     * do Stripe (best-effort: falha de rede mantém o dado gravado).
     * Em modo persona, a assinatura do alvo (só leitura — checkout e
     * portal são bloqueados no controller, ver personaHeader.ts).
     */
    async getSubscription(
      sessionId: string,
      personaAlvoId?: string | null,
    ): Promise<
      SubscriptionResult<{ assinatura: Assinatura; planos: PlanoAssinatura[] }>
    > {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const nutritionistId = dono.ownerId;
      let row = await subscriptions.findByNutritionistId(nutritionistId);
      if (row?.stripeSubscriptionId && gateway.configured) {
        try {
          const remote = await gateway.getSubscription(
            row.stripeSubscriptionId,
          );
          row = await syncFromStripe(
            { sessions, subscriptions, gateway },
            row,
            remote,
          );
        } catch {
          // Stripe fora do ar: devolve o dado gravado, sem falhar a tela.
        }
      }
      return {
        success: true,
        data: {
          assinatura: toAssinatura(row, gateway.configured),
          planos: planosPublicos(),
        },
      };
    },

    /** Cria uma sessão de Checkout do Stripe para assinar/trocar de plano. */
    async createCheckout(
      sessionId: string,
      planoId: PlanoAssinaturaId,
    ): Promise<SubscriptionResult<{ url: string }>> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) {
        return { success: false, reason: "UNAUTHORIZED" };
      }
      const priceId = gateway.priceIdForPlan(planoId);
      if (!gateway.configured || !priceId) {
        return { success: false, reason: "STRIPE_NAO_CONFIGURADO" };
      }
      const row = await subscriptions.findByNutritionistId(nutritionistId);
      const { url } = await gateway.createCheckoutSession({
        customerId: row?.stripeCustomerId ?? null,
        priceId,
        nutricionistaId: nutritionistId,
      });
      return { success: true, data: { url } };
    },

    /** Cria uma sessão do Portal do Cliente para gerenciar a cobrança. */
    async createPortal(
      sessionId: string,
    ): Promise<SubscriptionResult<{ url: string }>> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) {
        return { success: false, reason: "UNAUTHORIZED" };
      }
      if (!gateway.configured) {
        return { success: false, reason: "STRIPE_NAO_CONFIGURADO" };
      }
      const row = await subscriptions.findByNutritionistId(nutritionistId);
      if (!row?.stripeCustomerId) {
        return { success: false, reason: "SEM_ASSINATURA" };
      }
      const { url } = await gateway.createPortalSession({
        customerId: row.stripeCustomerId,
      });
      return { success: true, data: { url } };
    },

    /**
     * Recebe um evento de webhook do Stripe (já com a assinatura
     * verificada). Eventos desconhecidos são ignorados com 200 — o
     * Stripe não deve reenviar o que não nos diz respeito.
     */
    async handleWebhook(
      payload: string,
      signature: string | undefined,
    ): Promise<SubscriptionResult<{ handled: boolean }>> {
      const event = gateway.verifyWebhookSignature(payload, signature);
      if (!event) {
        return { success: false, reason: "INVALID_WEBHOOK_SIGNATURE" };
      }
      const object = event.data.object as Record<string, unknown>;

      if (event.type === "checkout.session.completed") {
        const nutricionistaId =
          typeof object.client_reference_id === "string"
            ? object.client_reference_id
            : null;
        const subscriptionId =
          typeof object.subscription === "string"
            ? object.subscription
            : null;
        if (!nutricionistaId || !subscriptionId) {
          return { success: true, data: { handled: false } };
        }
        const remote = await gateway.getSubscription(subscriptionId);
        if (!remote) return { success: true, data: { handled: false } };
        const planoId = gateway.planIdForPrice(remote.priceId);
        const status = toStoredStatus(remote.status);
        if (!planoId || !status) {
          return { success: true, data: { handled: false } };
        }
        await subscriptions.upsertByNutritionistId(nutricionistaId, {
          stripeCustomerId: remote.customerId,
          stripeSubscriptionId: remote.id,
          planoId,
          status,
          currentPeriodEnd: remote.currentPeriodEnd,
          cancelAtPeriodEnd: remote.cancelAtPeriodEnd,
        });
        return { success: true, data: { handled: true } };
      }

      if (
        event.type === "customer.subscription.updated" ||
        event.type === "customer.subscription.deleted"
      ) {
        const subscriptionId =
          typeof object.id === "string" ? object.id : null;
        if (!subscriptionId) {
          return { success: true, data: { handled: false } };
        }
        const row =
          await subscriptions.findByStripeSubscriptionId(subscriptionId);
        if (!row) return { success: true, data: { handled: false } };
        const remote = await gateway.getSubscription(subscriptionId);
        if (!remote) return { success: true, data: { handled: false } };
        await syncFromStripe({ sessions, subscriptions, gateway }, row, remote);
        return { success: true, data: { handled: true } };
      }

      if (event.type === "invoice.payment_failed") {
        const subscriptionId =
          typeof object.subscription === "string"
            ? object.subscription
            : null;
        if (!subscriptionId) {
          return { success: true, data: { handled: false } };
        }
        const row =
          await subscriptions.findByStripeSubscriptionId(subscriptionId);
        if (!row) return { success: true, data: { handled: false } };
        const remote = await gateway.getSubscription(subscriptionId);
        await syncFromStripe({ sessions, subscriptions, gateway }, row, remote);
        return { success: true, data: { handled: true } };
      }

      return { success: true, data: { handled: false } };
    },
  };
}

export type SubscriptionService = ReturnType<typeof createSubscriptionService>;
