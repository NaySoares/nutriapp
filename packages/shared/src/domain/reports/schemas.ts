import { z } from "zod";
import { dataLancamentoSchema, mesSchema } from "../finance/schemas.js";
import { formaPagamentoSchema } from "../settings/schemas.js";
import {
  atendimentosSchema,
} from "../appointments/schemas.js";
import {
  STATUS_AGENDAMENTO,
  TIPOS_CONSULTA,
} from "../appointments/constants.js";
import { sexSchema } from "../patient/schemas.js";
import {
  circunferenciasSchema,
  formulaGorduraSchema,
} from "../measurement/schemas.js";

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

/**
 * Perfil clínico dos pacientes ativos: distribuição do último IMC
 * registrado de cada paciente (classificação OMS) + quantos ainda não
 * têm nenhuma medição. O último IMC é o da medição mais recente.
 */
export const perfilClinicoSchema = z.object({
  /** Pacientes ativos (não arquivados). */
  totalPacientes: z.number().int(),
  /** Pacientes ativos com ao menos uma medição. */
  comMedicao: z.number().int(),
  /** Pacientes ativos sem nenhuma medição. */
  semMedicao: z.number().int(),
  baixoPeso: z.number().int(),
  eutrofico: z.number().int(),
  sobrepeso: z.number().int(),
  obesidade: z.number().int(),
});

export const perfilClinicoResponseSchema = z.object({
  perfil: perfilClinicoSchema,
});

/**
 * Uma medição do paciente, como registrada na tabela `medicoes` (lida
 * direto de lá — o CRUD de medições está desativado, ver docs/decisoes.md).
 */
/**
 * Medição no relatório do paciente: valores calculados e bioimpedância,
 * para a evolução detalhada no PDF. Campos anuláveis quando o dado não
 * existe na medição (RCQ sem cintura/quadril, % de gordura sem as
 * dobras exigidas, bioimpedância não informada).
 */
export const medicaoRelatorioSchema = z.object({
  data: dataLancamentoSchema,
  pesoKg: z.number(),
  alturaCm: z.number(),
  imc: z.number(),
  tmbKcal: z.number(),
  getKcal: z.number(),
  circunferencias: circunferenciasSchema.nullable(),
  rcq: z.number().nullable(),
  percentualGordura: z.number().nullable(),
  massaMagraKg: z.number().nullable(),
  massaGordaKg: z.number().nullable(),
  formulaGordura: formulaGorduraSchema,
  aguaCorporalPct: z.number().nullable(),
  gorduraVisceral: z.number().nullable(),
  massaMuscularKg: z.number().nullable(),
});

/**
 * Evolução clínica média do período: variação média (última − primeira
 * medição do período) de peso e IMC, calculada só sobre os pacientes com
 * ao menos duas medições no período.
 */
export const evolucaoClinicaSchema = z.object({
  inicio: dataLancamentoSchema,
  fim: dataLancamentoSchema,
  /** Pacientes com ao menos uma medição no período. */
  pacientesComMedicoes: z.number().int(),
  /** Pacientes com ao menos duas medições no período (evolução calculável). */
  pacientesComEvolucao: z.number().int(),
  /** Média das variações de peso em kg (null sem paciente com evolução). */
  variacaoMediaPesoKg: z.number().nullable(),
  /** Média das variações de IMC (null sem paciente com evolução). */
  variacaoMediaImc: z.number().nullable(),
});

export const evolucaoClinicaResponseSchema = z.object({
  evolucao: evolucaoClinicaSchema,
});

export const consultaRelatorioPacienteSchema = z.object({
  data: dataLancamentoSchema,
  horario: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  tipoConsulta: z.enum(TIPOS_CONSULTA),
  atendimento: atendimentosSchema,
  status: z.enum(STATUS_AGENDAMENTO),
});

export const pacienteRelatorioSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  /** DD/MM/AAAA, como no cadastro do paciente. */
  dataNascimento: z.string(),
  sexo: sexSchema,
  contato: z.string(),
  email: z.string().nullable(),
  telefone: z.string().nullable(),
});

/**
 * Relatório de um paciente no período. Planos alimentares não entram: não
 * há API de planos (o modelo existe, mas sem rotas) — ver docs/decisoes.md.
 */
export const relatorioPacienteSchema = z.object({
  inicio: dataLancamentoSchema,
  fim: dataLancamentoSchema,
  paciente: pacienteRelatorioSchema,
  consultas: z.array(consultaRelatorioPacienteSchema),
  medicoes: z.array(medicaoRelatorioSchema),
});

export const relatorioPacienteResponseSchema = z.object({
  relatorio: relatorioPacienteSchema,
});
