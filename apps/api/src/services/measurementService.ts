import {
  calculateAge,
  calculateNutritionalMetrics,
  classificarImc,
  DEFAULT_ACTIVITY_FACTORS,
  DEFAULT_SETTINGS,
  type CircunferenciasInput,
  type CreateMeasurementResult,
  type DeleteMeasurementResult,
  type DobrasCutaneasInput,
  type ListMeasurementsResult,
  type MeasurementCreateInput,
  type MeasurementRecord as SharedMeasurementRecord,
  type MeasurementUpdateInput,
  type UpdateMeasurementResult,
} from "@salgaapp/shared";
import type { Prisma } from "@prisma/client";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { MeasurementRepository } from "../repositories/measurementRepository.js";
import { PatientRepository } from "../repositories/patientRepository.js";
import { SettingsRepository } from "../repositories/settingsRepository.js";
import { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { MeasurementRecord } from "../types/measurement.js";
import type { AuditRecorder } from "./auditService.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";
import { formatarDataBR, formatarUmaCasa } from "./auditDetails.js";

type MeasurementServiceDependencies = {
  sessions: SessionRepository;
  measurements: MeasurementRepository;
  patients: PatientRepository;
  settings: SettingsRepository;
  appointments: AppointmentRepository;
  // Opcional: sem ele não dá para validar a persona — um header de
  // persona é rejeitado com PERSONA_INVALIDA (ver personaService.ts).
  nutritionists?: NutritionistRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
};

export function createMeasurementService({
  sessions,
  nutritionists,
  measurements,
  patients,
  settings,
  appointments,
  audit,
}: MeasurementServiceDependencies) {
  return {
    async list(
      sessionId: string,
      patientId: string,
      personaAlvoId?: string | null
    ): Promise<ListMeasurementsResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const patient = await patients.findPatientOwner(ownerId, patientId);
      if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
      const rows = await measurements.listMeasurements(ownerId, patientId);
      return { success: true, data: rows.map(toRecord) };
    },

    async create(
      sessionId: string,
      patientId: string,
      input: MeasurementCreateInput,
      personaAlvoId?: string | null
    ): Promise<CreateMeasurementResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const patient = await patients.findPatientOwner(ownerId, patientId);
      if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
      if (input.consultaId !== undefined) {
        const appointment = await appointments.findAppointment(
          ownerId,
          input.consultaId,
        );
        if (!appointment || appointment.pacienteId !== patientId) {
          return { success: false, reason: "CONSULTA_NOT_FOUND" };
        }
      }

      const metrics = await calculateMetrics(
        settings,
        ownerId,
        patient,
        input.data,
        {
          pesoKg: input.pesoKg,
          alturaCm: input.alturaCm,
          nivelAtividade: input.nivelAtividade,
          circunferencias: input.circunferencias,
          dobrasCutaneas: input.dobrasCutaneas,
          formulaGordura: input.formulaGordura,
        },
      );

      const row = await measurements.createMeasurement(patientId, {
        data: new Date(`${input.data}T00:00:00.000Z`),
        pesoKg: input.pesoKg,
        alturaCm: input.alturaCm,
        circunferencias: toJsonValue(input.circunferencias),
        dobrasCutaneas: toJsonValue(input.dobrasCutaneas),
        nivelAtividade: input.nivelAtividade,
        ...metrics,
        aguaCorporalPct: input.aguaCorporalPct ?? null,
        gorduraVisceral: input.gorduraVisceral ?? null,
        massaMuscularKg: input.massaMuscularKg ?? null,
        observacao: input.observacao ?? null,
        consultaId: input.consultaId ?? null,
        registradoPorId: ownerId,
      });
      const record = toRecord(row);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "MEDICAO_CRIADA",
        entidade: "medicao",
        entidadeId: record.id,
        detalhes: comDetalhesPersona(dono, `${patient.nome} — ${formatarDataBR(record.data)}, ${record.pesoKg} kg (IMC ${formatarUmaCasa(record.imc)})`),
      });
      return { success: true, data: record };
    },

    async update(
      sessionId: string,
      measurementId: string,
      input: MeasurementUpdateInput,
      personaAlvoId?: string | null
    ): Promise<UpdateMeasurementResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const existing = await measurements.findMeasurement(
        ownerId,
        measurementId,
      );
      if (!existing) return { success: false, reason: "MEASUREMENT_NOT_FOUND" };
      const patient = await patients.findPatientOwner(
        ownerId,
        existing.pacienteId,
      );
      if (!patient) return { success: false, reason: "MEASUREMENT_NOT_FOUND" };

      // null desvincula; undefined mantém o vínculo atual.
      const consultaId =
        input.consultaId === undefined
          ? existing.consultaId
          : input.consultaId;
      if (consultaId !== null) {
        const appointment = await appointments.findAppointment(
          ownerId,
          consultaId,
        );
        if (!appointment || appointment.pacienteId !== existing.pacienteId) {
          return { success: false, reason: "CONSULTA_NOT_FOUND" };
        }
      }

      const values = {
        data: input.data ?? formatDate(existing.data),
        pesoKg: input.pesoKg ?? existing.pesoKg.toNumber(),
        alturaCm: input.alturaCm ?? existing.alturaCm.toNumber(),
        nivelAtividade:
          input.nivelAtividade ??
          (existing.nivelAtividade as MeasurementCreateInput["nivelAtividade"]),
        circunferencias:
          input.circunferencias ??
          (existing.circunferencias as CircunferenciasInput | null ??
            undefined),
        dobrasCutaneas:
          input.dobrasCutaneas ??
          (existing.dobrasCutaneas as DobrasCutaneasInput | null ?? undefined),
        formulaGordura:
          input.formulaGordura ??
          (existing.formulaGordura as MeasurementCreateInput["formulaGordura"]),
        aguaCorporalPct:
          input.aguaCorporalPct ?? existing.aguaCorporalPct?.toNumber() ?? null,
        gorduraVisceral:
          input.gorduraVisceral ?? existing.gorduraVisceral?.toNumber() ?? null,
        massaMuscularKg:
          input.massaMuscularKg ?? existing.massaMuscularKg?.toNumber() ?? null,
      };

      const metrics = await calculateMetrics(
        settings,
        ownerId,
        patient,
        values.data,
        values,
      );

      const row = await measurements.updateMeasurement(
        ownerId,
        measurementId,
        {
          data: new Date(`${values.data}T00:00:00.000Z`),
          pesoKg: values.pesoKg,
          alturaCm: values.alturaCm,
          circunferencias: toJsonValue(values.circunferencias),
          dobrasCutaneas: toJsonValue(values.dobrasCutaneas),
          nivelAtividade: values.nivelAtividade,
          ...metrics,
          aguaCorporalPct: values.aguaCorporalPct,
          gorduraVisceral: values.gorduraVisceral,
          massaMuscularKg: values.massaMuscularKg,
          observacao:
            input.observacao === undefined
              ? existing.observacao
              : (input.observacao === "" ? null : input.observacao),
          consultaId,
        },
      );
      if (!row) return { success: false, reason: "MEASUREMENT_NOT_FOUND" };
      const record = toRecord(row);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "MEDICAO_ATUALIZADA",
        entidade: "medicao",
        entidadeId: record.id,
        detalhes: comDetalhesPersona(dono, `${patient.nome} — ${formatarDataBR(record.data)}, ${record.pesoKg} kg (IMC ${formatarUmaCasa(record.imc)})`),
      });
      return { success: true, data: record };
    },

    async remove(
      sessionId: string,
      measurementId: string,
      personaAlvoId?: string | null
    ): Promise<DeleteMeasurementResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const existing = await measurements.findMeasurement(
        ownerId,
        measurementId,
      );
      if (!existing) return { success: false, reason: "MEASUREMENT_NOT_FOUND" };
      const patient = await patients.findPatientOwner(
        ownerId,
        existing.pacienteId,
      );
      const removed = await measurements.deleteMeasurement(
        ownerId,
        measurementId,
      );
      if (!removed) return { success: false, reason: "MEASUREMENT_NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "MEDICAO_EXCLUIDA",
        entidade: "medicao",
        entidadeId: measurementId,
        detalhes: comDetalhesPersona(dono, `${patient?.nome ?? "Paciente"} — ${formatarDataBR(formatDate(existing.data))}, ${existing.pesoKg.toNumber()} kg`),
      });
      return { success: true };
    },
  };
}

async function calculateMetrics(
  settings: SettingsRepository,
  ownerId: string,
  patient: { dataNascimento: string; sexo: "M" | "F" },
  data: string,
  input: {
    pesoKg: number;
    alturaCm: number;
    nivelAtividade: MeasurementCreateInput["nivelAtividade"];
    circunferencias?: CircunferenciasInput;
    dobrasCutaneas?: DobrasCutaneasInput;
    formulaGordura?: MeasurementCreateInput["formulaGordura"];
  },
) {
  const config = await settings.findNutritionistSettings(ownerId);
  const formula = config?.formulaPadrao ?? DEFAULT_SETTINGS.formulaPadrao;
  const fatores = config?.fatoresAtividade ?? DEFAULT_SETTINGS.fatoresAtividade;
  const fator =
    fatores[input.nivelAtividade] ??
    DEFAULT_ACTIVITY_FACTORS[input.nivelAtividade];

  return calculateNutritionalMetrics({
    pesoKg: input.pesoKg,
    alturaCm: input.alturaCm,
    idade: calculateAge(patient.dataNascimento, data),
    sexo: patient.sexo,
    formula,
    fatorAtividade: fator,
    circunferencias: input.circunferencias,
    dobrasCutaneas: input.dobrasCutaneas,
    formulaGordura: input.formulaGordura,
  });
}

/**
 * Converte o objeto de entrada para JSON válido do Prisma, descartando
 * chaves undefined (o Prisma rejeita undefined dentro de Json).
 */
function toJsonValue(
  value: CircunferenciasInput | DobrasCutaneasInput | undefined,
): Prisma.InputJsonValue | undefined {
  if (value === undefined) return undefined;
  const entries = Object.entries(value).filter(
    ([, entry]) => entry !== undefined,
  );
  return Object.fromEntries(entries) as Prisma.InputJsonValue;
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Linha do Prisma (Decimal/Date/Json) para o registro da API (números). */
function toRecord(row: MeasurementRecord): SharedMeasurementRecord {
  return {
    id: row.id,
    pacienteId: row.pacienteId,
    data: formatDate(row.data),
    pesoKg: row.pesoKg.toNumber(),
    alturaCm: row.alturaCm.toNumber(),
    circunferencias: (row.circunferencias as CircunferenciasInput | null) ?? null,
    dobrasCutaneas: (row.dobrasCutaneas as DobrasCutaneasInput | null) ?? null,
    nivelAtividade:
      row.nivelAtividade as SharedMeasurementRecord["nivelAtividade"],
    tmbKcal: row.tmbKcal.toNumber(),
    getKcal: row.getKcal.toNumber(),
    imc: row.imc.toNumber(),
    classificacaoImc: classificarImc(row.imc.toNumber()),
    rcq: row.rcq?.toNumber() ?? null,
    percentualGordura: row.percentualGordura?.toNumber() ?? null,
    massaMagraKg: row.massaMagraKg?.toNumber() ?? null,
    massaGordaKg: row.massaGordaKg?.toNumber() ?? null,
    formulaUsada: row.formulaUsada as SharedMeasurementRecord["formulaUsada"],
    fatorUsado: row.fatorUsado.toNumber(),
    formulaGordura:
      row.formulaGordura as SharedMeasurementRecord["formulaGordura"],
    aguaCorporalPct: row.aguaCorporalPct?.toNumber() ?? null,
    gorduraVisceral: row.gorduraVisceral?.toNumber() ?? null,
    massaMuscularKg: row.massaMuscularKg?.toNumber() ?? null,
    observacao: row.observacao,
    consultaId: row.consultaId,
    registradoPorId: row.registradoPorId,
    criadoEm: row.criadoEm.toISOString(),
    atualizadoEm: row.atualizadoEm.toISOString(),
  };
}

export type MeasurementService = ReturnType<typeof createMeasurementService>;
