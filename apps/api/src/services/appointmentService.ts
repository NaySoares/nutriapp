import type { AppointmentCreateInput, AppointmentUpdateInput, CreateAppointmentResult, LancamentoFinanceiroRecord, ListAppointmentsResult, DeleteAppointmentResult, UpdateAppointmentResult } from "@salgaapp/shared";
import { hojeNoFuso, STATUS_AGENDAMENTO_LABELS, TIPOS_CONSULTA_LABELS } from "@salgaapp/shared";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { PatientRepository } from "../repositories/patientRepository.js";
import { AppointmentRepository } from "../repositories/appointmentRepository.js";
import { FinanceRepository } from "../repositories/financeRepository.js";
import { SettingsRepository } from "../repositories/settingsRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { formatarDataBR, formatarReais } from "./auditDetails.js";
import {
  pagamentoPendenteNotificationInput,
  type NotificationCreator,
} from "./notificationService.js";

type AppointmentServiceDependencies = {
  sessions: SessionRepository;
  appointments: AppointmentRepository;
  patients: PatientRepository;
  lancamentos: FinanceRepository;
  settings: SettingsRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
  // Opcional: sem ele o serviço funciona, só não cria notificações.
  notificacoes?: NotificationCreator;
};

export function createAppointmentService({sessions, appointments, patients, lancamentos, settings, audit, notificacoes}: AppointmentServiceDependencies) {
  return {
    async list(sessionId: string): Promise<ListAppointmentsResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const result = await appointments.listAppointments(ownerId);
      return { success: true, data: result };
    },

    async create(sessionId: string, input: AppointmentCreateInput): Promise<CreateAppointmentResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const hasConflict: boolean = await appointments.findConflicts(ownerId, {
        data: input.data,
        horario: input.horario,
        duracao: input.duracao,
      }).then(conflicts => conflicts.length > 0);

      if (hasConflict) return { success: false, reason: "SCHEDULE_CONFLICT" };

      const dataAppointment = {
        pacienteNome: input.paciente,
        contato: input.contato,
        data: input.data,
        horario: input.horario,
        duracao: input.duracao,
        atendimento: input.atendimento,
        tipoConsulta: input.tipoConsulta,
        local: input.local,
        note: input.note,
      };

      // Se informou um paciente, valida o vínculo com o nutricionista
      if (input.pacienteId) {
        const patient = await patients.findPatientOwner(
          ownerId,
          input.pacienteId
        );

        if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };

        const appointment = await appointments.createAppointment(ownerId, patient.id, {
          ...dataAppointment,
          pacienteNome: patient.nome,
          contato: patient.contato,
        });

      await audit?.record({
          nutricionistaId: ownerId,
          acao: "CONSULTA_CRIADA",
          entidade: "consulta",
          entidadeId: appointment.id,
          detalhes: detalheConsulta(appointment),
        });
        return { success: true, data: appointment };
      }

      // Sem paciente cadastrado: cria somente o agendamento.
      // O paciente será cadastrado e vinculado antes da consulta ser realizada.
      const appointment = await appointments.createAppointment(ownerId, null, dataAppointment);

      await audit?.record({
        nutricionistaId: ownerId,
        acao: "CONSULTA_CRIADA",
        entidade: "consulta",
        entidadeId: appointment.id,
        detalhes: detalheConsulta(appointment),
      });
      return { success: true, data: appointment };
    },

    async update(
      sessionId: string,
      appointmentId: string,
      input: AppointmentUpdateInput
    ): Promise<UpdateAppointmentResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const existing = await appointments.findAppointment(ownerId, appointmentId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      // Só valida um paciente se o agendamento já tiver um vínculo.
      if (existing.pacienteId) {
        const patient = await patients.findPatientOwner(
          ownerId,
          existing.pacienteId
        );

        if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
      }

      // Valida um novo paciente quando o campo é enviado com UUID.
      if (input.pacienteId) {
        const patient = await patients.findPatientOwner(
          ownerId,
          input.pacienteId
        );

        if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
      }

      const values = {
        data: input.data ?? existing.data,
        horario: input.horario ?? existing.horario,
        duracao: input.duracao ?? existing.duracao,
        atendimento: input.atendimento ?? existing.atendimento,
        tipoConsulta: input.tipoConsulta ?? existing.tipoConsulta,
        local: input.local ?? existing.local,
        note: input.note ?? existing.note,
        status: input.status ?? existing.status,
        ...(input.pacienteId !== undefined
          ? { pacienteId: input.pacienteId }
          : {}),
      };

      const result = await appointments.updateAppointment(
        ownerId,
        appointmentId,
        values
      );

      if (!result) return { success: false, reason: "NOT_FOUND" };

      // Concluir uma consulta particular cria o lançamento de receita, no
      // mesmo fluxo (valor e forma de pagamento vêm do modal de conclusão).
      // Atendimento hospitalar não gera lançamento: o faturamento é
      // institucional, não uma receita direta do paciente. Um agendamento
      // gera no máximo um lançamento (idempotente ao reconcluir).
      let lancamento: LancamentoFinanceiroRecord | null = null;
      if (
        input.financeiro &&
        result.status === "concluida" &&
        result.atendimento === "particular"
      ) {
        const config = await settings.findSettings(ownerId).catch(() => null);
        const hoje = hojeNoFuso(config?.timezone ?? "America/Sao_Paulo");
        const existente = await lancamentos.findLancamentoByAgendamento(
          ownerId,
          appointmentId,
          hoje,
        );
        if (!existente) {
          lancamento = await lancamentos.createLancamento(
            ownerId,
            {
              tipo: "receita",
              descricao: TIPOS_CONSULTA_LABELS[result.tipoConsulta],
              valor: input.financeiro.valor,
              data: result.data,
              dataVencimento: result.data,
              categoria:
                result.tipoConsulta === "consulta_de_retorno"
                  ? "Retorno"
                  : "Consulta",
              formaPagamento: input.financeiro.formaPagamento,
              status: input.financeiro.status,
              pacienteId: result.pacienteId,
              pacienteNome: result.pacienteNome,
              agendamentoId: result.id,
            },
            hoje,
          );
        }
      }

      // Notificação a partir de evento real (best-effort: uma falha aqui
      // nunca quebra a atualização da consulta). Pagamento pendente só
      // quando o lançamento da conclusão nasce pendente. Não há
      // notificação de falta: marcar a falta é uma ação do próprio
      // nutricionista, não um evento para avisá-lo (ver docs/decisoes.md).
      if (lancamento && lancamento.status === "pendente") {
        await notificacoes?.criar(
          pagamentoPendenteNotificationInput(ownerId, result, lancamento.valor)
        );
      }

      await audit?.record({
        nutricionistaId: ownerId,
        acao: "CONSULTA_ATUALIZADA",
        entidade: "consulta",
        entidadeId: result.id,
        detalhes:
          detalheConsulta(result) +
          (lancamento
            ? ` — receita ${formatarReais(lancamento.valor)} gerada`
            : ""),
      });
      return { success: true, data: result, lancamento };
    },

    async remove(sessionId: string, appointmentId: string): Promise<DeleteAppointmentResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const existing = await appointments.findAppointment(ownerId, appointmentId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      // Trava decidida pelo usuário (ver docs/decisoes.md): só consultas
      // canceladas podem ser excluídas, para preservar o histórico. Uma
      // consulta ativa, concluída ou com falta continua existindo como
      // registro — primeiro ela é cancelada (PATCH), depois excluída.
      if (existing.status !== "cancelada") return { success: false, reason: "NAO_CANCELADA" };

      const deleted = await appointments.deleteAppointment(ownerId, appointmentId);
      if (!deleted) return { success: false, reason: "NOT_FOUND" };

      await audit?.record({
        nutricionistaId: ownerId,
        acao: "CONSULTA_EXCLUIDA",
        entidade: "consulta",
        entidadeId: appointmentId,
        detalhes: detalheConsulta(existing),
      });
      return { success: true };
    }
  };
}

function detalheConsulta(appointment: {
  pacienteNome: string;
  data: string;
  horario: string;
  tipoConsulta: keyof typeof TIPOS_CONSULTA_LABELS;
  status: keyof typeof STATUS_AGENDAMENTO_LABELS;
}): string {
  return `${appointment.pacienteNome} — ${formatarDataBR(appointment.data)} às ${appointment.horario} (${TIPOS_CONSULTA_LABELS[appointment.tipoConsulta]}, ${STATUS_AGENDAMENTO_LABELS[appointment.status]})`;
}

export type AppointmentService = ReturnType<typeof createAppointmentService>;

const UNAUTHORIZED = { success: false, reason: "UNAUTHORIZED" } as const;