import type { Prisma, PrismaClient } from "@prisma/client";
import type { PlanoAssinaturaId } from "@salgaapp/shared";

type Db = Pick<PrismaClient, "assinatura">;

export type SubscriptionRow = {
  id: string;
  nutricionistaId: string;
  asaasCustomerId: string | null;
  asaasSubscriptionId: string | null;
  planoId: string;
  status: "ativa" | "inadimplente" | "cancelada" | "teste";
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  /** Motivo do cancelamento feito por um administrador. */
  cancelamentoMotivo: string | null;
};

export type SubscriptionUpsert = {
  asaasCustomerId?: string | null;
  asaasSubscriptionId?: string | null;
  planoId: PlanoAssinaturaId;
  status: SubscriptionRow["status"];
  currentPeriodEnd?: Date | null;
  cancelAtPeriodEnd?: boolean;
};

const subscriptionSelect = {
  id: true,
  nutricionistaId: true,
  asaasCustomerId: true,
  asaasSubscriptionId: true,
  planoId: true,
  status: true,
  currentPeriodEnd: true,
  cancelAtPeriodEnd: true,
  cancelamentoMotivo: true,
} as const;

type SubscriptionRowDb = Prisma.AssinaturaGetPayload<{
  select: typeof subscriptionSelect;
}>;

function toRow(row: SubscriptionRowDb): SubscriptionRow {
  return {
    id: row.id,
    nutricionistaId: row.nutricionistaId,
    asaasCustomerId: row.asaasCustomerId,
    asaasSubscriptionId: row.asaasSubscriptionId,
    planoId: row.planoId,
    status: row.status,
    currentPeriodEnd: row.currentPeriodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    cancelamentoMotivo: row.cancelamentoMotivo,
  };
}

export type SubscriptionRepository = ReturnType<
  typeof createSubscriptionRepository
>;

export function createSubscriptionRepository(db: Db) {
  return {
    findByNutritionistId: async (
      nutricionistaId: string,
    ): Promise<SubscriptionRow | null> => {
      const row = await db.assinatura.findUnique({
        where: { nutricionistaId },
        select: subscriptionSelect,
      });
      return row ? toRow(row) : null;
    },

    findByAsaasSubscriptionId: async (
      asaasSubscriptionId: string,
    ): Promise<SubscriptionRow | null> => {
      const row = await db.assinatura.findFirst({
        where: { asaasSubscriptionId },
        select: subscriptionSelect,
      });
      return row ? toRow(row) : null;
    },

    upsertByNutritionistId: async (
      nutricionistaId: string,
      data: SubscriptionUpsert,
    ): Promise<SubscriptionRow> => {
      const row = await db.assinatura.upsert({
        where: { nutricionistaId },
        create: {
          nutricionistaId,
          asaasCustomerId: data.asaasCustomerId ?? null,
          asaasSubscriptionId: data.asaasSubscriptionId ?? null,
          planoId: data.planoId,
          status: data.status,
          currentPeriodEnd: data.currentPeriodEnd ?? null,
          cancelAtPeriodEnd: data.cancelAtPeriodEnd ?? false,
          // Uma assinatura nova ou atualizada substitui um cancelamento
          // anterior feito pelo admin — o motivo não vale mais.
          cancelamentoMotivo: null,
        },
        update: {
          ...(data.asaasCustomerId !== undefined
            ? { asaasCustomerId: data.asaasCustomerId }
            : {}),
          ...(data.asaasSubscriptionId !== undefined
            ? { asaasSubscriptionId: data.asaasSubscriptionId }
            : {}),
          planoId: data.planoId,
          status: data.status,
          ...(data.currentPeriodEnd !== undefined
            ? { currentPeriodEnd: data.currentPeriodEnd }
            : {}),
          ...(data.cancelAtPeriodEnd !== undefined
            ? { cancelAtPeriodEnd: data.cancelAtPeriodEnd }
            : {}),
          cancelamentoMotivo: null,
        },
        select: subscriptionSelect,
      });
      return toRow(row);
    },

    /**
     * Cancelamento feito por um administrador: marca a assinatura como
     * cancelada e guarda o motivo. Devolve null quando o usuário não
     * tem assinatura. Não toca no Asaas — a cobrança é demonstrativa
     * (ver docs/decisoes.md).
     */
    cancelar: async (
      nutricionistaId: string,
      motivo: string,
    ): Promise<SubscriptionRow | null> => {
      const existing = await db.assinatura.findUnique({
        where: { nutricionistaId },
        select: { id: true },
      });
      if (!existing) return null;
      const row = await db.assinatura.update({
        where: { nutricionistaId },
        data: {
          status: "cancelada",
          cancelAtPeriodEnd: false,
          cancelamentoMotivo: motivo,
        },
        select: subscriptionSelect,
      });
      return toRow(row);
    },
  };
}
