import type { StatusLancamento } from "./types.js";

/**
 * Status efetivo de um lançamento: "vencido" é derivado — pendente com
 * vencimento passado — e nunca é gravado no banco, para não ficar
 * desatualizado. A API devolve sempre o status efetivo.
 */
export function derivarStatusLancamento(
  status: StatusLancamento,
  dataVencimento: string,
  hoje: string,
): StatusLancamento {
  if (status === "pago") return "pago";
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

/** Hora atual (HH:MM) no fuso do consultório. */
export function horaNoFuso(
  fusoHorario = "America/Sao_Paulo",
  agora: Date = new Date(),
): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: fusoHorario,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(agora);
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

/** Último dia do mês AAAA-MM (28 a 31). */
export function ultimoDiaDoMes(mes: string): number {
  const [ano, mesNum] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano!, mesNum!, 0)).getUTCDate();
}

/**
 * Data de vencimento de uma despesa recorrente no mês AAAA-MM: o dia
 * configurado, limitado ao último dia do mês (dia 31 vira 28/29/30 em
 * meses mais curtos).
 */
export function dataVencimentoRecorrencia(mes: string, dia: number): string {
  const diaEfetivo = Math.min(dia, ultimoDiaDoMes(mes));
  return `${mes}-${String(diaEfetivo).padStart(2, "0")}`;
}

/** Mês AAAA-MM imediatamente anterior ao informado. */
export function mesAnterior(mes: string): string {
  const [ano, mesNum] = mes.split("-").map(Number);
  const anterior = mesNum === 1 ? { ano: ano! - 1, mes: 12 } : { ano: ano!, mes: mesNum! - 1 };
  return `${anterior.ano}-${String(anterior.mes).padStart(2, "0")}`;
}

/**
 * Últimos N meses terminando no mês informado (do mais antigo ao mais
 * recente), no formato AAAA-MM. Ex.: listarMeses("2026-12", 3) devolve
 * ["2026-10", "2026-11", "2026-12"].
 */
export function listarMeses(ateMes: string, quantidade: number): string[] {
  const meses = [ateMes];
  for (let i = 1; i < quantidade; i++) {
    meses.unshift(mesAnterior(meses[0]!));
  }
  return meses;
}

/**
 * Normaliza um código verificador de recibo digitado/colado na página
 * pública: caixa alta, sem espaços, hífens opcionais e prefixo "SALG"
 * opcional. Devolve a forma canônica gravada no banco
 * ("SALG-XXXX-XXXX-XXXX-XXXX-XXXX") ou null se não tiver o formato —
 * a API responde o mesmo erro genérico para formato inválido e para
 * código inexistente, sem vazar existência.
 */
export function normalizarCodigoVerificadorRecibo(
  entrada: string,
): string | null {
  const limpo = entrada.toUpperCase().replace(/[\s-]/g, "");
  const corpo = limpo.startsWith("SALG") ? limpo.slice(4) : limpo;
  if (!/^[A-Z2-7]{20}$/.test(corpo)) return null;
  const grupos = corpo.match(/.{4}/g) ?? [];
  return `SALG-${grupos.join("-")}`;
}

/**
 * Iniciais do paciente para a conferência pública do recibo (LGPD: a
 * página sem login nunca mostra o nome completo). Primeira letra do
 * primeiro e do último nome; nome único vira uma inicial só.
 */
export function iniciaisPacienteRecibo(
  nome: string | null | undefined,
): string | null {
  const partes = (nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return null;
  const primeira = partes[0]!.charAt(0).toUpperCase();
  if (partes.length === 1) return `${primeira}.`;
  const ultima = partes[partes.length - 1]!.charAt(0).toUpperCase();
  return `${primeira}. ${ultima}.`;
}
