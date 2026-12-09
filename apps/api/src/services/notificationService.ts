import {
  TIPOS_CONSULTA_LABELS,
  hojeNoFuso,
  type DeleteNotificationResult,
  type ListNotificationsResult,
  type MarkAllNotificationsReadResult,
  type MarkNotificationReadResult,
  type NotificationCreateInput,
  type NotificationListQuery,
} from "@salgaapp/shared";
import { formatarDataBR, formatarReais } from "./auditDetails.js";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { NotificationRepository } from "../repositories/notificationRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";

export type NotificationServiceDependencies = {
  sessions: SessionRepository;
  notificacoes: NotificationRepository;
  appointments: AppointmentRepository;
  settings: SettingsRepository;
};

// Interface mínima usada por outros serviços (ex.: agendamentos) para
// criar notificações a partir de eventos. A criação é best-effort: uma
// falha ao notificar nunca pode quebrar a operação principal.
export type NotificationCreator = {
  criar(input: NotificationCreateInput): Promise<void>;
};

function somarDias(data: string, dias: number): string {
  const [ano, mes, dia] = data.split("-").map(Number);
  const proxima = new Date(Date.UTC(ano!, mes! - 1, dia! + dias));
  return proxima.toISOString().slice(0, 10);
}

function chaveDerivada(
  tipo: "retorno" | "consulta",
  agendamentoId: string,
  data: string
): string {
  // A data faz parte da chave: se a consulta for reagendada, uma nova
  // notificação é gerada para a nova data; a antiga continua visível
  // (e pode ser descartada) como registro do que foi avisado.
  return `${tipo}-amanha:${agendamentoId}:${data}`;
}

export function createNotificationService({
  sessions,
  notificacoes,
  appointments,
  settings,
}: NotificationServiceDependencies) {
  // "Consulta amanhã" e "retorno vencendo" não são gravadas por um job:
  // são geradas na leitura, a cada GET /notifications, a partir dos
  // agendamentos do dia seguinte (no fuso das Configurações). O upsert
  // pela `chave` garante que a mesma consulta não gera duas linhas.
  async function garantirDerivadas(nutricionistaId: string): Promise<void> {
    const fuso = (await settings.findSettings(nutricionistaId))?.timezone;
    const amanha = somarDias(hojeNoFuso(fuso), 1);
    const lista = await appointments.listAppointments(nutricionistaId, {
      from: amanha,
      to: amanha,
    });
    for (const agendamento of lista) {
      if (
        agendamento.status !== "confirmada" &&
        agendamento.status !== "aguardando_confirmacao"
      ) continue;
      const retorno = agendamento.tipoConsulta === "consulta_de_retorno";
      const tipo = retorno ? "retorno" : "consulta";
      await notificacoes.criarSeNaoExiste({
        nutricionistaId,
        tipo,
        titulo: retorno
          ? `Retorno de ${agendamento.pacienteNome} amanhã`
          : `Consulta amanhã com ${agendamento.pacienteNome}`,
        mensagem: retorno
          ? `Retorno marcado para amanhã, às ${agendamento.horario}.`
          : `Amanhã, às ${agendamento.horario} — ${TIPOS_CONSULTA_LABELS[agendamento.tipoConsulta]}.`,
        link: "/app/agenda",
        agendamentoId: agendamento.id,
        pacienteId: agendamento.pacienteId,
        chave: chaveDerivada(tipo, agendamento.id, agendamento.data),
      });
    }
  }

  return {
    async list(
      sessionId: string,
      query: NotificationListQuery
    ): Promise<ListNotificationsResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
      try {
        await garantirDerivadas(ownerId);
      } catch {
        // A derivação é um complemento: se falhar, a listagem segue com
        // as notificações já gravadas.
      }
      const { items, total } = await notificacoes.list(ownerId, query);
      const naoLidas = await notificacoes.countUnread(ownerId);
      return {
        success: true,
        data: { items, page: query.page, pageSize: query.pageSize, total, naoLidas },
      };
    },

    async markAsRead(
      sessionId: string,
      id: string
    ): Promise<MarkNotificationReadResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
      const record = await notificacoes.markAsRead(ownerId, id);
      if (!record) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: record };
    },

    async markAllAsRead(
      sessionId: string
    ): Promise<MarkAllNotificationsReadResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
      const atualizadas = await notificacoes.markAllAsRead(ownerId);
      return { success: true, data: { atualizadas } };
    },

    async remove(
      sessionId: string,
      id: string
    ): Promise<DeleteNotificationResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
      const removida = await notificacoes.remove(ownerId, id);
      if (!removida) return { success: false, reason: "NOT_FOUND" };
      return { success: true };
    },

    // Criação a partir de eventos reais (falta, pagamento pendente).
    // Best-effort: nunca lança, para não quebrar a operação que a gerou.
    async criar(input: NotificationCreateInput): Promise<void> {
      try {
        await notificacoes.criarSeNaoExiste(input);
      } catch {
        // Notificação é informativa; o evento já aconteceu.
      }
    },
  };
}

// Notificação de falta: criada ao marcar a consulta como falta.
export function faltaNotificationInput(
  nutricionistaId: string,
  agendamento: {
    id: string;
    pacienteId: string | null;
    pacienteNome: string;
    data: string;
    horario: string;
  }
): NotificationCreateInput {
  return {
    nutricionistaId,
    tipo: "falta",
    titulo: `${agendamento.pacienteNome} faltou à consulta`,
    mensagem: `Consulta de ${formatarDataBR(agendamento.data)} às ${agendamento.horario} não foi realizada.`,
    link: "/app/agenda",
    agendamentoId: agendamento.id,
    pacienteId: agendamento.pacienteId,
    chave: `falta:${agendamento.id}`,
  };
}

// Notificação de pagamento pendente: criada ao concluir uma consulta
// particular cujo lançamento nasce com status pendente.
export function pagamentoPendenteNotificationInput(
  nutricionistaId: string,
  agendamento: {
    id: string;
    pacienteId: string | null;
    pacienteNome: string;
    data: string;
  },
  valor: number
): NotificationCreateInput {
  return {
    nutricionistaId,
    tipo: "pagamento",
    titulo: `Pagamento pendente de ${agendamento.pacienteNome}`,
    mensagem: `Consulta de ${formatarDataBR(agendamento.data)} — ${formatarReais(valor)} ainda não foi paga.`,
    link: "/app/financeiro",
    agendamentoId: agendamento.id,
    pacienteId: agendamento.pacienteId,
    chave: `pagamento:${agendamento.id}`,
  };
}
