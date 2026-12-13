import { Prisma, type PrismaClient } from "@prisma/client";
import {
  notificationActionSchema,
  type NotificationAction,
  type NotificationCreateInput,
  type NotificationKind,
  type NotificationRecord,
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
  acoes: Prisma.JsonValue | null;
  remetenteId: string | null;
  loteId: string | null;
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

/** Registro de dispensa (ver `NotificacaoDispensada` no schema). */
export type NotificacaoDispensa = {
  nutricionistaId: string;
  chave: string;
  conteudoHash: string;
  titulo: string;
  mensagem: string;
  criadoEm: Date;
  remetenteId: string | null;
  loteId: string | null;
  dispensadaEm: Date;
};

export type RegistrarDispensaInput = Omit<NotificacaoDispensa, "dispensadaEm">;

/** Dados mínimos de uma notificação para registrar sua dispensa. */
export type NotificacaoParaDispensa = {
  chave: string;
  titulo: string;
  mensagem: string;
  criadoEm: Date;
  remetenteId: string | null;
  loteId: string | null;
};

/** Notificação aguardando o e-mail (ainda sem `emailEnviadoEm`). */
export type NotificacaoParaEmail = {
  id: string;
  tipo: NotificationKind;
  titulo: string;
  mensagem: string;
  link: string | null;
  criadoEm: Date;
};

const notificacaoParaEmailSelect = {
  id: true,
  tipo: true,
  titulo: true,
  mensagem: true,
  link: true,
  criadoEm: true,
} satisfies Prisma.NotificacaoSelect;

type NotificacaoDispensadaRow = {
  nutricionistaId: string;
  chave: string;
  conteudoHash: string;
  titulo: string;
  mensagem: string;
  criadoEmOriginal: Date;
  remetenteId: string | null;
  loteId: string | null;
  dispensadaEm: Date;
};

function toDispensa(row: NotificacaoDispensadaRow): NotificacaoDispensa {
  return {
    nutricionistaId: row.nutricionistaId,
    chave: row.chave,
    conteudoHash: row.conteudoHash,
    titulo: row.titulo,
    mensagem: row.mensagem,
    criadoEm: row.criadoEmOriginal,
    remetenteId: row.remetenteId,
    loteId: row.loteId,
    dispensadaEm: row.dispensadaEm,
  };
}

const dispensaSelect = {
  nutricionistaId: true,
  chave: true,
  conteudoHash: true,
  titulo: true,
  mensagem: true,
  criadoEmOriginal: true,
  remetenteId: true,
  loteId: true,
  dispensadaEm: true,
} satisfies Prisma.NotificacaoDispensadaSelect;

/** `acoes` é JSON no banco; inválido ou ausente vira lista vazia. */
function parseAcoes(value: Prisma.JsonValue | null): NotificationAction[] {
  if (!Array.isArray(value)) return [];
  const parsed = notificationActionSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
}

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
    acoes: parseAcoes(row.acoes),
    remetenteId: row.remetenteId,
    loteId: row.loteId,
    criadoEm: row.criadoEm.toISOString(),
    atualizadoEm: row.atualizadoEm.toISOString(),
  };
}

const notificationSelect = {
  id: true,
  nutricionistaId: true,
  tipo: true,
  titulo: true,
  mensagem: true,
  lida: true,
  link: true,
  agendamentoId: true,
  pacienteId: true,
  acoes: true,
  remetenteId: true,
  loteId: true,
  criadoEm: true,
  atualizadoEm: true,
} satisfies Prisma.NotificacaoSelect;

const notificationSelectComChave = {
  ...notificationSelect,
  chave: true,
} satisfies Prisma.NotificacaoSelect;

export function createNotificationRepository(
  db: Pick<PrismaClient, "notificacao" | "notificacaoDispensada">
) {
  function toCreateData(input: NotificationCreateInput): Prisma.NotificacaoCreateInput {
    return {
      tipo: input.tipo,
      titulo: input.titulo,
      mensagem: input.mensagem,
      link: input.link ?? null,
      acoes: input.acoes ? (input.acoes as unknown as Prisma.InputJsonValue) : undefined,
      remetenteId: input.remetenteId ?? null,
      loteId: input.loteId ?? null,
      chave: input.chave,
      // O `CreateInput` (checado) não aceita as chaves estrangeiras como
      // escalares — só o `UncheckedCreateInput`. Liga pelas relações.
      nutricionista: { connect: { id: input.nutricionistaId } },
      ...(input.agendamentoId
        ? { agendamento: { connect: { id: input.agendamentoId } } }
        : {}),
      ...(input.pacienteId
        ? { paciente: { connect: { id: input.pacienteId } } }
        : {}),
    };
  }

  return {
    // Idempotente pela `chave`: a mesma chave nunca gera duas linhas.
    // O upsert sem alteração devolve a linha existente (sem tocar
    // `atualizadoEm`, pois o update é vazio).
    async criarSeNaoExiste(
      input: NotificationCreateInput
    ): Promise<NotificationRecord> {
      const row = await db.notificacao.upsert({
        where: { chave: input.chave },
        create: toCreateData(input),
        update: {},
        select: notificationSelect,
      });
      return toRecord(row);
    },

    // Como `criarSeNaoExiste`, mas atualiza título/mensagem/link/ações
    // quando a linha já existe. Usado pelas regras de estado (ex.: dados
    // faltando), cujo conteúdo muda conforme os dados do paciente.
    // Não toca em `lida`: ler ou não a notificação é decisão do usuário.
    async sincronizar(
      input: NotificationCreateInput
    ): Promise<NotificationRecord> {
      const row = await db.notificacao.upsert({
        where: { chave: input.chave },
        create: toCreateData(input),
        update: {
          titulo: input.titulo,
          mensagem: input.mensagem,
          link: input.link ?? null,
          agendamentoId: input.agendamentoId ?? null,
          pacienteId: input.pacienteId ?? null,
          acoes: input.acoes
            ? (input.acoes as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        },
        select: notificationSelect,
      });
      return toRecord(row);
    },

    async removerPorChave(
      nutricionistaId: string,
      chave: string
    ): Promise<boolean> {
      const { count } = await db.notificacao.deleteMany({
        where: { nutricionistaId, chave },
      });
      return count > 0;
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
          select: notificationSelect,
        }),
        db.notificacao.count({ where }),
      ]);
      return { items: rows.map(toRecord), total };
    },

    /** Avisos enviados por um admin (para a listagem da central do admin). */
    async listByRemetente(
      remetenteId: string
    ): Promise<NotificationRecord[]> {
      const rows = await db.notificacao.findMany({
        where: { remetenteId, tipo: "aviso" },
        orderBy: { criadoEm: "desc" },
        take: 500,
        select: notificationSelect,
      });
      return rows.map(toRecord);
    },

    async countUnread(nutricionistaId: string): Promise<number> {
      return db.notificacao.count({
        where: { nutricionistaId, lida: false },
      });
    },

    // --- E-mail (ver notificationEmailService.ts) ----------------------
    // Avisos dos tipos com envio por e-mail cujo e-mail ainda não foi
    // enviado. Só os tipos elegíveis entram — o sino tem outros tipos
    // (consulta amanhã, consulta vencida, pagamento pendente, aviso do
    // admin) que não vão por e-mail.
    async listarPendentesDeEmail(
      nutricionistaId: string,
      tipos: NotificationKind[]
    ): Promise<NotificacaoParaEmail[]> {
      const rows = await db.notificacao.findMany({
        where: {
          nutricionistaId,
          tipo: { in: tipos },
          emailEnviadoEm: null,
        },
        orderBy: { criadoEm: "asc" },
        take: 100,
        select: notificacaoParaEmailSelect,
      });
      return rows;
    },

    // Marca o e-mail como enviado. Só marca quando ainda não estava
    // marcado: se dois ticks concorrerem, só o primeiro envia.
    async marcarEmailEnviado(id: string, enviadoEm: Date): Promise<boolean> {
      const { count } = await db.notificacao.updateMany({
        where: { id, emailEnviadoEm: null },
        data: { emailEnviadoEm: enviadoEm },
      });
      return count > 0;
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
        select: notificationSelect,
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

    // Apaga um aviso enviado pelo admin: todas as cópias do lote (uma
    // por destinatário). Só linhas do próprio remetente e do tipo aviso
    // — nunca as notificações automáticas do motor de eventos.
    async removerPorLote(
      remetenteId: string,
      loteId: string
    ): Promise<number> {
      const { count } = await db.notificacao.deleteMany({
        where: { remetenteId, loteId, tipo: "aviso" },
      });
      return count;
    },

    // "Limpar lidas" do sino: apaga só as notificações já lidas do dono.
    // As não lidas ficam — são trabalho pendente.
    async removerLidas(nutricionistaId: string): Promise<number> {
      const { count } = await db.notificacao.deleteMany({
        where: { nutricionistaId, lida: true },
      });
      return count;
    },

    // --- Dispensas (o dono apagou a notificação) ----------------------
    // Sem elas, o derive-on-read recriaria a notificação derivada como
    // não lida na leitura seguinte e o sino "voltaria" após limpar.
    async buscarDispensa(
      nutricionistaId: string,
      chave: string
    ): Promise<NotificacaoDispensa | null> {
      const row = await db.notificacaoDispensada.findUnique({
        where: { nutricionistaId_chave: { nutricionistaId, chave } },
        select: dispensaSelect,
      });
      return row ? toDispensa(row) : null;
    },

    async registrarDispensa(input: RegistrarDispensaInput): Promise<void> {
      await db.notificacaoDispensada.upsert({
        where: {
          nutricionistaId_chave: {
            nutricionistaId: input.nutricionistaId,
            chave: input.chave,
          },
        },
        create: {
          nutricionistaId: input.nutricionistaId,
          chave: input.chave,
          conteudoHash: input.conteudoHash,
          titulo: input.titulo,
          mensagem: input.mensagem,
          criadoEmOriginal: input.criadoEm,
          remetenteId: input.remetenteId,
          loteId: input.loteId,
        },
        update: {
          conteudoHash: input.conteudoHash,
          titulo: input.titulo,
          mensagem: input.mensagem,
          criadoEmOriginal: input.criadoEm,
          remetenteId: input.remetenteId,
          loteId: input.loteId,
        },
      });
    },

    async removerDispensa(
      nutricionistaId: string,
      chave: string
    ): Promise<void> {
      await db.notificacaoDispensada.deleteMany({
        where: { nutricionistaId, chave },
      });
    },

    /** Dados de uma notificação do dono, para registrar sua dispensa. */
    async buscarParaDispensa(
      nutricionistaId: string,
      id: string
    ): Promise<NotificacaoParaDispensa | null> {
      const row = await db.notificacao.findFirst({
        where: { id, nutricionistaId },
        select: notificationSelectComChave,
      });
      if (!row) return null;
      return {
        chave: row.chave,
        titulo: row.titulo,
        mensagem: row.mensagem,
        criadoEm: row.criadoEm,
        remetenteId: row.remetenteId,
        loteId: row.loteId,
      };
    },

    /** Todas as notificações lidas do dono, para registrar as dispensas. */
    async listarLidasParaDispensa(
      nutricionistaId: string
    ): Promise<NotificacaoParaDispensa[]> {
      const rows = await db.notificacao.findMany({
        where: { nutricionistaId, lida: true },
        select: notificationSelectComChave,
      });
      return rows.map((row) => ({
        chave: row.chave,
        titulo: row.titulo,
        mensagem: row.mensagem,
        criadoEm: row.criadoEm,
        remetenteId: row.remetenteId,
        loteId: row.loteId,
      }));
    },

    /** Dispensas de cópias de avisos enviados por um admin (central). */
    async listarDispensasPorRemetente(
      remetenteId: string
    ): Promise<NotificacaoDispensa[]> {
      const rows = await db.notificacaoDispensada.findMany({
        where: { remetenteId },
        orderBy: { dispensadaEm: "desc" },
        take: 500,
        select: dispensaSelect,
      });
      return rows.map(toDispensa);
    },

    /** Ao excluir um lote, as dispensas das cópias somem junto — senão
        o lote reapareceria na central do admin como "Todos receberam". */
    async removerDispensasPorLote(
      remetenteId: string,
      loteId: string
    ): Promise<number> {
      const { count } = await db.notificacaoDispensada.deleteMany({
        where: { remetenteId, loteId },
      });
      return count;
    },
  };
}
