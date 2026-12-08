import type {
  StatusLancamento,
  StatusLancamentoArmazenado,
} from "./types.js";

/**
 * Status efetivo de um lançamento: "vencido" é derivado — pendente com
 * vencimento passado — e nunca é gravado no banco, para não ficar
 * desatualizado. A API devolve sempre o status efetivo.
 */
export function derivarStatusLancamento(
  statusArmazenado: StatusLancamentoArmazenado,
  dataVencimento: string,
  hoje: string,
): StatusLancamento {
  if (statusArmazenado === "pago") return "pago";
  return dataVencimento < hoje ? "vencido" : "pendente";
}

/** Data de hoje (AAAA-MM-DD) no fuso do consultório. */
export function hojeNoFuso(
  fusoHorario = "America/Sao_Paulo",
  agora: Date = new Date(),
): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fusoHorario }).format(
    agora,
  );
}

/** Mês atual (AAAA-MM) no fuso do consultório. */
export function mesAtual(
  fusoHorario = "America/Sao_Paulo",
  agora: Date = new Date(),
): string {
  return hojeNoFuso(fusoHorario, agora).slice(0, 7);
}

/** Primeiro e último dia do mês AAAA-MM (inclusive), no formato AAAA-MM-DD. */
export function intervaloDoMes(mes: string): { inicio: string; fim: string } {
  const [ano, mesNum] = mes.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano!, mesNum!, 0)).getUTCDate();
  return {
    inicio: `${mes}-01`,
    fim: `${mes}-${String(ultimoDia).padStart(2, "0")}`,
  };
}
