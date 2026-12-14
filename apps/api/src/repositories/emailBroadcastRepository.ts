import type { Prisma, PrismaClient } from "@prisma/client";
import type {
  EmailBroadcast,
  EmailBroadcastStatus,
} from "@salgaapp/shared";

/** Um destinatário do broadcast, com o resultado do envio para ele. */
export type EmailBroadcastDestinatarioInput = {
  nutricionistaId: string;
  email: string;
  enviado: boolean;
  erro: string | null;
  enviadoEm: Date | null;
};

export type EmailBroadcastCreateInput = {
  remetenteId: string;
  assunto: string;
  texto: string;
  totalDestinatarios: number;
  enviados: number;
  falhas: number;
  status: EmailBroadcastStatus;
  destinatarios: EmailBroadcastDestinatarioInput[];
};

export type EmailBroadcastRecord = EmailBroadcast;

const broadcastSelect = {
  id: true,
  remetenteId: true,
  assunto: true,
  texto: true,
  totalDestinatarios: true,
  enviados: true,
  falhas: true,
  status: true,
  criadoEm: true,
  remetente: { select: { nome: true } },
  destinatarios: {
    select: {
      nutricionistaId: true,
      email: true,
      nutricionista: { select: { nome: true } },
    },
    orderBy: { email: "asc" },
  },
} as const;

type BroadcastRowDb = Prisma.BroadcastEmailGetPayload<{
  select: typeof broadcastSelect;
}>;

function toRecord(row: BroadcastRowDb): EmailBroadcastRecord {
  return {
    id: row.id,
    remetenteId: row.remetenteId,
    remetenteNome: row.remetente.nome,
    assunto: row.assunto,
    texto: row.texto,
    totalDestinatarios: row.totalDestinatarios,
    enviados: row.enviados,
    falhas: row.falhas,
    status: row.status,
    destinatarios: row.destinatarios.map((destinatario) => ({
      nutricionistaId: destinatario.nutricionistaId,
      nome: destinatario.nutricionista.nome,
      email: destinatario.email,
    })),
    criadoEm: row.criadoEm.toISOString(),
  };
}

export function createEmailBroadcastRepository(
  db: Pick<PrismaClient, "broadcastEmail">
) {
  return {
    /** Persiste o broadcast com o resultado por destinatário. */
    async criar(
      input: EmailBroadcastCreateInput
    ): Promise<EmailBroadcastRecord> {
      const row = await db.broadcastEmail.create({
        data: {
          remetente: { connect: { id: input.remetenteId } },
          assunto: input.assunto,
          texto: input.texto,
          totalDestinatarios: input.totalDestinatarios,
          enviados: input.enviados,
          falhas: input.falhas,
          status: input.status,
          destinatarios: {
            create: input.destinatarios.map((destinatario) => ({
              nutricionista: { connect: { id: destinatario.nutricionistaId } },
              email: destinatario.email,
              enviado: destinatario.enviado,
              erro: destinatario.erro,
              enviadoEm: destinatario.enviadoEm,
            })),
          },
        },
        select: broadcastSelect,
      });
      return toRecord(row);
    },

    /** Broadcasts enviados, mais recentes primeiro. */
    async listar(
      skip: number,
      take: number
    ): Promise<{ items: EmailBroadcastRecord[]; total: number }> {
      const [rows, total] = await Promise.all([
        db.broadcastEmail.findMany({
          select: broadcastSelect,
          orderBy: { criadoEm: "desc" },
          skip,
          take,
        }),
        db.broadcastEmail.count(),
      ]);
      return { items: rows.map(toRecord), total };
    },
  };
}

export type EmailBroadcastRepository = ReturnType<
  typeof createEmailBroadcastRepository
>;
