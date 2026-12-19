import { z } from "zod";
import { senhaNovaSchema } from "../auth/passwordPolicy.js";
import {
  ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS,
  ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS,
  HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS,
  HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS,
} from "./constants.js";

export const formulaSchema = z.enum([
  "mifflin",
  "harris_benedict",
]);

export const defaultFormulaSchema = formulaSchema;

export const activityLevelSchema = z.enum([
  "sedentario",
  "leve",
  "moderado",
  "ativo",
  "muito_ativo",
]);

// ---------- Consultório ----------

/** Hora no formato HH:mm (24h). */
export const horaSchema = z.string().regex(
  /^([01]\d|2[0-3]):[0-5]\d$/,
  "Informe a hora no formato HH:mm.",
);

/** Dia da semana: 0 = domingo, 6 = sábado. */
export const diaSemanaSchema = z.number().int().min(0).max(6);

/** Dias de atendimento: ao menos 1, sem repetição. */
export const diasAtendimentoSchema = z
  .array(diaSemanaSchema)
  .min(1)
  .max(7)
  .refine((dias) => new Set(dias).size === dias.length, {
    message: "Os dias de atendimento não podem se repetir.",
  });

export const formaPagamentoSchema = z.enum([
  "pix",
  "dinheiro",
  "cartao_credito",
  "cartao_debito",
]);

export const primeiroDiaSemanaSchema = z.enum(["domingo", "segunda"]);
export type PrimeiroDiaSemana = z.infer<typeof primeiroDiaSemanaSchema>;

// ---------- Lembretes ----------

export const lembreteCanalSchema = z.enum(["sistema", "email", "ambos"]);
export type LembreteCanal = z.infer<typeof lembreteCanalSchema>;

const lembreteComAntecedenciaSchema = z.object({
  ativo: z.boolean(),
  canal: lembreteCanalSchema,
  /** Horas antes do evento para disparar o lembrete. */
  antecedenciaHoras: z.number().int().min(0).max(168),
});

const lembreteSimplesSchema = z.object({
  ativo: z.boolean(),
  canal: lembreteCanalSchema,
});

export const lembretesSchema = z.object({
  consulta: lembreteComAntecedenciaSchema,
  retorno: lembreteComAntecedenciaSchema,
  fechamentoMes: lembreteSimplesSchema,
});

// ---------- Configurações ----------

export const fatoresAtividadeSchema = z.object({
  sedentario: z.number().positive(),
  leve: z.number().positive(),
  moderado: z.number().positive(),
  ativo: z.number().positive(),
  muito_ativo: z.number().positive(),
});

/**
 * Forma completa das configurações (o que a API devolve): todos os campos
 * presentes, com os padrões aplicados quando o nutricionista nunca configurou.
 */
export const settingsSchema = z.object({
  formulaPadrao: formulaSchema,
  fatoresAtividade: fatoresAtividadeSchema,
  timezone: z.string(),
  valorConsultaBase: z.number().positive().max(100000).nullable(),
  valorRetornoBase: z.number().positive().max(100000).nullable(),
  /** Quando true, o valor do retorno espelha o valor base da consulta. */
  valorRetornoUsaBase: z.boolean(),
  horaInicioExpediente: horaSchema,
  horaFimExpediente: horaSchema,
  diasAtendimento: diasAtendimentoSchema,
  duracaoConsultaPadraoMin: z.number().int().min(15).max(240),
  intervaloEntreConsultasMin: z.number().int().min(0).max(120),
  formasPagamento: z.array(formaPagamentoSchema),
  primeiroDiaSemana: primeiroDiaSemanaSchema,
  lembretes: lembretesSchema,
  intervaloRetornoPadraoDias: z.number().int().min(1).max(365),
  /** Horas antes da consulta a partir das quais o cancelamento pede confirmação. 0 desativa o aviso. No aplicativo, é o prazo para o paciente cancelar ou remarcar. */
  avisoCancelamentoHoras: z.number().int().min(0).max(168),
  /** Antecedência mínima (horas) para o paciente marcar ou remarcar pelo aplicativo. 0 permite o próximo horário livre. */
  antecedenciaMarcacaoPacienteHoras: z
    .number()
    .int()
    .min(ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS)
    .max(ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS),
  /** Até quantos dias à frente o paciente pode marcar pelo aplicativo. */
  horizonteMarcacaoPacienteDias: z
    .number()
    .int()
    .min(HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS)
    .max(HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS),
});

/** Resposta de GET /me/settings e PATCH /me/settings. */
export const settingsResponseSchema = z.object({
  configuracoes: settingsSchema,
});
export type SettingsResponse = z.infer<typeof settingsResponseSchema>;

/**
 * Campos graváveis na criação das configurações (valores iniciais do
 * cadastro). Todos opcionais: o que não for informado usa o padrão.
 */
export const settingsCreateSchema = z.object({
  timezone: z.string(),
  formulaPadrao: z.string().trim().optional(),
  fatoresAtividade: z.record(z.unknown()).nullable().default(null),
  valorConsultaBase: z.number().positive().max(100000).nullable().optional(),
  valorRetornoBase: z.number().positive().max(100000).nullable().optional(),
  valorRetornoUsaBase: z.boolean().optional(),
  horaInicioExpediente: horaSchema.optional(),
  horaFimExpediente: horaSchema.optional(),
  diasAtendimento: diasAtendimentoSchema.optional(),
  duracaoConsultaPadraoMin: z.number().int().min(15).max(240).optional(),
  intervaloEntreConsultasMin: z.number().int().min(0).max(120).optional(),
  formasPagamento: z.array(formaPagamentoSchema).optional(),
  primeiroDiaSemana: primeiroDiaSemanaSchema.optional(),
  lembretes: z.record(z.unknown()).nullable().default(null),
  intervaloRetornoPadraoDias: z.number().int().min(1).max(365).optional(),
  avisoCancelamentoHoras: z.number().int().min(0).max(168).optional(),
  antecedenciaMarcacaoPacienteHoras: z
    .number()
    .int()
    .min(ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS)
    .max(ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS)
    .optional(),
  horizonteMarcacaoPacienteDias: z
    .number()
    .int()
    .min(HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS)
    .max(HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS)
    .optional(),
});

/**
 * Atualização parcial: aceita qualquer subconjunto dos campos (ao contrário
 * do `settingsSchema`, que exige a forma completa). Pelo menos um campo é
 * obrigatório.
 */
export const settingsUpdateSchema = settingsCreateSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    { message: "Informe ao menos um campo para atualizar." }
  );

/** Troca de senha: exige a senha atual; a nova segue a política do cadastro (ver passwordPolicy). */
export const changePasswordSchema = z.object({
  senhaAtual: z.string().min(1, "Informe a senha atual.").max(128),
  senhaNova: senhaNovaSchema("A nova senha"),
});

/**
 * Troca de e-mail (PR 2 — B7): o pedido vai para o endereço novo, que
 * confirma pelo link. Exige a senha atual (ver docs/decisoes.md): a
 * sessão aberta num computador desbloqueado não prova identidade.
 */
export const emailChangeRequestSchema = z.object({
  novoEmail: z.string().trim().email().max(320),
  senhaAtual: z.string().min(1, "Informe a senha atual.").max(128),
});

/** Confirmação da troca de e-mail: o token vem do link enviado ao endereço novo. */
export const emailChangeConfirmSchema = z.object({
  token: z.string().min(32).max(256),
});

/**
 * Cancelamento da troca pelo endereço ANTIGO (modelo 2, reversível por
 * 24h — ver docs/decisoes.md): o token vem do link "Não fui eu" do
 * aviso enviado ao e-mail antigo. Mesmo formato do token de confirmação.
 */
export const emailChangeCancelSchema = z.object({
  token: z.string().min(32).max(256),
});
