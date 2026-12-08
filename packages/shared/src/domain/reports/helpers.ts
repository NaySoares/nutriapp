/** Data no formato AAAA-MM-DD interpretada em UTC (sem fuso local). */
function parseDataUTC(data: string): Date {
  return new Date(`${data}T00:00:00.000Z`);
}

/** Diferença em dias inteiros entre duas datas AAAA-MM-DD (fim - inicio). */
export function diasEntre(inicio: string, fim: string): number {
  const msPorDia = 24 * 60 * 60 * 1000;
  return Math.round(
    (parseDataUTC(fim).getTime() - parseDataUTC(inicio).getTime()) / msPorDia,
  );
}

/**
 * Quantos dias do intervalo [inicio, fim] (inclusive) caem nos dias de
 * atendimento (0 = domingo, 6 = sábado).
 */
export function diasDeAtendimentoNoPeriodo(
  inicio: string,
  fim: string,
  diasAtendimento: number[],
): number {
  const dias = new Set(diasAtendimento);
  let quantidade = 0;
  const atual = parseDataUTC(inicio);
  const ultimo = parseDataUTC(fim);
  while (atual.getTime() <= ultimo.getTime()) {
    if (dias.has(atual.getUTCDay())) quantidade += 1;
    atual.setUTCDate(atual.getUTCDate() + 1);
  }
  return quantidade;
}

/** Minutos de expediente em um dia (fim - inicio, em HH:mm); 0 se inválido. */
export function minutosExpedientePorDia(
  horaInicio: string,
  horaFim: string,
): number {
  const paraMinutos = (hora: string) =>
    Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
  const duracao = paraMinutos(horaFim) - paraMinutos(horaInicio);
  return duracao > 0 ? duracao : 0;
}

/**
 * Taxa em % (1 casa decimal) ou null quando não há base para o cálculo
 * (ex.: nenhum agendamento no período).
 */
export function calcularTaxa(parte: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((parte / total) * 1000) / 10;
}

/** Taxa de ocupação da agenda em % (1 casa) ou null sem capacidade. */
export function calcularTaxaOcupacao(
  minutosOcupados: number,
  minutosCapacidade: number,
): number | null {
  return calcularTaxa(minutosOcupados, minutosCapacidade);
}

/** Meses AAAA-MM cobertos pelo intervalo [inicio, fim] (inclusive). */
export function mesesNoPeriodo(inicio: string, fim: string): string[] {
  const meses: string[] = [];
  const [anoInicio, mesInicio] = inicio.split("-").map(Number);
  const [anoFim, mesFim] = fim.split("-").map(Number);
  let ano = anoInicio!;
  let mes = mesInicio!;
  while (ano < anoFim! || (ano === anoFim && mes <= mesFim!)) {
    meses.push(`${ano}-${String(mes).padStart(2, "0")}`);
    mes += 1;
    if (mes > 12) {
      mes = 1;
      ano += 1;
    }
  }
  return meses;
}
