import { DEFAULT_ACTIVITY_FACTORS } from "../../nutri-calc/constants.js";
import type { Settings } from "./types.js";

/**
 * Marcação de consulta pelo paciente no aplicativo (fechamento do
 * aplicativo, 2026-12-19): a nutricionista ajusta a antecedência
 * mínima e o horizonte nas Configurações dela. Os padrões são os
 * valores que valiam fixos antes (2h e 60 dias); os limites são os
 * da folha aprovada — antecedência de 0 a 72 horas (0 = pode marcar
 * para o próximo horário livre) e horizonte de 7 a 180 dias.
 */
export const ANTECEDENCIA_MARCACAO_PACIENTE_PADRAO_HORAS = 2;
export const ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS = 0;
export const ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS = 72;
export const HORIZONTE_MARCACAO_PACIENTE_PADRAO_DIAS = 60;
export const HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS = 7;
export const HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS = 180;

export const DEFAULT_FORMULA_LABELS = {
  mifflin: "Mifflin",
  harris_benedict: "Harris Benedict",
};

export const FORMAS_PAGAMENTO_LABELS: Record<string, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  cartao_credito: "Cartão de crédito",
  cartao_debito: "Cartão de débito",
};

/** Canais de envio dos lembretes (consulta, retorno, fechamento do mês). */
export const LEMBRETE_CANAL_LABELS: Record<string, string> = {
  sistema: "Apenas no sistema",
  email: "Apenas no e-mail",
  ambos: "No e-mail e sistema",
};

export const DIAS_SEMANA_LABELS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

/** Fusos horários brasileiros (IANA) oferecidos na tela de configurações. */
export const FUSOS_HORARIOS_BRASIL = [
  "America/Sao_Paulo",
  "America/Bahia",
  "America/Fortaleza",
  "America/Recife",
  "America/Belem",
  "America/Manaus",
  "America/Cuiaba",
  "America/Campo_Grande",
  "America/Porto_Velho",
  "America/Rio_Branco",
  "America/Noronha",
];

/** Valores aplicados quando o nutricionista nunca configurou nada. */
export const DEFAULT_SETTINGS: Settings = {
  formulaPadrao: "mifflin",
  fatoresAtividade: DEFAULT_ACTIVITY_FACTORS,
  timezone: "America/Sao_Paulo",
  valorConsultaBase: null,
  valorRetornoBase: null,
  valorRetornoUsaBase: false,
  horaInicioExpediente: "08:00",
  horaFimExpediente: "18:00",
  diasAtendimento: [1, 2, 3, 4, 5],
  duracaoConsultaPadraoMin: 45,
  intervaloEntreConsultasMin: 10,
  formasPagamento: ["pix", "dinheiro", "cartao_credito", "cartao_debito"],
  primeiroDiaSemana: "segunda",
  lembretes: {
    consulta: { ativo: true, canal: "sistema", antecedenciaHoras: 24 },
    retorno: { ativo: true, canal: "sistema", antecedenciaHoras: 24 },
    fechamentoMes: { ativo: true, canal: "sistema" },
  },
  intervaloRetornoPadraoDias: 30,
  avisoCancelamentoHoras: 24,
  antecedenciaMarcacaoPacienteHoras:
    ANTECEDENCIA_MARCACAO_PACIENTE_PADRAO_HORAS,
  horizonteMarcacaoPacienteDias: HORIZONTE_MARCACAO_PACIENTE_PADRAO_DIAS,
};
