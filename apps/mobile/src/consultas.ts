import { formatarDataExtenso, hojeISO, somarDiasISO } from "./diario";

/**
 * Regras puras das consultas no aplicativo (pacote 8): dias para
 * escolher ao marcar/remarcar e como a data aparece. Sem tela aqui —
 * a tela consome e os testes conferem direto. Quem decide horário
 * livre de verdade é a API (expediente dela); aqui só se monta a
 * lista de dias de atendimento para escolher.
 */

const DIAS_SEMANA_CURTOS = [
  "dom",
  "seg",
  "ter",
  "qua",
  "qui",
  "sex",
  "sáb",
] as const;

const MESES_CURTOS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

export type DiaParaEscolher = {
  data: string;
  diaSemana: string;
  diaMes: string;
  mes: string;
  hoje: boolean;
};

function diaDaSemana(dataISO: string): number {
  const [ano, mes, dia] = dataISO.split("-").map(Number);
  return new Date(ano!, mes! - 1, dia!).getDay();
}

/**
 * Próximos dias de atendimento dela para escolher (a partir de
 * hoje), até `quantidade` opções dentro do horizonte de marcação.
 * Dia sem atendimento não aparece como botão morto: simplesmente
 * não é oferecido.
 */
export function diasParaEscolher(opcoes: {
  diasAtendimento: readonly number[];
  horizonteDias: number;
  quantidade?: number;
  hoje?: string;
}): DiaParaEscolher[] {
  const hoje = opcoes.hoje ?? hojeISO();
  const quantidade = opcoes.quantidade ?? 14;
  const dias: DiaParaEscolher[] = [];
  for (
    let deslocamento = 0;
    deslocamento <= opcoes.horizonteDias && dias.length < quantidade;
    deslocamento++
  ) {
    const data = somarDiasISO(hoje, deslocamento);
    if (!opcoes.diasAtendimento.includes(diaDaSemana(data))) continue;
    const [, mes, dia] = data.split("-").map(Number);
    dias.push({
      data,
      diaSemana: DIAS_SEMANA_CURTOS[diaDaSemana(data)]!,
      diaMes: String(dia),
      mes: MESES_CURTOS[mes! - 1]!,
      hoje: deslocamento === 0,
    });
  }
  return dias;
}

/** "Hoje", "Amanhã" ou a data por extenso, para o cartão da consulta. */
export function rotuloDataConsulta(data: string, hoje = hojeISO()): string {
  if (data === hoje) return "Hoje";
  if (data === somarDiasISO(hoje, 1)) return "Amanhã";
  return formatarDataExtenso(data);
}
