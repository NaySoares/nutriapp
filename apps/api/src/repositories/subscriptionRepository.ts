import type { Prisma, PrismaClient } from "@prisma/client";
import type {
  FormaPagamentoAssinatura,
  PlanoAssinaturaId,
} from "@salgaapp/shared";

type Db = Pick<PrismaClient, "assinatura">;

export type SubscriptionStatus =
  | "ativa"
  | "inadimplente"
  | "cancelada"
  | "teste"
  | "vip";

export type SubscriptionRow = {
  id: string;
  nutricionistaId: string;
  asaasCustomerId: string | null;
  asaasSubscriptionId: string | null;
  planoId: string;
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  /** Motivo do cancelamento feito por um administrador. */
  cancelamentoMotivo: string | null;
  /** Início do teste gratuito (só quando status = teste). */
  trialInicioEm: Date | null;
  /** Fim do teste gratuito; guardado também depois que o teste termina. */
  trialFimEm: Date | null;
  /** Forma de pagamento da próxima cobrança (só em assinatura paga). */
  proximaFormaPagamento: FormaPagamentoAssinatura | null;
  /** Início do plano atual (criação da linha). */
  criadoEm: Date;
  /** Última atualização da linha (a concessão de VIP atualiza). */
  atualizadoEm: Date;
};

export type SubscriptionUpsert = {
  asaasCustomerId?: string | null;
  asaasSubscriptionId?: string | null;
  planoId: PlanoAssinaturaId;
  status: SubscriptionStatus;
  currentPeriodEnd?: Date | null;
  cancelAtPeriodEnd?: boolean;
  trialInicioEm?: Date | null;
  trialFimEm?: Date | null;
  proximaFormaPagamento?: FormaPagamentoAssinatura | null;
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
  trialInicioEm: true,
  trialFimEm: true,
  proximaFormaPagamento: true,
  criadoEm: true,
  atualizadoEm: true,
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
    trialInicioEm: row.trialInicioEm,
    trialFimEm: row.trialFimEm,
    proximaFormaPagamento: row.proximaFormaPagamento,
    criadoEm: row.criadoEm,
    atualizadoEm: row.atualizadoEm,
  };
}

export type SubscriptionRepository = ReturnType<
  typeof createSubscriptionRepository
>;

export function createSubscriptionRepository(db: Db) {
  return {
    /** Todas as assinaturas (agregações do admin). */
    findAll: async (): Promise<SubscriptionRow[]> => {
      const rows = await db.assinatura.findMany({
        orderBy: { criadoEm: "asc" },
        select: subscriptionSelect,
      });
      return rows.map(toRow);
    },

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
          trialInicioEm: data.trialInicioEm ?? null,
          trialFimEm: data.trialFimEm ?? null,
          proximaFormaPagamento: data.proximaFormaPagamento ?? null,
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
          ...(data.trialInicioEm !== undefined
            ? { trialInicioEm: data.trialInicioEm }
            : {}),
          ...(data.trialFimEm !== undefined
            ? { trialFimEm: data.trialFimEm }
            : {}),
          ...(data.proximaFormaPagamento !== undefined
            ? { proximaFormaPagamento: data.proximaFormaPagamento }
            : {}),
          // O motivo do cancelamento só é limpo quando a assinatura
          // volta a valer (nova assinatura, sincronização ativa): uma
          // sincronização que mantém/confirma "cancelada" não apaga o
          // motivo registrado pelo admin.
          ...(data.status === "cancelada"
            ? {}
            : { cancelamentoMotivo: null }),
        },
        select: subscriptionSelect,
      });
      return toRow(row);
    },

    /**
     * Cancelamento feito por um administrador: marca a assinatura como
     * cancelada e guarda o motivo. Devolve null quando o usuário não
     * tem assinatura. Quem chama (adminService) cancela antes a
     * assinatura no gateway quando ela existe lá — aqui é só o
     * registro local. Também é o que revoga um VIP: sem assinatura
     * paga por trás, o usuário volta a ficar sem plano.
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

    /**
     * Cancelamento da renovação pelo próprio nutricionista: mantém o
     * status (ativa/inadimplente) e marca `cancelAtPeriodEnd` — o
     * período já pago vale até o fim, sem reembolso, e depois a conta
     * fica somente leitura (ver acessoAssinatura.ts). Quem chama
     * (subscriptionService) cancela antes no gateway; aqui é só o
     * registro local. A forma de pagamento da próxima cobrança é
     * limpa: não há próxima cobrança. Devolve null sem assinatura.
     */
    cancelarRenovacao: async (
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
          cancelAtPeriodEnd: true,
          cancelamentoMotivo: motivo,
          proximaFormaPagamento: null,
        },
        select: subscriptionSelect,
      });
      return toRow(row);
    },

    /**
     * Concede o VIP a um usuário: acesso como plano pago, sem cobrança.
     * Substitui qualquer assinatura anterior (paga ou teste). Quem
     * chama (adminService) cancela antes a assinatura paga no
     * gateway; `limparVinculoGateway` diz se esse cancelamento
     * aconteceu (ou não havia assinatura lá) e o vínculo pode ser
     * desfeito. Sem limpar, o ID antigo fica gravado de propósito:
     * se o gateway não estava configurado, a cobrança antiga pode
     * continuar existindo lá e o vínculo é a única pista dela (a
     * sincronização nunca sobrescreve um VIP). O cliente do gateway
     * é sempre mantido, para reuso numa assinatura futura.
     */
    concederVip: async (
      nutricionistaId: string,
      limparVinculoGateway = false,
    ): Promise<SubscriptionRow> => {
      const row = await db.assinatura.upsert({
        where: { nutricionistaId },
        create: {
          nutricionistaId,
          planoId: "unico",
          status: "vip",
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
          proximaFormaPagamento: null,
        },
        update: {
          planoId: "unico",
          status: "vip",
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
          proximaFormaPagamento: null,
          ...(limparVinculoGateway ? { asaasSubscriptionId: null } : {}),
        },
        select: subscriptionSelect,
      });
      return toRow(row);
    },
  };
}
