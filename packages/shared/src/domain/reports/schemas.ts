import { z } from "zod";
import { dataLancamentoSchema, mesSchema } from "../finance/schemas.js";
import { formaPagamentoSchema } from "../settings/schemas.js";

/** Período do relatório: intervalo de datas AAAA-MM-DD (inclusive). */
export const relatorioPeriodoQuerySchema = z
  .object({
    inicio: dataLancamentoSchema,
    fim: dataLancamentoSchema,
  })
  .refine((value) => value.fim >= value.inicio, {
    message: "A data final deve ser igual ou posterior à inicial.",
  });

export const motivoRiscoSchema = z.enum(["nunca_atendido", "sem_retorno"]);

export const pacienteEmRiscoSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  contato: z.string(),
  /** Última consulta concluída (AAAA-MM-DD) ou null se nunca atendido. */
  ultimaConsulta: dataLancamentoSchema.nullable(),
  /** Dias desde a última consulta concluída ou null se nunca atendido. */
  diasSemConsulta: z.number().int().min(0).nullable(),
  motivo: motivoRiscoSchema,
});

export const receitaPorMesSchema = z.object({
  mes: mesSchema,
  receita: z.number(),
});

export const receitaPorFormaPagamentoSchema = z.object({
  /** null = forma de pagamento não informada. */
  formaPagamento: formaPagamentoSchema.nullable(),
  total: z.number(),
});

export const consultorioResumoSchema = z.object({
  consultasRealizadas: z.number().int(),
  /** Pacientes cuja primeira consulta concluída cai no período. */
  novosPacientes: z.number().int(),
  /** Consultas concluídas do tipo "consulta_de_retorno". */
  retornos: z.number().int(),
  /** Retornos ÷ consultas realizadas (null sem consultas no período). */
  taxaRetorno: z.number().nullable(),
  /** Minutos agendados ÷ capacidade do expediente (null sem capacidade). */
  taxaOcupacao: z.number().nullable(),
  /** Consultas realizadas ÷ agendadas não canceladas (null sem agendamentos). */
  taxaComparecimento: z.number().nullable(),
  faltas: z.number().int(),
  cancelamentos: z.number().int(),
});

export const financeiroResumoSchema = z.object({
  /** Receitas com status pago no período. */
  receitaPaga: z.number(),
  receitaPorFormaPagamento: z.array(receitaPorFormaPagamentoSchema),
  /** Receitas de consultas pagas ÷ consultas realizadas (null sem consultas). */
  ticketMedioConsulta: z.number().nullable(),
  /** Receitas pendentes ou vencidas no período (ainda não recebidas). */
  aReceber: z.number(),
  aReceberQuantidade: z.number().int(),
  /** Receitas vencidas no período. */
  vencido: z.number(),
  vencidoQuantidade: z.number().int(),
});

export const visaoGeralSchema = z.object({
  inicio: dataLancamentoSchema,
  fim: dataLancamentoSchema,
  consultorio: consultorioResumoSchema,
  /** Receita paga por mês do período (meses sem receita entram com 0). */
  receitaPorMes: z.array(receitaPorMesSchema),
  financeiro: financeiroResumoSchema,
  pacientesEmRisco: z.array(pacienteEmRiscoSchema),
});

export const relatorioOverviewResponseSchema = z.object({
  relatorio: visaoGeralSchema,
});
