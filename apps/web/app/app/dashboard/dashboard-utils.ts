import type { PacienteEmRisco } from "@salgaapp/shared";

/** Data de hoje (AAAA-MM-DD) no relógio local do navegador. */
export function hojeLocal(agora: Date = new Date()): string {
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
}

/** Intervalo do mês corrente: do dia 1 até hoje. */
export function intervaloDoMes(hoje: string): { inicio: string; fim: string } {
  return { inicio: `${hoje.slice(0, 7)}-01`, fim: hoje };
}

/** Rótulo em pt-BR, ex.: "Dezembro de 2026". */
export function rotuloMes(mes: string): string {
  const [ano, mesNum] = mes.split("-").map(Number);
  const rotulo = new Date(ano!, mesNum! - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
  return rotulo.charAt(0).toUpperCase() + rotulo.slice(1);
}

/** Rótulo curto em pt-BR, ex.: "dez/26". */
export function rotuloMesCurto(mes: string): string {
  const [ano, mesNum] = mes.split("-").map(Number);
  const curto = new Date(ano!, mesNum! - 1, 1).toLocaleDateString("pt-BR", {
    month: "short",
  });
  return `${curto.replace(".", "")}/${String(ano).slice(2)}`;
}

/** Moeda em pt-BR sem centavos, ex.: "R$ 8.450". */
export function formatarMoeda(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

/**
 * Variação percentual do valor atual em relação ao anterior
 * (ex.: 0,124 para +12,4%). Null quando não há base (anterior é 0).
 */
export function variacaoPercentual(
  atual: number,
  anterior: number,
): number | null {
  if (anterior === 0) return null;
  return (atual - anterior) / anterior;
}

/** Variação formatada com sinal ("+12,4%" / "−3,1%") ou "—" sem base. */
export function formatarVariacaoPercentual(variacao: number | null): string {
  if (variacao === null) return "—";
  return `${variacao.toLocaleString("pt-BR", {
    style: "percent",
    signDisplay: "always",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}`;
}

/** Quantos pacientes em risco estão sem retorno há mais de 7 dias. */
export function contarSemRetornoMaisDe7Dias(
  emRisco: PacienteEmRisco[],
): number {
  return emRisco.filter(
    (paciente) =>
      paciente.diasSemConsulta !== null && paciente.diasSemConsulta > 7,
  ).length;
}

/** Data AAAA-MM-DD para DD/MM/AAAA. */
export function formatarDataBr(dataISO: string): string {
  const [ano, mes, dia] = dataISO.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** Detalhe e prazo de um paciente em risco para a lista de pendências. */
export function detalheRisco(paciente: PacienteEmRisco): {
  detalhe: string;
  dias: string;
} {
  if (paciente.ultimaConsulta === null) {
    return { detalhe: "Nunca atendido", dias: "—" };
  }
  return {
    detalhe: `Última consulta em ${formatarDataBr(paciente.ultimaConsulta)}`,
    dias: `${paciente.diasSemConsulta ?? 0} dias`,
  };
}

/** Valor compacto para o eixo do gráfico ("12k" / "850"). */
export function formatarEixoGrafico(valor: number): string {
  if (valor >= 1000) return `${Math.round(valor / 1000)}k`;
  return `${Math.round(valor)}`;
}

/**
 * Rótulos do eixo Y do gráfico de barras, do maior para o menor
 * (máximo, 2/3, 1/3 e zero).
 */
export function rotulosEixoGrafico(maximo: number): string[] {
  return [
    formatarEixoGrafico(maximo),
    formatarEixoGrafico((maximo * 2) / 3),
    formatarEixoGrafico(maximo / 3),
    "0",
  ];
}
