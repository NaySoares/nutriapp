import type { AppointmentCreateInput, AppointmentUpdateInput, CreateAppointmentResult, FindUpcomingAppointmentResult, LancamentoFinanceiroRecord, ListAppointmentsResult, DeleteAppointmentResult, UpdateAppointmentResult } from "@salgaapp/shared";
import { hojeNoFuso, horaNoFuso, STATUS_AGENDAMENTO_LABELS, TIPOS_CONSULTA_LABELS } from "@salgaapp/shared";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { PatientRepository } from "../repositories/patientRepository.js";
import { AppointmentRepository } from "../repositories/appointmentRepository.js";
import { FinanceRepository } from "../repositories/financeRepository.js";
import { SettingsRepository } from "../repositories/settingsRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { resolvePersonaContext, resolvePersonaOwner, comDetalhesPersona, type PersonaResolution } from "./personaService.js";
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
  // Opcional: só usado para validar o modo persona (quem chama é admin
  // e o alvo é um nutricionista). Sem ele, um header de persona é
  // rejeitado com PERSONA_INVALIDA; o fluxo normal não precisa dele.
  nutritionists?: NutritionistRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
  // Opcional: sem ele o serviço funciona, só não cria notificações.
  notificacoes?: NotificationCreator;
};

export function createAppointmentService({sessions, appointments, patients, lancamentos, settings, nutritionists, audit, notificacoes}: AppointmentServiceDependencies) {
  // Resolve o dono dos dados da requisição: o dono da sessão, ou o
  // nutricionista-alvo quando o admin está em modo persona (ver
  // personaService.ts). Sem o repositório de nutricionistas não dá para
  // validar a persona, então um header de persona é rejeitado.
  async function resolvePersona(sessionId: string, personaAlvoId?: string | null): Promise<PersonaResolution> {
    if (!nutritionists) {
      if (personaAlvoId) {
        return { success: false, reason: "PERSONA_INVALIDA" };
      }
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
      return { success: true, context: { modo: "normal", ownerId } };
    }
    return resolvePersonaContext({ sessions, nutritionists }, sessionId, personaAlvoId);
  }

  return {
    async list(sessionId: string, personaAlvoId?: string | null): Promise<ListAppointmentsResult> {
      const resolved = await resolvePersona(sessionId, personaAlvoId);
      if (!resolved.success) return resolved;

      const ownerId = resolved.context.modo === "persona" ? resolved.context.alvo.id : resolved.context.ownerId;
      const result = await appointments.listAppointments(ownerId);
      return { success: true, data: result };
    },

    async findUpcomingByPatient(
      sessionId: string,
      patientId: string,
      personaAlvoId?: string | null,
    ): Promise<FindUpcomingAppointmentResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      // O paciente precisa pertencer ao nutricionista dono dos dados
      // (o alvo, em modo persona): sem o vínculo, a existência (ou não)
      // de consultas futuras dele não é informação deste nutricionista.
      const patient = await patients.findPatientOwner(ownerId, patientId);
      if (!patient) return { success: false, reason: "NOT_FOUND" };

      // "Agora" no fuso das Configurações (mesmo padrão do lançamento da
      // conclusão); sem configuração, America/Sao_Paulo.
      const config = await settings.findSettings(ownerId).catch(() => null);
      const timezone = config?.timezone ?? "America/Sao_Paulo";
      const data = await appointments.findUpcomingByPatient(
        ownerId,
        patient.id,
        hojeNoFuso(timezone),
        horaNoFuso(timezone),
      );
      return { success: true, data };
    },

    async create(sessionId: string, input: AppointmentCreateInput, personaAlvoId?: string | null): Promise<CreateAppointmentResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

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

      // Se informou um paciente, valida o vínculo com o nutricionista.
      // Sem paciente selecionado, o formulário de novo atendimento já
      // coletou nome, nascimento, sexo e contato: cadastra o paciente
      // (ativo, mesmo registro da aba Pacientes) e vincula a consulta a
      // ele. Antes só o agendamento era criado, com pacienteId nulo —
      // o paciente não aparecia na listagem e a Agenda não tinha ficha
      // para abrir.
      let pacienteId: string;
      let pacienteNome = dataAppointment.pacienteNome;
      let contato = dataAppointment.contato;
      if (input.pacienteId) {
        const patient = await patients.findPatientOwner(
          ownerId,
          input.pacienteId
        );

        if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };

        pacienteId = patient.id;
        pacienteNome = patient.nome;
        contato = patient.contato;
      } else {
        const patient = await patients.createPatient(ownerId, {
          nome: input.paciente,
          // O cadastro de paciente grava DD/MM/AAAA (patientCreateSchema);
          // o agendamento recebe AAAA-MM-DD. Converter mantém o paciente
          // criado aqui indistinguível do criado na aba Pacientes.
          dataNascimento: dataNascimentoParaCadastro(input.dataNascimento),
          sexo: input.sexo,
          contato: input.contato,
          status: "ativo",
        });

        await audit?.record({
          nutricionistaId: dono.auditId,
          acao: "PACIENTE_CRIADO",
          entidade: "paciente",
          entidadeId: patient.id,
          detalhes: comDetalhesPersona(dono, patient.nome),
        });

        pacienteId = patient.id;
        pacienteNome = patient.nome;
        contato = patient.contato;
      }

      const appointment = await appointments.createAppointment(ownerId, pacienteId, {
        ...dataAppointment,
        pacienteNome,
        contato,
      });

      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "CONSULTA_CRIADA",
        entidade: "consulta",
        entidadeId: appointment.id,
        detalhes: comDetalhesPersona(dono, detalheConsulta(appointment)),
      });
      return { success: true, data: appointment };
    },

    async update(
      sessionId: string,
      appointmentId: string,
      input: AppointmentUpdateInput,
      personaAlvoId?: string | null,
    ): Promise<UpdateAppointmentResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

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

      // Troca de paciente: o nome e o contato exibidos na agenda vêm do
      // cadastro do paciente, não do que foi digitado — sem isto o
      // pacienteId mudava e o nome antigo continuava na tela.
      let novoPaciente: { nome: string; contato: string | null } | null = null;
      if (input.pacienteId) {
        const patient = await patients.findPatientOwner(
          ownerId,
          input.pacienteId
        );

        if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
        novoPaciente = patient;
      }

      const values = {
        data: input.data ?? existing.data,
        horario: input.horario ?? existing.horario,
        duracao: input.duracao ?? existing.duracao,
        atendimento: input.atendimento ?? existing.atendimento,
        tipoConsulta: input.tipoConsulta ?? existing.tipoConsulta,
        local: input.local ?? existing.local,
        // `note: null` limpa as observações: o `??` trataria null como
        // ausente e manteria o valor antigo.
        note: input.note === undefined ? existing.note : input.note,
        status: input.status ?? existing.status,
        ...(input.pacienteId !== undefined
          ? {
              pacienteId: input.pacienteId,
              // Nome e contato sempre do cadastro do paciente novo.
              ...(novoPaciente
                ? {
                    pacienteNome: novoPaciente.nome,
                    contato: novoPaciente.contato ?? undefined,
                  }
                : {}),
            }
          : {}),
        // Agendamento sem paciente vinculado: o nome é texto livre e pode
        // ser editado direto (o contato, quando enviado, acompanha).
        ...(input.pacienteId === undefined && input.pacienteNome !== undefined
          ? { pacienteNome: input.pacienteNome }
          : {}),
        ...(input.pacienteId === undefined && input.contato !== undefined
          ? { contato: input.contato }
          : {}),
      };

      // Editar para um horário que colide com outra consulta é o mesmo
      // conflito do agendamento (409); a própria consulta fica fora da
      // comparação, então salvar sem mudar data/hora nunca conflita.
      const hasConflict: boolean = await appointments
        .findConflicts(
          ownerId,
          { data: values.data, horario: values.horario, duracao: values.duracao },
          appointmentId,
        )
        .then((conflicts) => conflicts.length > 0);

      if (hasConflict) return { success: false, reason: "SCHEDULE_CONFLICT" };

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
        nutricionistaId: dono.auditId,
        acao: "CONSULTA_ATUALIZADA",
        entidade: "consulta",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(
          dono,
          detalheConsulta(result) +
            (lancamento
              ? ` — receita ${formatarReais(lancamento.valor)} gerada`
              : ""),
        ),
      });
      return { success: true, data: result, lancamento };
    },

    async remove(sessionId: string, appointmentId: string, personaAlvoId?: string | null): Promise<DeleteAppointmentResult> {
      const resolved = await resolvePersona(sessionId, personaAlvoId);
      if (!resolved.success) return resolved;

      const context = resolved.context;
      const emPersona = context.modo === "persona";
      const ownerId = context.modo === "persona" ? context.alvo.id : context.ownerId;

      const existing = await appointments.findAppointment(ownerId, appointmentId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      // Trava decidida pelo usuário (ver docs/decisoes.md): só consultas
      // canceladas podem ser excluídas, para preservar o histórico. Uma
      // consulta ativa, concluída ou com falta continua existindo como
      // registro — primeiro ela é cancelada (PATCH), depois excluída.
      // Exceção (modo persona): o admin agindo em nome de um
      // nutricionista pode excluir qualquer consulta, sem passar pelo
      // cancelamento — a decisão e a auditoria estão em docs/decisoes.md.
      if (!emPersona && existing.status !== "cancelada") return { success: false, reason: "NAO_CANCELADA" };

      const deleted = await appointments.deleteAppointment(ownerId, appointmentId);
      if (!deleted) return { success: false, reason: "NOT_FOUND" };

      if (context.modo === "persona") {
        await audit?.record({
          nutricionistaId: context.adminId,
          acao: "CONSULTA_EXCLUIDA_EM_PERSONA",
          entidade: "consulta",
          entidadeId: appointmentId,
          detalhes: `${detalheConsulta(existing)} — em modo persona, em nome de ${context.alvo.nome}`,
        });
      } else {
        await audit?.record({
          nutricionistaId: ownerId,
          acao: "CONSULTA_EXCLUIDA",
          entidade: "consulta",
          entidadeId: appointmentId,
          detalhes: detalheConsulta(existing),
        });
      }
      return { success: true };
    }
  };
}

/** "1990-05-20" (agendamento) → "20/05/1990" (cadastro do paciente). */
function dataNascimentoParaCadastro(dataNascimento: string): string {
  const [ano, mes, dia] = dataNascimento.split("-");
  return `${dia}/${mes}/${ano}`;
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
