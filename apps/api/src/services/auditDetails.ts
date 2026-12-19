/**
 * Formatação dos `detalhes` legíveis da auditoria (texto curto em pt-BR).
 * Os detalhes nunca carregam senhas, hashes ou tokens — só identificam
 * o que mudou (nome do paciente, valor, data) para a tela de auditoria.
 */
import {
  DEFAULT_FORMULA_LABELS,
  DEFAULT_SETTINGS,
  DIAS_SEMANA_LABELS,
  FORMAS_PAGAMENTO_LABELS,
  LEMBRETE_CANAL_LABELS,
  type Settings,
  type SettingsUpdate,
} from "@salgaapp/shared";

/** Data AAAA-MM-DD -> DD/MM/AAAA. */
export function formatarDataBR(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : data;
}

/** Valor em reais formatado (R$ 150,00). */
export function formatarReais(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/** Número com uma casa decimal no formato pt-BR (ex.: IMC 24,5). */
export function formatarUmaCasa(valor: number): string {
  return Number(valor.toFixed(1)).toLocaleString("pt-BR");
}

/** Rótulos legíveis dos campos de configuração para o detalhe da auditoria. */
export const ROTULOS_CONFIGURACOES: Record<string, string> = {
  timezone: "Fuso horário",
  formulaPadrao: "Fórmula padrão",
  fatoresAtividade: "Fatores de atividade",
  valorConsultaBase: "Valor base da consulta",
  valorRetornoBase: "Valor do retorno",
  valorRetornoUsaBase: "Retorno usa valor base",
  horaInicioExpediente: "Início do expediente",
  horaFimExpediente: "Fim do expediente",
  diasAtendimento: "Dias de atendimento",
  duracaoConsultaPadraoMin: "Duração da consulta",
  intervaloEntreConsultasMin: "Intervalo entre consultas",
  formasPagamento: "Formas de pagamento",
  primeiroDiaSemana: "Primeiro dia da semana",
  lembretes: "Lembretes",
  intervaloRetornoPadraoDias: "Intervalo padrão de retorno",
  avisoCancelamentoHoras: "Aviso de cancelamento",
  antecedenciaMarcacaoPacienteHoras:
    "Antecedência para o paciente marcar pelo aplicativo",
  horizonteMarcacaoPacienteDias:
    "Horizonte de marcação do paciente pelo aplicativo",
};

const ROTULOS_NIVEL_ATIVIDADE: Record<string, string> = {
  sedentario: "Sedentário",
  leve: "Leve",
  moderado: "Moderado",
  ativo: "Ativo",
  muito_ativo: "Muito ativo",
};

const ROTULOS_LEMBRETES: Record<string, string> = {
  consulta: "Consulta",
  retorno: "Retorno",
  fechamentoMes: "Fechamento do mês",
};

/** Igualdade profunda para valores simples (objetos/arrays de JSON). */
function valoresIguais(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, indice) => valoresIguais(item, b[indice]))
    );
  }
  const chavesA = Object.keys(a);
  const chavesB = Object.keys(b);
  return (
    chavesA.length === chavesB.length &&
    chavesA.every((chave) =>
      valoresIguais(
        (a as Record<string, unknown>)[chave],
        (b as Record<string, unknown>)[chave],
      ),
    )
  );
}

/** Valor de um campo de configuração em texto legível (pt-BR). */
function formatarValorConfiguracao(chave: string, valor: unknown): string {
  if (valor === null || valor === undefined) return "não definido";
  switch (chave) {
    case "valorConsultaBase":
    case "valorRetornoBase":
      return typeof valor === "number" ? formatarReais(valor) : String(valor);
    case "valorRetornoUsaBase":
      return valor === true ? "Sim" : "Não";
    case "formulaPadrao":
      return (
        DEFAULT_FORMULA_LABELS[
          valor as keyof typeof DEFAULT_FORMULA_LABELS
        ] ?? String(valor)
      );
    case "primeiroDiaSemana":
      return valor === "domingo"
        ? "Domingo"
        : valor === "segunda"
          ? "Segunda-feira"
          : String(valor);
    case "diasAtendimento":
      return Array.isArray(valor)
        ? valor.map((dia) => DIAS_SEMANA_LABELS[dia as number] ?? String(dia)).join(", ")
        : String(valor);
    case "formasPagamento":
      return Array.isArray(valor)
        ? valor.map((forma) => FORMAS_PAGAMENTO_LABELS[forma as string] ?? String(forma)).join(", ")
        : String(valor);
    case "fatoresAtividade":
      return typeof valor === "object"
        ? Object.entries(valor as Record<string, unknown>)
            .map(
              ([nivel, fator]) =>
                `${ROTULOS_NIVEL_ATIVIDADE[nivel] ?? nivel} ${String(fator).replace(".", ",")}`,
            )
            .join(" · ")
        : String(valor);
    case "duracaoConsultaPadraoMin":
    case "intervaloEntreConsultasMin":
      return `${valor} min`;
    case "intervaloRetornoPadraoDias":
    case "horizonteMarcacaoPacienteDias":
      return `${valor} dias`;
    case "avisoCancelamentoHoras":
    case "antecedenciaMarcacaoPacienteHoras":
      return `${valor} h`;
    default:
      return String(valor);
  }
}

type LembreteValor = {
  ativo?: boolean;
  canal?: string;
  antecedenciaHoras?: number;
};

/** O que mudou dentro de um tipo de lembrete, ou null quando nada mudou. */
function descreverLembrete(
  tipo: string,
  antes: LembreteValor,
  depois: LembreteValor,
): string | null {
  const partes: string[] = [];
  if (antes.ativo !== depois.ativo) {
    partes.push(depois.ativo ? "ativado" : "desativado");
  }
  if (antes.canal !== undefined && depois.canal !== undefined && antes.canal !== depois.canal) {
    partes.push(
      `canal ${LEMBRETE_CANAL_LABELS[antes.canal] ?? antes.canal} → ${LEMBRETE_CANAL_LABELS[depois.canal] ?? depois.canal}`,
    );
  }
  if (
    antes.antecedenciaHoras !== undefined &&
    depois.antecedenciaHoras !== undefined &&
    antes.antecedenciaHoras !== depois.antecedenciaHoras
  ) {
    partes.push(`antecedência ${antes.antecedenciaHoras} h → ${depois.antecedenciaHoras} h`);
  }
  if (partes.length === 0) return null;
  return `${ROTULOS_LEMBRETES[tipo] ?? tipo}: ${partes.join("; ")}`;
}

/**
 * Descreve só o que realmente mudou entre as configurações anteriores e a
 * atualização enviada, com valor anterior e novo ("Fuso horário:
 * America/Sao_Paulo → America/Recife"). Retorna null quando nada mudou.
 *
 * A tela de configurações envia o formulário inteiro no PATCH, então listar
 * as chaves enviadas mostraria todas as opções — o diff aqui é contra os
 * valores gravados, não contra o que veio na requisição.
 */
export function descreverAlteracoesConfiguracoes(
  antes: Settings,
  alteracoes: SettingsUpdate,
): string | null {
  const partes: string[] = [];
  for (const chave of Object.keys(alteracoes) as (keyof SettingsUpdate)[]) {
    const novo = alteracoes[chave];
    if (novo === undefined) continue;
    const antigo = (antes as unknown as Record<string, unknown>)[chave];
    if (valoresIguais(antigo, novo)) continue;
    const rotulo = ROTULOS_CONFIGURACOES[chave] ?? chave;
    if (
      chave === "lembretes" &&
      typeof antigo === "object" &&
      antigo !== null &&
      typeof novo === "object" &&
      novo !== null
    ) {
      const sub = (["consulta", "retorno", "fechamentoMes"] as const)
        .map((tipo) => {
          const lembreteNovo = (novo as Record<string, LembreteValor | undefined>)[tipo];
          if (!lembreteNovo) return null;
          const lembreteAntigo =
            (antigo as Record<string, LembreteValor | undefined>)[tipo] ??
            DEFAULT_SETTINGS.lembretes[tipo];
          return descreverLembrete(tipo, lembreteAntigo, lembreteNovo);
        })
        .filter((item): item is string => item !== null);
      partes.push(sub.length > 0 ? `${rotulo} — ${sub.join("; ")}` : rotulo);
      continue;
    }
    partes.push(
      `${rotulo}: ${formatarValorConfiguracao(chave, antigo)} → ${formatarValorConfiguracao(chave, novo)}`,
    );
  }
  return partes.length > 0 ? partes.join("; ") : null;
}
