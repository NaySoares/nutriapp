import { DEFAULT_ACTIVITY_FACTORS } from "../../nutri-calc/constants.js";
import type { Settings } from "./types.js";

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
};
