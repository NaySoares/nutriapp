import type { Prisma, PrismaClient } from "@prisma/client";
import type {
  FormaPagamentoAssinatura,
  StatusCobrancaAssinatura,
} from "@salgaapp/shared";

type Db = Pick<PrismaClient, "cobrancaAssinatura">;

export type ChargeRow = {
  id: string;
  assinaturaId: string;
  asaasPaymentId: string | null;
  valor: number;
  vencimento: Date;
  formaPagamento: FormaPagamentoAssinatura | null;
  status: StatusCobrancaAssinatura;
  pagoEm: Date | null;
};

export type ChargeUpsert = {
  valor: number;
  vencimento: Date;
  formaPagamento: FormaPagamentoAssinatura | null;
  status: StatusCobrancaAssinatura;
  pagoEm: Date | null;
};

const chargeSelect = {
  id: true,
  assinaturaId: true,
  asaasPaymentId: true,
  valor: true,
  vencimento: true,
  formaPagamento: true,
  status: true,
  pagoEm: true,
} as const;

type ChargeRowDb = Prisma.CobrancaAssinaturaGetPayload<{
  select: typeof chargeSelect;
}>;

function toRow(row: ChargeRowDb): ChargeRow {
  return {
    id: row.id,
    assinaturaId: row.assinaturaId,
    asaasPaymentId: row.asaasPaymentId,
    valor: row.valor.toNumber(),
    vencimento: row.vencimento,
    formaPagamento: row.formaPagamento,
    status: row.status,
    pagoEm: row.pagoEm,
  };
}

export type ChargeRepository = ReturnType<typeof createChargeRepository>;

export function createChargeRepository(db: Db) {
  return {
    /**
     * Registra ou atualiza uma cobrança pelo id do pagamento no
     * gateway (idempotente: o webhook pode reenviar o mesmo evento).
     * Sem id de pagamento (cobrança local), cria uma linha nova.
     */
    upsertByGatewayPaymentId: async (
      assinaturaId: string,
      asaasPaymentId: string,
      data: ChargeUpsert,
    ): Promise<ChargeRow> => {
      const row = await db.cobrancaAssinatura.upsert({
        where: { asaasPaymentId },
        create: {
          assinaturaId,
          asaasPaymentId,
          valor: data.valor,
          vencimento: data.vencimento,
          formaPagamento: data.formaPagamento,
          status: data.status,
          pagoEm: data.pagoEm,
        },
        update: {
          valor: data.valor,
          vencimento: data.vencimento,
          formaPagamento: data.formaPagamento,
          status: data.status,
          pagoEm: data.pagoEm,
        },
        select: chargeSelect,
      });
      return toRow(row);
    },

    /** Uma cobrança pelo id do pagamento no gateway (null se nova). */
    findByGatewayPaymentId: async (
      asaasPaymentId: string,
    ): Promise<ChargeRow | null> => {
      const row = await db.cobrancaAssinatura.findUnique({
        where: { asaasPaymentId },
        select: chargeSelect,
      });
      return row ? toRow(row) : null;
    },

    /** Cobranças de uma assinatura, vencimento mais recente primeiro. */
    listByAssinaturaId: async (
      assinaturaId: string,
      limit = 12,
    ): Promise<ChargeRow[]> => {
      const rows = await db.cobrancaAssinatura.findMany({
        where: { assinaturaId },
        orderBy: { vencimento: "desc" },
        take: limit,
        select: chargeSelect,
      });
      return rows.map(toRow);
    },

    /** Todas as cobranças (agregações do admin). */
    findAll: async (): Promise<ChargeRow[]> => {
      const rows = await db.cobrancaAssinatura.findMany({
        orderBy: { vencimento: "desc" },
        select: chargeSelect,
      });
      return rows.map(toRow);
    },
  };
}
