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
