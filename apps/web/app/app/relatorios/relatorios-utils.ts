import type { VisaoGeralRelatorio, RelatorioPaciente } from "@salgaapp/shared";
import { FORMAS_PAGAMENTO_LABELS } from "@salgaapp/shared";

export type PeriodoPreset = "Este mês" | "Trimestre atual" | "Personalizado";

/** Data de hoje (AAAA-MM-DD) no fuso local do navegador. */
export function hojeLocal(): string {
  return new Date().toLocaleDateString("en-CA");
}

/**
 * Detalhe legível da falha ao carregar o relatório, para o box de erro da
 * tela (a mensagem genérica escondia a causa: rota inexistente na API,
 * sessão expirada, erro do servidor ou resposta inválida pareciam o mesmo
 * erro). O `apiRequest` devolve o erro do axios (com `response.status` e
 * o corpo `{ codigo, mensagem }` da API) ou o ZodError da validação.
 */
export function detalheErroRelatorio(erro: unknown): string {
  const resposta = (erro as {
    response?: {
      status?: number;
      data?: { mensagem?: string; message?: string };
    };
  } | null)?.response;
  const status = resposta?.status;
  if (typeof status === "number") {
    if (status === 404) {
      return "Detalhe: rota não encontrada (HTTP 404) — a API pode estar desatualizada; reconstrua a API (docker compose up --build) e recarregue a página.";
    }
    if (status === 401) {
      return "Detalhe: sessão expirada (HTTP 401) — faça login novamente.";
    }
    if (status === 429) {
      return "Detalhe: muitas tentativas (HTTP 429) — aguarde um pouco e tente novamente.";
    }
    const mensagem = resposta?.data?.mensagem ?? resposta?.data?.message;
    return `Detalhe: erro do servidor (HTTP ${status})${mensagem ? ` — ${mensagem}` : ""}.`;
  }
  if (
    erro instanceof Error &&
    (erro.name === "ZodError" || erro.message.includes("ZodError"))
  ) {
    return "Detalhe: a resposta da API não passou na validação.";
  }
  return "Detalhe: não foi possível falar com a API (rede ou servidor indisponível).";
}

export const PERIODOS: PeriodoPreset[] = [
  "Este mês",
  "Trimestre atual",
  "Personalizado",
];

/** Primeiro e último dia do mês de `hoje` (AAAA-MM-DD). */
export function intervaloDoMes(hoje: string): { inicio: string; fim: string } {
  const [ano, mes] = hoje.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano!, mes!, 0)).getUTCDate();
  return {
    inicio: `${hoje.slice(0, 7)}-01`,
    fim: `${hoje.slice(0, 7)}-${String(ultimoDia).padStart(2, "0")}`,
  };
}

/** Primeiro e último dia do trimestre de `hoje` (AAAA-MM-DD). */
export function intervaloDoTrimestre(hoje: string): {
  inicio: string;
  fim: string;
} {
  const [ano, mes] = hoje.split("-").map(Number);
  const primeiroMes = Math.floor((mes! - 1) / 3) * 3 + 1;
  const ultimoMes = primeiroMes + 2;
  const ultimoDia = new Date(Date.UTC(ano!, ultimoMes, 0)).getUTCDate();
  return {
    inicio: `${ano}-${String(primeiroMes).padStart(2, "0")}-01`,
    fim: `${ano}-${String(ultimoMes).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}`,
  };
}

/** Intervalo do preset (o personalizado usa as datas informadas). */
export function intervaloDoPeriodo(
  preset: PeriodoPreset,
  hoje: string,
  personalizado?: { inicio: string; fim: string },
): { inicio: string; fim: string } {
  if (preset === "Este mês") return intervaloDoMes(hoje);
  if (preset === "Trimestre atual") return intervaloDoTrimestre(hoje);
  return personalizado ?? intervaloDoMes(hoje);
}

/** "2026-12-05" → "05/12/2026". */
export function formatarDataBr(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** "2026-12-01" a "2026-12-31" → "01/12/2026 a 31/12/2026". */
export function rotuloPeriodo(inicio: string, fim: string): string {
  return `${formatarDataBr(inicio)} a ${formatarDataBr(fim)}`;
}

/** "2026-12" → "dez/26" (rótulo do gráfico). */
export function rotuloMes(mes: string): string {
  const meses = [
    "jan", "fev", "mar", "abr", "mai", "jun",
    "jul", "ago", "set", "out", "nov", "dez",
  ];
  const [ano, mesNum] = mes.split("-").map(Number);
  return `${meses[mesNum! - 1]}/${String(ano).slice(2)}`;
}

export function rotuloFormaPagamento(forma: string | null): string {
  return forma === null
    ? "Não informada"
    : (FORMAS_PAGAMENTO_LABELS[forma] ?? forma);
}

export function formatarTaxa(taxa: number | null): string {
  return taxa === null
    ? "—"
    : `${taxa.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

export function formatarMoeda(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

/**
 * Variação com sinal ("+1,2 kg", "−0,8 kg") ou "—" sem valor. A unidade
 * vai colada ao número, como nas demais formatações da tela.
 */
export function formatarVariacao(
  valor: number | null,
  unidade: string,
  casasDecimais = 1,
): string {
  if (valor === null) return "—";
  const numero = valor.toLocaleString("pt-BR", {
    signDisplay: "always",
    minimumFractionDigits: casasDecimais,
    maximumFractionDigits: casasDecimais,
  });
  return unidade ? `${numero} ${unidade}` : numero;
}

function linhaCsv(celulas: (string | number)[]): string {
  return celulas
    .map((celula) => `"${String(celula).replaceAll('"', '""')}"`)
    .join(";");
}

/** CSV com os dados reais do relatório (seções separadas por linha vazia). */
export function construirCsv(relatorio: VisaoGeralRelatorio): string {
  const { consultorio, financeiro, receitaPorMes, pacientesEmRisco } =
    relatorio;
  const linhas: (string | number)[][] = [
    ["Relatório do consultório", rotuloPeriodo(relatorio.inicio, relatorio.fim)],
    [],
    ["Consultório", "Valor"],
    ["Consultas realizadas", consultorio.consultasRealizadas],
    ["Novos pacientes", consultorio.novosPacientes],
    ["Retornos", consultorio.retornos],
    [
      "Taxa de retorno (%)",
      consultorio.taxaRetorno === null ? "—" : consultorio.taxaRetorno,
    ],
    [
      "Taxa de ocupação (%)",
      consultorio.taxaOcupacao === null ? "—" : consultorio.taxaOcupacao,
    ],
    [
      "Taxa de comparecimento (%)",
      consultorio.taxaComparecimento === null
        ? "—"
        : consultorio.taxaComparecimento,
    ],
    ["Faltas", consultorio.faltas],
    ["Cancelamentos", consultorio.cancelamentos],
    [],
    ["Receita por mês", "Receita (R$)"],
    ...receitaPorMes.map(
      (item) => [item.mes, item.receita] as (string | number)[],
    ),
    [],
    ["Financeiro", "Valor"],
    ["Receita paga (R$)", financeiro.receitaPaga],
    [
      "Ticket médio por consulta (R$)",
      financeiro.ticketMedioConsulta === null
        ? "—"
        : financeiro.ticketMedioConsulta,
    ],
    ["A receber (R$)", financeiro.aReceber],
    ["A receber (quantidade)", financeiro.aReceberQuantidade],
    ["Vencido (R$)", financeiro.vencido],
    ["Vencido (quantidade)", financeiro.vencidoQuantidade],
    [],
    ["Receita por forma de pagamento", "Total (R$)"],
    ...financeiro.receitaPorFormaPagamento.map(
      (item) =>
        [rotuloFormaPagamento(item.formaPagamento), item.total] as (
          | string
          | number
        )[],
    ),
    [],
    [
      "Pacientes em risco",
      "Contato",
      "Última consulta",
      "Dias sem consulta",
      "Motivo",
    ],
    ...pacientesEmRisco.map((paciente) => [
      paciente.nome,
      paciente.contato,
      paciente.ultimaConsulta === null
        ? "Nunca atendido"
        : formatarDataBr(paciente.ultimaConsulta),
      paciente.diasSemConsulta === null
        ? "—"
        : String(paciente.diasSemConsulta),
      paciente.motivo === "nunca_atendido" ? "Nunca atendido" : "Sem retorno",
    ]),
  ];

  return (
    "\uFEFF" +
    linhas.map((linha) => (linha.length === 0 ? "" : linhaCsv(linha))).join("\n")
  );
}

export function nomeArquivoCsv(relatorio: VisaoGeralRelatorio): string {
  return `relatorio-${relatorio.inicio}-a-${relatorio.fim}.csv`;
}

export function nomeArquivoPdf(relatorio: VisaoGeralRelatorio): string {
  return `relatorio-${relatorio.inicio}-a-${relatorio.fim}.pdf`;
}

/** "relatorio-paciente-maria-silva-2026-12-01-a-2026-12-31.pdf". */
export function nomeArquivoRelatorioPaciente(
  relatorio: RelatorioPaciente,
): string {
  const nome = relatorio.paciente.nome
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
  return `relatorio-paciente-${nome}-${relatorio.inicio}-a-${relatorio.fim}.pdf`;
}
