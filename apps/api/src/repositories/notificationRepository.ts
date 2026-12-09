import type { PrismaClient } from "@prisma/client";
import type {
  NotificationCreateInput,
  NotificationKind,
  NotificationRecord,
} from "@salgaapp/shared";

type NotificationRow = {
  id: string;
  nutricionistaId: string;
  tipo: NotificationKind;
  titulo: string;
  mensagem: string;
  lida: boolean;
  link: string | null;
  agendamentoId: string | null;
  pacienteId: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
};

export type NotificationListFilters = {
  lida?: boolean;
  tipo?: NotificationKind;
  page: number;
  pageSize: number;
};

export type NotificationRepository = ReturnType<
  typeof createNotificationRepository
>;

function toRecord(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    nutricionistaId: row.nutricionistaId,
    tipo: row.tipo,
    titulo: row.titulo,
    mensagem: row.mensagem,
    lida: row.lida,
    link: row.link,
    agendamentoId: row.agendamentoId,
    pacienteId: row.pacienteId,
    criadoEm: row.criadoEm.toISOString(),
    atualizadoEm: row.atualizadoEm.toISOString(),
  };
}

export function createNotificationRepository(
  db: Pick<PrismaClient, "notificacao">
) {
  return {
    // Idempotente pela `chave`: a mesma chave nunca gera duas linhas.
    // O upsert sem alteração devolve a linha existente (sem tocar
    // `atualizadoEm`, pois o update é vazio).
    async criarSeNaoExiste(
      input: NotificationCreateInput
    ): Promise<NotificationRecord> {
      const row = await db.notificacao.upsert({
        where: { chave: input.chave },
        create: {
          nutricionistaId: input.nutricionistaId,
          tipo: input.tipo,
          titulo: input.titulo,
          mensagem: input.mensagem,
          link: input.link ?? null,
          agendamentoId: input.agendamentoId ?? null,
          pacienteId: input.pacienteId ?? null,
          chave: input.chave,
        },
        update: {},
      });
      return toRecord(row);
    },

    async list(
      nutricionistaId: string,
      filters: NotificationListFilters
    ): Promise<{ items: NotificationRecord[]; total: number }> {
      const where = {
        nutricionistaId,
        ...(filters.lida !== undefined ? { lida: filters.lida } : {}),
        ...(filters.tipo !== undefined ? { tipo: filters.tipo } : {}),
      };
      const [rows, total] = await Promise.all([
        db.notificacao.findMany({
          where,
          orderBy: { criadoEm: "desc" },
          skip: (filters.page - 1) * filters.pageSize,
          take: filters.pageSize,
        }),
        db.notificacao.count({ where }),
      ]);
      return { items: rows.map(toRecord), total };
    },

    async countUnread(nutricionistaId: string): Promise<number> {
      return db.notificacao.count({
        where: { nutricionistaId, lida: false },
      });
    },

    async markAsRead(
      nutricionistaId: string,
      id: string
    ): Promise<NotificationRecord | null> {
      const { count } = await db.notificacao.updateMany({
        where: { id, nutricionistaId },
        data: { lida: true },
      });
      if (count === 0) return null;
      const row = await db.notificacao.findFirst({
        where: { id, nutricionistaId },
      });
      return row ? toRecord(row) : null;
    },

    async markAllAsRead(nutricionistaId: string): Promise<number> {
      const { count } = await db.notificacao.updateMany({
        where: { nutricionistaId, lida: false },
        data: { lida: true },
      });
      return count;
    },

    async remove(nutricionistaId: string, id: string): Promise<boolean> {
      const { count } = await db.notificacao.deleteMany({
        where: { id, nutricionistaId },
      });
      return count > 0;
    },
  };
}
