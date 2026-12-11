import type { PatientCreateInput, PatientFilters, PatientUpdateInput, ListPatientResult, CreatePatientResult, GetPatientResult, UpdatePatientResult, ArchivePatientResult, RestorePatientResult } from "@salgaapp/shared";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { PatientRepository } from "../repositories/patientRepository.js";
import { AppointmentRepository } from "../repositories/appointmentRepository.js";
import { getCurrentDateTimeInTimezone } from "../utils/date.js"
import { SettingsRepository } from "../repositories/settingsRepository.js";
import type { AuditRecorder } from "./auditService.js";

type PatientServiceDependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
  appointments: AppointmentRepository;
  settings: SettingsRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
};

export function createPatientService({ sessions, patients, appointments, settings, audit }: PatientServiceDependencies) {
  return {
    async list(sessionId: string, includeArchived = false, filters: PatientFilters): Promise<ListPatientResult> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return UNAUTHORIZED;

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

    async create(sessionId: string, input: PatientCreateInput): Promise<CreatePatientResult> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return UNAUTHORIZED;

      const result = await patients.createPatient(nutritionistId, input);
      await audit?.record({
        nutricionistaId: nutritionistId,
        acao: "PACIENTE_CRIADO",
        entidade: "paciente",
        entidadeId: result.id,
        detalhes: result.nome,
      });
      return { success: true, data: result };
    },

    async get(sessionId: string, patientId: string): Promise<GetPatientResult> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return UNAUTHORIZED;

      const result = await patients.findPatient(nutritionistId, patientId);
      if (!result) return { success: false, reason: "NOT_FOUND" };

      return { success: true, data: result };
    },

    async update(sessionId: string, patientId: string, input: PatientUpdateInput):  Promise<UpdatePatientResult> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return UNAUTHORIZED;

      const updated = await patients.updatePatient(nutritionistId, patientId, input);
      if (!updated) return UNAUTHORIZED;

      const result = await patients.findPatient(nutritionistId, patientId);
      if (!result) return { success: false, reason: "NOT_FOUND" };

      await audit?.record({
        nutricionistaId: nutritionistId,
        acao: "PACIENTE_ATUALIZADO",
        entidade: "paciente",
        entidadeId: result.id,
        detalhes: result.nome,
      });
      return { success: true, data: result };
    },

    async archive(sessionId: string, patientId: string): Promise<ArchivePatientResult> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return UNAUTHORIZED;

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

      await audit?.record({
        nutricionistaId: nutritionistId,
        acao: "PACIENTE_ARQUIVADO",
        entidade: "paciente",
        entidadeId: patientId,
        detalhes: patient.nome,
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