import type {
  CreateLembreteResult,
  DeleteLembreteResult,
  LembreteCreateInput,
  LembreteRecord,
  LembreteUpdateInput,
  ListLembretesResult,
  UpdateLembreteResult,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { LembreteRepository } from "../repositories/lembreteRepository.js";
import type { LembreteRow } from "../types/lembrete.js";
import type { AuditRecorder } from "./auditService.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";

type LembreteServiceDependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
  lembretes: LembreteRepository;
  // Opcional: sem ele não dá para validar a persona — um header de
  // persona é rejeitado com PERSONA_INVALIDA (ver personaService.ts).
  nutritionists?: NutritionistRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
};

export function createLembreteService({
  sessions,
  nutritionists,
  patients,
  lembretes,
  audit,
}: LembreteServiceDependencies) {
  return {
    async list(
      sessionId: string,
      patientId: string,
      personaAlvoId?: string | null
    ): Promise<ListLembretesResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const patient = await patients.findPatientOwner(ownerId, patientId);
      if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
      const rows = await lembretes.listByPacienteId(patientId);
      return { success: true, data: rows.map(toRecord) };
    },

    async create(
      sessionId: string,
      patientId: string,
      input: LembreteCreateInput,
      personaAlvoId?: string | null
    ): Promise<CreateLembreteResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const patient = await patients.findPatientOwner(ownerId, patientId);
      if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
      const row = await lembretes.createLembrete(patientId, ownerId, input);
      const record = toRecord(row);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "LEMBRETE_CRIADO",
        entidade: "lembrete",
        entidadeId: record.id,
        detalhes: comDetalhesPersona(dono, `${patient.nome} — ${record.titulo}`),
      });
      return { success: true, data: record };
    },

    async update(
      sessionId: string,
      lembreteId: string,
      input: LembreteUpdateInput,
      personaAlvoId?: string | null
    ): Promise<UpdateLembreteResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const existing = await lembretes.findOwned(ownerId, lembreteId);
      if (!existing) return { success: false, reason: "LEMBRETE_NOT_FOUND" };
      const row = await lembretes.updateLembrete(lembreteId, input);
      const record = toRecord(row);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "LEMBRETE_ATUALIZADO",
        entidade: "lembrete",
        entidadeId: record.id,
        detalhes: comDetalhesPersona(dono, record.titulo),
      });
      return { success: true, data: record };
    },

    async remove(
      sessionId: string,
      lembreteId: string,
      personaAlvoId?: string | null
    ): Promise<DeleteLembreteResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const existing = await lembretes.findOwned(ownerId, lembreteId);
      if (!existing) return { success: false, reason: "LEMBRETE_NOT_FOUND" };
      await lembretes.deleteLembrete(lembreteId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "LEMBRETE_EXCLUIDO",
        entidade: "lembrete",
        entidadeId: lembreteId,
        detalhes: comDetalhesPersona(dono, existing.titulo),
      });
      return { success: true };
    },
  };
}

export type LembreteService = ReturnType<typeof createLembreteService>;

/** Linha do Prisma (Date) para o registro da API (data em AAAA-MM-DD). */
function toRecord(row: LembreteRow): LembreteRecord {
  return {
    id: row.id,
    pacienteId: row.pacienteId,
    nutricionistaId: row.nutricionistaId,
    titulo: row.titulo,
    descricao: row.descricao,
    data: row.data ? row.data.toISOString().slice(0, 10) : null,
    concluido: row.concluido,
    criadoEm: row.criadoEm.toISOString(),
    atualizadoEm: row.atualizadoEm.toISOString(),
  };
}
