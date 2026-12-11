import type { z } from "zod";
import type { AppointmentRecord } from "../appointments/index.js";
import type { PATIENT_STATUS } from "./constants.js";
import type {
  patientCreateSchema,
  patientListQuerySchema,
  patientUpdateSchema,
  sexSchema,
} from "./schemas.js";

export type Sex = z.infer<typeof sexSchema>;
export type PatientStatus = (typeof PATIENT_STATUS)[keyof typeof PATIENT_STATUS];

export type PatientSelect = {
  id: true;
  cpf: true;
  nutricionistaId: true;
  nome: true;
  dataNascimento: true;
  sexo: true;
  contato: true;
  email: true;
  telefone: true;
  profissao: true;
  objetivo: true;
  metaPesoKg: true;
  metaPesoData: true;
  arquivadoEm: true;
  status: true;
  criadoEm: true;
  atualizadoEm: true;
};

export type PatientAppointmentSummary = {
  proximo: AppointmentRecord | null;
  ultimo: AppointmentRecord | null;
};

export type PatientListRecord = PatientRecord & {
  agendamentos: {
    proximo: AppointmentRecord | null;
    ultimo: AppointmentRecord | null;
  };
};

export type PatientRepositoryPage = {
  items: PatientRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export type PatientRecord = {
  id: string;
  cpf: string | null;
  nutricionistaId: string;
  nome: string;
  dataNascimento: string;
  sexo: "M" | "F";
  contato: string;
  email: string | null;
  telefone: string | null;
  /** Meta de peso em kg. null sem meta definida. */
  metaPesoKg: number | null;
  /** Data-alvo da meta, em AAAA-MM-DD. null sem data definida. */
  metaPesoData: string | null;
  // Campos de cadastro exibidos na ficha do paciente (a anamnese em si
  // vive no Prontuário, entidade 1:1 — ver `prontuario/`).
  profissao?: string | null;
  objetivo?: string | null;
  arquivadoEm: Date | null;
  status: PatientStatus;
  criadoEm: Date;
  atualizadoEm: Date;
};

export type PatientPage = {
  items: PatientListRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export type PatientFilters = {
  q?: string;
  page?: number;
  pageSize?: number;
};

export type PatientListQuery = z.infer<typeof patientListQuerySchema>;
export type PatientCreateInput = z.infer<typeof patientCreateSchema>;
export type PatientUpdateInput = z.infer<typeof patientUpdateSchema>;

export type ListPatientResult =
  | { success: true; data: PatientPage }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type CreatePatientResult =
  | { success: true; data: PatientRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type GetPatientResult =
  | { success: true; data: PatientRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdatePatientResult =
  | { success: true; data: PatientRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type ArchivePatientResult =
  | { success: true; consultasCanceladas: number }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type RestorePatientResult =
  | { success: true; data: PatientRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" };
