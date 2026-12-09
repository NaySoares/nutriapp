import type { Prisma, PrismaClient } from "@prisma/client";
import type { PlanoAssinaturaId } from "@salgaapp/shared";

type Db = Pick<PrismaClient, "assinatura">;

export type SubscriptionRow = {
  id: string;
  nutricionistaId: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  planoId: string;
  status: "ativa" | "inadimplente" | "cancelada" | "teste";
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
};

export type SubscriptionUpsert = {
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  planoId: PlanoAssinaturaId;
  status: SubscriptionRow["status"];
  currentPeriodEnd?: Date | null;
  cancelAtPeriodEnd?: boolean;
};

const subscriptionSelect = {
  id: true,
  nutricionistaId: true,
  stripeCustomerId: true,
  stripeSubscriptionId: true,
  planoId: true,
  status: true,
  currentPeriodEnd: true,
  cancelAtPeriodEnd: true,
} as const;

type SubscriptionRowDb = Prisma.AssinaturaGetPayload<{
  select: typeof subscriptionSelect;
}>;

function toRow(row: SubscriptionRowDb): SubscriptionRow {
  return {
    id: row.id,
    nutricionistaId: row.nutricionistaId,
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    planoId: row.planoId,
    status: row.status,
    currentPeriodEnd: row.currentPeriodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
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

    findByStripeSubscriptionId: async (
      stripeSubscriptionId: string,
    ): Promise<SubscriptionRow | null> => {
      const row = await db.assinatura.findFirst({
        where: { stripeSubscriptionId },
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
          stripeCustomerId: data.stripeCustomerId ?? null,
          stripeSubscriptionId: data.stripeSubscriptionId ?? null,
          planoId: data.planoId,
          status: data.status,
          currentPeriodEnd: data.currentPeriodEnd ?? null,
          cancelAtPeriodEnd: data.cancelAtPeriodEnd ?? false,
        },
        update: {
          ...(data.stripeCustomerId !== undefined
            ? { stripeCustomerId: data.stripeCustomerId }
            : {}),
          ...(data.stripeSubscriptionId !== undefined
            ? { stripeSubscriptionId: data.stripeSubscriptionId }
            : {}),
          planoId: data.planoId,
          status: data.status,
          ...(data.currentPeriodEnd !== undefined
            ? { currentPeriodEnd: data.currentPeriodEnd }
            : {}),
          ...(data.cancelAtPeriodEnd !== undefined
            ? { cancelAtPeriodEnd: data.cancelAtPeriodEnd }
            : {}),
        },
        select: subscriptionSelect,
      });
      return toRow(row);
    },
  };
}
