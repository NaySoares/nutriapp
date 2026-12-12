import {
  PLANOS_ASSINATURA,
  mapAsaasStatus,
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
  AsaasGateway,
  AsaasSubscriptionData,
} from "./asaasGateway.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { resolvePersonaOwner } from "./personaService.js";

export type SubscriptionResult<T> =
  | { success: true; data: T }
  | { success: false; reason: string; mensagem?: string };

type SubscriptionServiceDependencies = {
  sessions: SessionRepository;
  subscriptions: SubscriptionRepository;
  gateway: AsaasGateway;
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

type PlanoCatalogo = (typeof PLANOS_ASSINATURA)[number];

function planoPorId(planoId: string | null): PlanoCatalogo | undefined {
  return PLANOS_ASSINATURA.find((plano) => plano.id === planoId);
}

function toAssinatura(
  row: SubscriptionRow | null,
  asaasConfigurado: boolean,
): Assinatura {
  if (!row) {
    return {
      planoId: null,
      planoNome: null,
      status: "sem_plano",
      renovacaoEm: null,
      cancelamentoAgendado: false,
      asaasConfigurado,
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
    asaasConfigurado,
  };
}

/**
 * Status do Asaas que pode ser gravado em `assinaturas`. Status
 * desconhecido devolve null: sem ele, a sincronização mantém o status
 * gravado em vez de inventar um.
 */
function toStoredStatus(
  status: string,
): "ativa" | "inadimplente" | "cancelada" | "teste" | null {
  const mapped = mapAsaasStatus(status);
  return mapped === "sem_plano" ? null : mapped;
}

/**
 * Sincroniza a linha local com a assinatura do Asaas (fonte da verdade
 * do status). Devolve a linha atualizada, ou a linha existente quando o
 * Asaas não responde ou o valor não é um dos nossos — nunca quebra a
 * leitura por falha de sincronização. O Asaas não tem cancelamento
 * agendado para o fim do período: `cancelAtPeriodEnd` não é tocado.
 */
async function syncFromAsaas(
  deps: SubscriptionServiceDependencies,
  row: SubscriptionRow,
  remote: AsaasSubscriptionData | null,
): Promise<SubscriptionRow> {
  if (!remote) return row;
  const planoId = deps.gateway.planIdForValue(remote.value) ?? row.planoId;
  const status = toStoredStatus(remote.status) ?? row.status;
  const mudou =
    planoId !== row.planoId ||
    status !== row.status ||
    remote.nextDueDate?.getTime() !== row.currentPeriodEnd?.getTime();
  if (!mudou) return row;
  return deps.subscriptions.upsertByNutritionistId(row.nutricionistaId, {
    asaasCustomerId: remote.customerId,
    asaasSubscriptionId: remote.id,
    planoId: planoId as PlanoAssinaturaId,
    status,
    currentPeriodEnd: remote.nextDueDate,
  });
}

/**
 * Sincroniza a assinatura pelo ID do Asaas, buscando o estado atual na
 * API. Sem resposta da API, usa o `fallbackStatus` quando informado
 * (o evento do webhook já diz o que aconteceu); sem fallback, devolve
 * false e o chamador ignora o evento.
 */
async function syncSubscriptionById(
  deps: SubscriptionServiceDependencies,
  subscriptionId: string,
  fallbackStatus?:
    | "ativa"
    | "inadimplente"
    | "cancelada"
    | "teste",
): Promise<boolean> {
  const row =
    await deps.subscriptions.findByAsaasSubscriptionId(subscriptionId);
  if (!row) return false;
  let remote: AsaasSubscriptionData | null = null;
  try {
    remote = await deps.gateway.getSubscription(subscriptionId);
  } catch {
    remote = null;
  }
  if (remote) {
    await syncFromAsaas(deps, row, remote);
    return true;
  }
  if (!fallbackStatus) return false;
  await deps.subscriptions.upsertByNutritionistId(row.nutricionistaId, {
    planoId: row.planoId as PlanoAssinaturaId,
    status: fallbackStatus,
  });
  return true;
}

export function createSubscriptionService({
  sessions,
  subscriptions,
  gateway,
  nutritionists,
}: SubscriptionServiceDependencies) {
  return {
    /**
     * Plano ativo do nutricionista da sessão. Quando o Asaas está
     * configurado e há uma assinatura, o status é atualizado a partir
     * do Asaas (best-effort: falha de rede mantém o dado gravado).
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
      if (row?.asaasSubscriptionId && gateway.configured) {
        try {
          const remote = await gateway.getSubscription(
            row.asaasSubscriptionId,
          );
          row = await syncFromAsaas(
            { sessions, subscriptions, gateway },
            row,
            remote,
          );
        } catch {
          // Asaas fora do ar: devolve o dado gravado, sem falhar a tela.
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

    /**
     * Cria a assinatura no Asaas (Pix, cobrança mensal) e devolve a URL
     * da primeira cobrança para o nutricionista pagar. O cliente do
     * Asaas é criado quando ainda não existe (nome e e-mail do perfil)
     * e reutilizado depois. Sem Pix Automático: o Pix é o QR comum de
     * cada ciclo — decisão do usuário, ver docs/decisoes.md.
     */
    async createCheckout(
      sessionId: string,
      planoId: PlanoAssinaturaId,
    ): Promise<SubscriptionResult<{ url: string }>> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) {
        return { success: false, reason: "UNAUTHORIZED" };
      }
      const plano = planoPorId(planoId);
      if (!gateway.configured || !plano) {
        return { success: false, reason: "ASAAS_NAO_CONFIGURADO" };
      }
      const row = await subscriptions.findByNutritionistId(nutritionistId);
      let customerName: string | null = null;
      let customerEmail: string | null = null;
      if (!row?.asaasCustomerId) {
        const profile = nutritionists
          ? await nutritionists.findProfile(nutritionistId)
          : null;
        if (!profile) {
          return {
            success: false,
            reason: "GATEWAY_ERRO",
            mensagem:
              "Não foi possível identificar o nutricionista para criar a cobrança.",
          };
        }
        customerName = profile.nome;
        customerEmail = profile.email;
      }
      try {
        const { url, subscription } = await gateway.createCheckoutSession({
          customerId: row?.asaasCustomerId ?? null,
          customerName,
          customerEmail,
          value: plano.valorMensal,
          nutricionistaId: nutritionistId,
        });
        const status = toStoredStatus(subscription.status);
        await subscriptions.upsertByNutritionistId(nutritionistId, {
          asaasCustomerId: subscription.customerId,
          asaasSubscriptionId: subscription.id,
          planoId,
          status: status ?? "ativa",
          currentPeriodEnd: subscription.nextDueDate,
          cancelAtPeriodEnd: false,
        });
        return { success: true, data: { url } };
      } catch (error) {
        // Falha do Asaas vira mensagem amigável, nunca JSON cru.
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            error instanceof Error
              ? error.message
              : "Não foi possível criar a cobrança no Asaas. Tente novamente mais tarde.",
        };
      }
    },

    /**
     * Devolve a URL da cobrança mais recente da assinatura (página do
     * Asaas para ver e pagar a fatura). O Asaas não tem um portal do
     * cliente: troca de cartão e cancelamento pelo nutricionista ficam
     * para depois — o cancelamento hoje é feito pelo admin.
     */
    async createPortal(
      sessionId: string,
    ): Promise<SubscriptionResult<{ url: string }>> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) {
        return { success: false, reason: "UNAUTHORIZED" };
      }
      if (!gateway.configured) {
        return { success: false, reason: "ASAAS_NAO_CONFIGURADO" };
      }
      const row = await subscriptions.findByNutritionistId(nutritionistId);
      if (!row?.asaasSubscriptionId) {
        return { success: false, reason: "SEM_ASSINATURA" };
      }
      try {
        const { url } = await gateway.createPortalSession({
          subscriptionId: row.asaasSubscriptionId,
        });
        return { success: true, data: { url } };
      } catch (error) {
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            error instanceof Error
              ? error.message
              : "Não foi possível abrir a cobrança no Asaas. Tente novamente mais tarde.",
        };
      }
    },

    /**
     * Recebe um evento de webhook do Asaas (já com o token verificado).
     * Eventos desconhecidos são ignorados com 200 — o Asaas não deve
     * reenviar o que não nos diz respeito. O webhook é a fonte da
     * verdade do status — nunca a página de retorno do navegador.
     */
    async handleWebhook(
      event: unknown,
      token: string | undefined,
    ): Promise<SubscriptionResult<{ handled: boolean }>> {
      if (!gateway.verifyWebhookToken(token)) {
        return { success: false, reason: "INVALID_WEBHOOK_SIGNATURE" };
      }
      if (!event || typeof event !== "object") {
        return { success: true, data: { handled: false } };
      }
      const payload = event as {
        event?: unknown;
        subscription?: Record<string, unknown>;
        payment?: Record<string, unknown>;
      };
      const type = typeof payload.event === "string" ? payload.event : null;
      if (!type) return { success: true, data: { handled: false } };

      if (
        type === "SUBSCRIPTION_CREATED" ||
        type === "SUBSCRIPTION_UPDATED"
      ) {
        const subscriptionId =
          typeof payload.subscription?.id === "string"
            ? payload.subscription.id
            : null;
        if (!subscriptionId) {
          return { success: true, data: { handled: false } };
        }
        const handled = await syncSubscriptionById(
          { sessions, subscriptions, gateway },
          subscriptionId,
        );
        return { success: true, data: { handled } };
      }

      if (
        type === "SUBSCRIPTION_DELETED" ||
        type === "SUBSCRIPTION_INACTIVATED" ||
        type === "SUBSCRIPTION_EXPIRED"
      ) {
        // Assinatura encerrada no Asaas: marca cancelada sem buscar na
        // API (a assinatura pode já não existir lá).
        const subscriptionId =
          typeof payload.subscription?.id === "string"
            ? payload.subscription.id
            : null;
        if (!subscriptionId) {
          return { success: true, data: { handled: false } };
        }
        const row =
          await subscriptions.findByAsaasSubscriptionId(subscriptionId);
        if (!row) return { success: true, data: { handled: false } };
        await subscriptions.upsertByNutritionistId(row.nutricionistaId, {
          planoId: row.planoId as PlanoAssinaturaId,
          status: "cancelada",
        });
        return { success: true, data: { handled: true } };
      }

      if (
        type === "PAYMENT_RECEIVED" ||
        type === "PAYMENT_CONFIRMED" ||
        type === "PAYMENT_OVERDUE"
      ) {
        const subscriptionId =
          typeof payload.payment?.subscription === "string"
            ? payload.payment.subscription
            : null;
        if (!subscriptionId) {
          return { success: true, data: { handled: false } };
        }
        const handled = await syncSubscriptionById(
          { sessions, subscriptions, gateway },
          subscriptionId,
          type === "PAYMENT_OVERDUE" ? "inadimplente" : "ativa",
        );
        return { success: true, data: { handled } };
      }

      return { success: true, data: { handled: false } };
    },
  };
}

export type SubscriptionService = ReturnType<typeof createSubscriptionService>;
