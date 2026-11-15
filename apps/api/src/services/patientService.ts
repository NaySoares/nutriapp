import type { PatientCreateInput, PatientFilters, PatientUpdateInput, ListPatientResult, CreatePatientResult, GetPatientResult, UpdatePatientResult, ArchivePatientResult } from "@nutriapp/shared";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { PatientRepository } from "../repositories/patientRepository.js";
import { AppointmentRepository } from "../repositories/appointmentRepository.js";
import { getCurrentDateTimeInTimezone } from "../utils/date.js"
import { SettingsRepository } from "../repositories/settingsRepository.js";

type PatientServiceDependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
  appointments: AppointmentRepository;
  settings: SettingsRepository;
};

export function createPatientService({ sessions, patients, appointments, settings }: PatientServiceDependencies) {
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

      return { success: true, data: result };
    },

    async archive(sessionId: string, patientId: string): Promise<ArchivePatientResult> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return UNAUTHORIZED;

      const result = await patients.archivePatient(nutritionistId, patientId);
      if (!result) return { success: false, reason: "NOT_FOUND" };

      return { success: true };
    }
  };
}

export type PatientService = ReturnType<typeof createPatientService>;


const UNAUTHORIZED = { success: false, reason: "UNAUTHORIZED" } as const;