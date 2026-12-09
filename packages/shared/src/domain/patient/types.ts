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
  // Campos exibidos na página do paciente, mas ainda sem origem na API.
  // `anamnese` está prevista na especificação (AGENTS.md §4, S2), mas o
  // modelo Paciente do Prisma ainda não a tem. `profissao` e `objetivo`
  // não estão na especificação — ficam opcionais até o backend passar a
  // retorná-los. `rotina` foi removida (2026-12-09): não é coluna do
  // banco nem está na especificação — era só um campo da tela.
  profissao?: string;
  objetivo?: string;
  anamnese?: string;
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
  | { success: false; reason: "NOT_FOUND" };

export type CreatePatientResult =
  | { success: true; data: PatientRecord }
  | { success: false; reason: "UNAUTHORIZED" };

export type GetPatientResult =
  | { success: true; data: PatientRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" };

export type UpdatePatientResult =
  | { success: true; data: PatientRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" };

export type ArchivePatientResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" };
