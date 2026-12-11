import type {
  GetProntuarioResult,
  ProntuarioRecord,
  ProntuarioUpsertInput,
  UpsertProntuarioResult,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { ProntuarioRepository } from "../repositories/prontuarioRepository.js";
import type { ProntuarioRow } from "../types/prontuario.js";
import type { AuditRecorder } from "./auditService.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";

type ProntuarioServiceDependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
  prontuarios: ProntuarioRepository;
  // Opcional: sem ele não dá para validar a persona — um header de
  // persona é rejeitado com PERSONA_INVALIDA (ver personaService.ts).
  nutritionists?: NutritionistRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
};

export function createProntuarioService({
  sessions,
  nutritionists,
  patients,
  prontuarios,
  audit,
}: ProntuarioServiceDependencies) {
  return {
    async get(
      sessionId: string,
      patientId: string,
      personaAlvoId?: string | null
    ): Promise<GetProntuarioResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const patient = await patients.findPatientOwner(ownerId, patientId);
      if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
      const row = await prontuarios.findByPacienteId(patientId);
      return { success: true, data: row ? toRecord(row) : null };
    },

    async upsert(
      sessionId: string,
      patientId: string,
      input: ProntuarioUpsertInput,
      personaAlvoId?: string | null
    ): Promise<UpsertProntuarioResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const patient = await patients.findPatientOwner(ownerId, patientId);
      if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
      const row = await prontuarios.upsertByPacienteId(patientId, input);
      const record = toRecord(row);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PRONTUARIO_ATUALIZADO",
        entidade: "prontuario",
        entidadeId: patientId,
        detalhes: comDetalhesPersona(dono, patient.nome),
      });
      return { success: true, data: record };
    },
  };
}

export type ProntuarioService = ReturnType<typeof createProntuarioService>;

/** Linha do Prisma (Decimal/Json) para o registro da API. */
function toRecord(row: ProntuarioRow): ProntuarioRecord {
  const alergias = Array.isArray(row.alergias)
    ? row.alergias.filter(
        (item): item is string => typeof item === "string",
      )
    : [];
  return {
    id: row.id,
    pacienteId: row.pacienteId,
    nivelAtividade: row.nivelAtividade as ProntuarioRecord["nivelAtividade"],
    esporte: row.esporte as ProntuarioRecord["esporte"],
    frequenciaSemanal:
      row.frequenciaSemanal as ProntuarioRecord["frequenciaSemanal"],
    duracaoMediaMin: row.duracaoMediaMin,
    tempoSentado: row.tempoSentado,
    sonoHoras: row.sonoHoras?.toNumber() ?? null,
    aguaLitros: row.aguaLitros?.toNumber() ?? null,
    alergias,
    medicamentos: row.medicamentos,
    precaucoes: row.precaucoes,
    anamnese: row.anamnese,
    criadoEm: row.criadoEm.toISOString(),
    atualizadoEm: row.atualizadoEm.toISOString(),
  };
}
