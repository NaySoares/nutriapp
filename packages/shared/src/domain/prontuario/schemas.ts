import { z } from "zod";
import {
  ESPORTES_PRONTUARIO,
  FREQUENCIAS_PRONTUARIO,
  MAX_ALERGIAS_PRONTUARIO,
  NIVEIS_ATIVIDADE_PRONTUARIO,
} from "./constants.js";

const textoCurto = (max: number) =>
  z.string().trim().max(max).nullable().optional();

export const prontuarioRecordSchema = z.object({
  id: z.string().uuid(),
  pacienteId: z.string().uuid(),
  nivelAtividade: z.enum(NIVEIS_ATIVIDADE_PRONTUARIO).nullable(),
  esporte: z.enum(ESPORTES_PRONTUARIO).nullable(),
  frequenciaSemanal: z.enum(FREQUENCIAS_PRONTUARIO).nullable(),
  duracaoMediaMin: z.number().int().nullable(),
  tempoSentado: z.string().nullable(),
  sonoHoras: z.number().nullable(),
  aguaLitros: z.number().nullable(),
  alergias: z.array(z.string()),
  medicamentos: z.string().nullable(),
  precaucoes: z.string().nullable(),
  anamnese: z.string().nullable(),
  criadoEm: z.string().datetime({ offset: true }),
  atualizadoEm: z.string().datetime({ offset: true }),
});

// PUT /patients/:id/prontuario — cria o prontuário quando não existe e
// substitui os campos enviados quando existe (upsert). Campos ausentes
// (undefined) mantêm o valor atual; null limpa o campo. A tela envia o
// estado completo, então na prática todos os campos chegam juntos.
export const prontuarioUpsertSchema = z
  .object({
    nivelAtividade: z.enum(NIVEIS_ATIVIDADE_PRONTUARIO).nullable().optional(),
    esporte: z.enum(ESPORTES_PRONTUARIO).nullable().optional(),
    frequenciaSemanal: z.enum(FREQUENCIAS_PRONTUARIO).nullable().optional(),
    duracaoMediaMin: z.number().int().min(0).max(600).nullable().optional(),
    tempoSentado: textoCurto(40),
    sonoHoras: z.number().min(0).max(24).nullable().optional(),
    aguaLitros: z.number().min(0).max(15).nullable().optional(),
    alergias: z
      .array(z.string().trim().min(1).max(80))
      .max(MAX_ALERGIAS_PRONTUARIO)
      .optional(),
    medicamentos: textoCurto(2000),
    precaucoes: textoCurto(2000),
    anamnese: textoCurto(5000),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Informe ao menos um campo para atualizar.",
  });

export const prontuarioGetResponseSchema = z.object({
  prontuario: prontuarioRecordSchema.nullable(),
});

export const prontuarioUpsertResponseSchema = z.object({
  prontuario: prontuarioRecordSchema,
});
