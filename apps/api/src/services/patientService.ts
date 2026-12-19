import type { PatientCreateInput, PatientFilters, PatientUpdateInput, ListPatientResult, CreatePatientResult, GetPatientResult, UpdatePatientResult, ArchivePatientResult, RestorePatientResult } from "@salgaapp/shared";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { PatientRepository } from "../repositories/patientRepository.js";
import { AppointmentRepository } from "../repositories/appointmentRepository.js";
import { getCurrentDateTimeInTimezone } from "../utils/date.js"
import { SettingsRepository } from "../repositories/settingsRepository.js";
import type { AuditRecorder } from "./auditService.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";

type PatientServiceDependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
  appointments: AppointmentRepository;
  settings: SettingsRepository;
  // Opcional: sem ele não dá para validar a persona — um header de
  // persona é rejeitado com PERSONA_INVALIDA (ver personaService.ts).
  nutritionists?: NutritionistRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
  // Opcional: sem ele o arquivamento não revoga o acesso do paciente
  // ao aplicativo (produção sempre passa — ver app.ts).
  contasPaciente?: Pick<ContaPacienteRepository, "revogarPorPaciente">;
};

export function createPatientService({ sessions, patients, appointments, settings, nutritionists, audit, contasPaciente }: PatientServiceDependencies) {
  return {
    async list(sessionId: string, includeArchived = false, filters: PatientFilters, personaAlvoId?: string | null): Promise<ListPatientResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const nutritionistId = dono.ownerId;

      const patientsResult = await patients.listPatients(nutritionistId, includeArchived, filters);

      const setting = await settings.findNutritionistSettings(nutritionistId);
      if (!setting) return { success: false, reason: "NOT_FOUND" };

      const { date, time } = getCurrentDateTimeInTimezone(setting.timezone);
      const summariesAppointments = await appointments.findSummaryByPatientIds(
        patientsResult.items.map((patient) => patient.id),
        date,
        time
      );

      const result = {
        ...patientsResult,
        items: patientsResult.items.map((patient) => ({
          ...patient,
          agendamentos: summariesAppointments.get(patient.id) ?? {
            proximo: null,
            ultimo: null
          },
        })),
      };

      return { success: true, data: result };
    },

    async create(sessionId: string, input: PatientCreateInput, personaAlvoId?: string | null): Promise<CreatePatientResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const nutritionistId = dono.ownerId;

      const result = await patients.createPatient(nutritionistId, input);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PACIENTE_CRIADO",
        entidade: "paciente",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    async get(sessionId: string, patientId: string, personaAlvoId?: string | null): Promise<GetPatientResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const nutritionistId = dono.ownerId;

      const result = await patients.findPatient(nutritionistId, patientId);
      if (!result) return { success: false, reason: "NOT_FOUND" };

      return { success: true, data: result };
    },

    async update(sessionId: string, patientId: string, input: PatientUpdateInput, personaAlvoId?: string | null):  Promise<UpdatePatientResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const nutritionistId = dono.ownerId;

      const updated = await patients.updatePatient(nutritionistId, patientId, input);
      if (!updated) return UNAUTHORIZED;

      const result = await patients.findPatient(nutritionistId, patientId);
      if (!result) return { success: false, reason: "NOT_FOUND" };

      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PACIENTE_ATUALIZADO",
        entidade: "paciente",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    async archive(sessionId: string, patientId: string, personaAlvoId?: string | null): Promise<ArchivePatientResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const nutritionistId = dono.ownerId;

      const patient = await patients.findPatient(nutritionistId, patientId);
      if (!patient) return { success: false, reason: "NOT_FOUND" };

      const archived = await patients.archivePatient(nutritionistId, patientId);
      if (!archived) return { success: false, reason: "NOT_FOUND" };

      // O cancelamento acontece aqui, no service de arquivamento, junto
      // com o arquivamento: o paciente some da lista de ativos e as
      // consultas futuras dele (confirmadas ou aguardando confirmação)
      // são canceladas na mesma operação, sem deixar órfãs na agenda.
      // Arquivar primeiro garante que nada é cancelado se o paciente já
      // estava arquivado (archivePatient devolve false acima). A
      // referência de "futuro" usa o fuso das Configurações, como a
      // listagem de pacientes; sem configuração, usa UTC.
      const setting = await settings.findNutritionistSettings(nutritionistId);
      const { date, time } = getCurrentDateTimeInTimezone(setting?.timezone ?? "UTC");
      const consultasCanceladas = await appointments.cancelUpcomingByPatient(
        nutritionistId,
        patientId,
        date,
        time
      );

      // Arquivar derruba o acesso ao aplicativo (ver
      // docs/decisoes.md): revoga a conta do paciente e encerra as
      // sessões dele. Restaurar o paciente não religa o acesso — a
      // nutricionista libera de novo na ficha, com a senha padrão.
      const acessoRevogado =
        (await contasPaciente?.revogarPorPaciente(
          patientId,
          dono.auditId,
        )) ?? false;
      if (acessoRevogado) {
        await audit?.record({
          nutricionistaId: dono.auditId,
          acao: "PACIENTE_ACESSO_REVOGADO",
          entidade: "conta_paciente",
          entidadeId: patientId,
          detalhes: comDetalhesPersona(
            dono,
            `Acesso ao aplicativo revogado pelo arquivamento de ${patient.nome}; sessões encerradas`,
          ),
        });
      }

      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PACIENTE_ARQUIVADO",
        entidade: "paciente",
        entidadeId: patientId,
        detalhes: comDetalhesPersona(dono, patient.nome),
      });
      return { success: true, consultasCanceladas };
    },

    async restore(sessionId: string, patientId: string): Promise<RestorePatientResult> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return UNAUTHORIZED;

      // findPatient não filtra por arquivadoEm, então encontra o
      // paciente arquivado; sem ele, o paciente não existe ou é de
      // outro nutricionista (o filtro de posse é o mesmo do get).
      const patient = await patients.findPatient(nutritionistId, patientId);
      if (!patient) return { success: false, reason: "NOT_FOUND" };

      const restored = await patients.restorePatient(nutritionistId, patientId);
      if (!restored) return { success: false, reason: "NOT_FOUND" };

      await audit?.record({
        nutricionistaId: nutritionistId,
        acao: "PACIENTE_RESTAURADO",
        entidade: "paciente",
        entidadeId: patientId,
        detalhes: patient.nome,
      });
      return { success: true, data: restored };
    }
  };
}

export type PatientService = ReturnType<typeof createPatientService>;


const UNAUTHORIZED = { success: false, reason: "UNAUTHORIZED" } as const;