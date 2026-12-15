import { z } from "zod";
import { formaPagamentoSchema } from "../settings/schemas.js";

export const tipoLancamentoSchema = z.enum(["receita", "despesa"]);

/**
 * Status efetivo do lançamento, como a API devolve: "vencido" é derivado
 * (pendente com vencimento passado) e nunca é gravado no banco.
 */
export const statusLancamentoSchema = z.enum(["pago", "pendente", "vencido"]);

/** Valores de status que o banco aceita gravar. */
export const statusLancamentoArmazenadoSchema = z.enum(["pago", "pendente"]);

/** Data no formato AAAA-MM-DD, com dia válido no calendário. */
export const dataLancamentoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use o formato AAAA-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "Data inválida.");

/** Mês no formato AAAA-MM. */
export const mesSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "Use o formato AAAA-MM.");

/**
 * Código verificador do recibo (layout R1): "SALG-" + 20 caracteres
 * base32 (A-Z, 2-7) agrupados de 4 em 4 — 100 bits aleatórios, gerados
 * pela API com `crypto.randomBytes` e persistidos no lançamento. Não é
 * sequencial nem enumerável; a página pública de conferência só aceita
 * o código exato (normalização em `normalizarCodigoVerificadorRecibo`).
 */
export const codigoVerificadorReciboSchema = z
  .string()
  .regex(/^SALG(-[A-Z2-7]{4}){5}$/, "Código verificador inválido.");

/**
 * Número da NFS-e emitida por fora (prefeitura), informado à mão no
 * financeiro. O SalgaApp não emite NFS-e — só registra a referência
 * para o recibo citar. Texto vazio vira null (limpar o campo).
 */
export const nfseNumeroSchema = z
  .string()
  .trim()
  .max(40, "O número da NFS-e deve ter no máximo 40 caracteres.")
  .transform((value) => (value.length > 0 ? value : null))
  .nullable()
  .optional();

/** Link da NFS-e (consulta na prefeitura): só http/https, vazio vira null. */
export const nfseUrlSchema = z
  .string()
  .trim()
  .max(500, "O link da NFS-e deve ter no máximo 500 caracteres.")
  .refine((value) => {
    if (value.length === 0) return true;
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Informe um link válido (http ou https) para a NFS-e.")
  .transform((value) => (value.length > 0 ? value : null))
  .nullable()
  .optional();

export const lancamentoCreateSchema = z.object({
  tipo: tipoLancamentoSchema,
  descricao: z.string().trim().min(1, "Informe a descrição.").max(200),
  valor: z.number().positive("O valor deve ser maior que zero.").max(100000),
  data: dataLancamentoSchema,
  /** Vencimento: quando ausente, usa a própria data do lançamento. */
  dataVencimento: dataLancamentoSchema.optional(),
  categoria: z.string().trim().min(1, "Informe a categoria.").max(80),
  /** Forma de pagamento pode ficar sem informar (ex.: pendência "a combinar"). */
  formaPagamento: formaPagamentoSchema.nullable().optional(),
  /** Status inicial: quando ausente, nasce pendente. */
  status: statusLancamentoArmazenadoSchema.optional(),
  pacienteId: z.string().uuid().nullable().optional(),
  /** NFS-e emitida por fora (opcional): número e link de consulta. */
  nfseNumero: nfseNumeroSchema,
  nfseUrl: nfseUrlSchema,
});

export const lancamentoUpdateSchema = lancamentoCreateSchema.partial().refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  { message: "Informe ao menos um campo para atualizar." },
);

export const lancamentoIdSchema = z.string().uuid();

export const lancamentoListQuerySchema = z.object({
  mes: mesSchema.optional(),
  /** Intervalo de datas (AAAA-MM-DD) — quando informado, tem precedência sobre `mes`. */
  inicio: dataLancamentoSchema.optional(),
  fim: dataLancamentoSchema.optional(),
  tipo: tipoLancamentoSchema.optional(),
  /** Filtra pelo status efetivo (vencido já é considerado aqui). */
  status: statusLancamentoSchema.optional(),
  formaPagamento: formaPagamentoSchema.optional(),
  /** Busca na descrição, no nome do paciente e no nome salvo do lançamento. */
  q: z.string().trim().max(120).optional(),
});

export const resumoFinanceiroQuerySchema = z.object({
  mes: mesSchema.optional(),
});

/** Dados do fechamento financeiro enviados ao concluir uma consulta. */
export const conclusaoFinanceiraSchema = z.object({
  valor: z.number().positive("Informe o valor da consulta.").max(100000),
  formaPagamento: formaPagamentoSchema,
  status: statusLancamentoArmazenadoSchema,
});

export const lancamentoRecordSchema = z.object({
  id: z.string().uuid(),
  nutricionistaId: z.string().uuid(),
  tipo: tipoLancamentoSchema,
  descricao: z.string(),
  valor: z.number(),
  data: dataLancamentoSchema,
  dataVencimento: dataLancamentoSchema,
  categoria: z.string(),
  formaPagamento: formaPagamentoSchema.nullable(),
  status: statusLancamentoSchema,
  pacienteId: z.string().uuid().nullable(),
  pacienteNome: z.string().nullable(),
  agendamentoId: z.string().uuid().nullable(),
  /**
   * Código verificador do recibo: null até a primeira emissão do recibo
   * (lançamentos antigos ganham o código ao emitir, e ele nunca muda).
   */
  codigoVerificadorRecibo: codigoVerificadorReciboSchema.nullable(),
  nfseNumero: z.string().nullable(),
  nfseUrl: z.string().nullable(),
  criadoEm: z.coerce.date(),
  atualizadoEm: z.coerce.date(),
});

export const lancamentoListResponseSchema = z.object({
  lancamentos: z.array(lancamentoRecordSchema),
});

export const resumoFinanceiroSchema = z.object({
  mes: mesSchema,
  /** Receitas com status pago no mês. */
  receitas: z.number(),
  /** Despesas com status pago no mês. */
  despesas: z.number(),
  /** Receitas pagas menos despesas pagas. */
  saldo: z.number(),
  /** Receitas pendentes ou vencidas no mês (ainda não recebidas). */
  aReceber: z.number(),
  aReceberQuantidade: z.number().int(),
  /** Receitas vencidas no mês. */
  vencido: z.number(),
  vencidoQuantidade: z.number().int(),
});

export const resumoFinanceiroResponseSchema = z.object({
  resumo: resumoFinanceiroSchema,
});

/** Quantidade de meses da evolução (1 a 12). */
export const evolucaoFinanceiraQuerySchema = z.object({
  meses: z.coerce.number().int().min(1).max(12).default(12),
});

export const evolucaoMesSchema = z.object({
  mes: mesSchema,
  /** Receitas com status pago no mês. */
  receitas: z.number(),
  /** Despesas com status pago no mês. */
  despesas: z.number(),
});

export const evolucaoFinanceiraResponseSchema = z.object({
  evolucao: z.array(evolucaoMesSchema),
});

/** Dia do mês em que a despesa recorrente vence (1 a 31). */
export const diaVencimentoSchema = z
  .number()
  .int("O dia do vencimento deve ser um número inteiro.")
  .min(1, "O dia do vencimento deve ser entre 1 e 31.")
  .max(31, "O dia do vencimento deve ser entre 1 e 31.");

export const despesaRecorrenteCreateSchema = z.object({
  descricao: z.string().trim().min(1, "Informe a descrição.").max(200),
  valor: z.number().positive("O valor deve ser maior que zero.").max(100000),
  categoria: z.string().trim().min(1, "Informe a categoria.").max(80),
  /** Forma de pagamento pode ficar sem informar. */
  formaPagamento: formaPagamentoSchema.nullable().optional(),
  diaVencimento: diaVencimentoSchema,
});

export const despesaRecorrenteUpdateSchema =
  despesaRecorrenteCreateSchema.partial().extend({
    /** Pausar/retomar a recorrência sem excluí-la. */
    ativa: z.boolean().optional(),
  }).refine((value) => Object.values(value).some((field) => field !== undefined),
    { message: "Informe ao menos um campo para atualizar." },
  );

export const despesaRecorrenteIdSchema = z.string().uuid();

export const despesaRecorrenteRecordSchema = z.object({
  id: z.string().uuid(),
  nutricionistaId: z.string().uuid(),
  descricao: z.string(),
  valor: z.number(),
  categoria: z.string(),
  formaPagamento: formaPagamentoSchema.nullable(),
  diaVencimento: z.number().int(),
  ativa: z.boolean(),
  criadoEm: z.coerce.date(),
  atualizadoEm: z.coerce.date(),
});

export const despesaRecorrenteListResponseSchema = z.object({
  recorrencias: z.array(despesaRecorrenteRecordSchema),
});

/** Corpo da conferência pública do recibo (sem login). */
export const verificarReciboSchema = z.object({
  codigo: z.string().trim().min(1).max(60),
});

/**
 * Resposta pública mínima da conferência do recibo (LGPD): só o que já
 * está impresso no recibo — profissional (nome com prefixo e CRN),
 * valor, data, número do recibo e iniciais do paciente. Sem nome
 * completo do paciente, sem descrição/categoria e sem dado de saúde.
 * "cancelado" = o código existe, mas o lançamento deixou de ser uma
 * receita paga (ex.: voltou para pendente); código inexistente ou de
 * lançamento excluído responde o erro genérico, sem confirmar nada.
 */
export const reciboVerificadoSchema = z.object({
  status: z.enum(["valido", "cancelado"]),
  numero: z.string(),
  profissionalNome: z.string(),
  crn: z.string().nullable(),
  valor: z.number(),
  data: dataLancamentoSchema,
  pacienteIniciais: z.string().nullable(),
  nfseNumero: z.string().nullable(),
});

export const verificarReciboResponseSchema = z.object({
  recibo: reciboVerificadoSchema,
});
