import type { PatientCreateInput, PatientFilters, PatientUpdateInput, ListPatientResult, CreatePatientResult, GetPatientResult, UpdatePatientResult, ArchivePatientResult } from "@nutriapp/shared";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { PatientRepository } from "../repositories/patientRepository.js";

type PatientServiceDependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
};

export function createPatientService({ sessions, patients }: PatientServiceDependencies) {
  return {
    async list(sessionId: string, includeArchived = false, filters: PatientFilters): Promise<ListPatientResult> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return UNAUTHORIZED;

      const result = await patients.listPatients(nutritionistId, includeArchived, filters);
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