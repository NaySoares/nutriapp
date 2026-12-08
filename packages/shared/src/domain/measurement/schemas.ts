import { z } from "zod";
import { activityLevelSchema } from "../settings/schemas.js";

/** Hoje (UTC, AAAA-MM-DD) para a validação de data futura. */
const hojeIso = (): string => new Date().toISOString().slice(0, 10);

/** Circunferências em cm: cintura, quadril, braço e coxa. */
export const circunferenciasSchema = z.object({
  cintura: z.number().positive().max(300).optional(),
  quadril: z.number().positive().max(300).optional(),
  braco: z.number().positive().max(300).optional(),
  coxa: z.number().positive().max(300).optional(),
});

/**
 * Dobras cutâneas em mm. As 4 são necessárias para o % de gordura
 * (Jackson & Pollock 4 dobras e Faulkner); Jackson & Pollock 7 dobras
 * exige também peitoral, axilar média e coxa. Com menos que isso o
 * cálculo devolve null.
 */
export const dobrasCutaneasSchema = z.object({
  tricipital: z.number().positive().max(100).optional(),
  subescapular: z.number().positive().max(100).optional(),
  supraIliaca: z.number().positive().max(100).optional(),
  abdominal: z.number().positive().max(100).optional(),
  peitoral: z.number().positive().max(100).optional(),
  axilarMedia: z.number().positive().max(100).optional(),
  coxa: z.number().positive().max(100).optional(),
});

/** Fórmula de % de gordura corporal a partir das dobras cutâneas. */
export const formulaGorduraSchema = z.enum([
  "jackson_pollock_4",
  "jackson_pollock_7",
  "faulkner",
]);

export const classificacaoImcSchema = z.enum([
  "baixo_peso",
  "eutrofico",
  "sobrepeso",
  "obesidade",
]);

const measurementCreateBaseSchema = z.object({
  data: z.string().date(),
  pesoKg: z.number().min(2).max(500),
  alturaCm: z.number().min(50).max(250),
  circunferencias: circunferenciasSchema.optional(),
  dobrasCutaneas: dobrasCutaneasSchema.optional(),
  nivelAtividade: activityLevelSchema,
  /** Fórmula de % de gordura. Padrão: Jackson & Pollock, 4 dobras. */
  formulaGordura: formulaGorduraSchema.optional(),
  /** Bioimpedância (valores do aparelho, digitados, não calculados). */
  aguaCorporalPct: z.number().min(20).max(80).optional(),
  gorduraVisceral: z.number().min(1).max(60).optional(),
  massaMuscularKg: z.number().min(5).max(200).optional(),
  observacao: z.string().trim().max(500).optional(),
  /** Vínculo opcional com a consulta em que a medição foi feita. */
  consultaId: z.string().uuid().optional(),
});

export const measurementCreateSchema = measurementCreateBaseSchema.refine(
  (value) => value.data <= hojeIso(),
  { message: "A data da medição não pode ser futura.", path: ["data"] },
);

export const measurementUpdateSchema = measurementCreateBaseSchema
  .partial()
  .extend({
    /** null desvincula a medição da consulta. */
    consultaId: z.string().uuid().nullable().optional(),
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    { message: "Informe ao menos um campo para atualizar." },
  )
  .refine(
    (value) => value.data === undefined || value.data <= hojeIso(),
    { message: "A data da medição não pode ser futura.", path: ["data"] },
  );

export const measurementIdSchema = z.string().uuid();

/**
 * Medição como a API devolve: valores calculados já resolvidos (números),
 * data em AAAA-MM-DD e campos anuláveis quando o dado não existe
 * (RCQ sem cintura/quadril, % de gordura sem as 4 dobras).
 */
export const measurementRecordSchema = z.object({
  id: z.string().uuid(),
  pacienteId: z.string().uuid(),
  data: z.string().date(),
  pesoKg: z.number(),
  alturaCm: z.number(),
  circunferencias: circunferenciasSchema.nullable(),
  dobrasCutaneas: dobrasCutaneasSchema.nullable(),
  nivelAtividade: activityLevelSchema,
  tmbKcal: z.number(),
  getKcal: z.number(),
  imc: z.number(),
  classificacaoImc: classificacaoImcSchema,
  rcq: z.number().nullable(),
  percentualGordura: z.number().nullable(),
  massaMagraKg: z.number().nullable(),
  massaGordaKg: z.number().nullable(),
  formulaUsada: z.enum(["mifflin", "harris_benedict"]),
  fatorUsado: z.number(),
  /** Fórmula de % de gordura usada nesta medição. */
  formulaGordura: formulaGorduraSchema,
  /** Bioimpedância (valores do aparelho). null quando não informado. */
  aguaCorporalPct: z.number().nullable(),
  gorduraVisceral: z.number().nullable(),
  massaMuscularKg: z.number().nullable(),
  observacao: z.string().nullable(),
  consultaId: z.string().uuid().nullable(),
  registradoPorId: z.string().uuid().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
