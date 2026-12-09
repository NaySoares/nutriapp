'use client';

import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Search,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useHeaderStore } from '../../../stores/header-store';
import { apiRequest } from '../../../lib/api';
import {
  evolucaoClinicaResponseSchema,
  relatorioOverviewResponseSchema,
  relatorioPacienteResponseSchema,
  type EvolucaoClinica,
  type PatientListRecord,
  type PatientPage,
  type VisaoGeralRelatorio,
} from '@salgaapp/shared';
import {
  carregarLogoConsultorio,
  type PerfilConsultorio,
} from '../../../lib/pdf-cabecalho';
import {
  construirCsv,
  detalheErroRelatorio,
  formatarDataBr,
  formatarMoeda,
  formatarTaxa,
  formatarVariacao,
  hojeLocal,
  intervaloDoPeriodo,
  nomeArquivoCsv,
  nomeArquivoPdf,
  nomeArquivoRelatorioPaciente,
  rotuloFormaPagamento,
  rotuloMes,
  rotuloPeriodo,
  PERIODOS,
  type PeriodoPreset,
} from './relatorios-utils';
import { gerarRelatorioPdf } from './relatorio-pdf';
import { gerarRelatorioPacientePdf } from './relatorio-paciente-pdf';

type ReportTab = 'Visão geral' | 'Atendimentos' | 'Pacientes' | 'Financeiro';

const CORES_ORIGEM = ['#4f966d', '#9bc7a6', '#d5a35b', '#8fa9c6', '#c7d1c9'];

function baixarArquivo(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = nome;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const [preset, setPreset] = useState<PeriodoPreset>('Este mês');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [customInicio, setCustomInicio] = useState('');
  const [customFim, setCustomFim] = useState('');
  const [tab, setTab] = useState<ReportTab>('Visão geral');
  const [showPeriodMenu, setShowPeriodMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [relatorio, setRelatorio] = useState<VisaoGeralRelatorio | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [detalheErro, setDetalheErro] = useState('');
  // Contador de tentativas: o botão "Tentar novamente" dispara um novo
  // carregamento sem precisar trocar o período.
  const [recarregar, setRecarregar] = useState(0);
  const [evolucao, setEvolucao] = useState<EvolucaoClinica | null>(null);
  const [erroEvolucao, setErroEvolucao] = useState('');
  const [pacientes, setPacientes] = useState<PatientListRecord[]>([]);
  const [pacienteSelecionado, setPacienteSelecionado] = useState('');
  const [gerandoPdfPaciente, setGerandoPdfPaciente] = useState(false);
  const profileRef = useRef<PerfilConsultorio | null>(null);

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);

  // Período inicial só no cliente (a página é exportada estática:
  // avaliar `new Date()` no render gravaria a data do build).
  useEffect(() => {
    const hoje = hojeLocal();
    const intervalo = intervaloDoPeriodo('Este mês', hoje);
    setInicio(intervalo.inicio);
    setFim(intervalo.fim);
    setCustomInicio(intervalo.inicio);
    setCustomFim(intervalo.fim);
  }, []);

  useEffect(() => {
    if (!inicio || !fim) return;
    setLoading(true);
    setErro('');
    setDetalheErro('');
    apiRequest(`/reports/overview?inicio=${inicio}&fim=${fim}`, {
      schema: relatorioOverviewResponseSchema,
    })
      .then((response) => setRelatorio(response.relatorio))
      .catch((reason: unknown) => {
        setErro('Não foi possível carregar o relatório. Tente novamente.');
        setDetalheErro(detalheErroRelatorio(reason));
        setRelatorio(null);
      })
      .finally(() => setLoading(false));
    setErroEvolucao('');
    apiRequest(`/reports/clinical-evolution?inicio=${inicio}&fim=${fim}`, {
      schema: evolucaoClinicaResponseSchema,
    })
      .then((response) => setEvolucao(response.evolucao))
      .catch(() => {
        setErroEvolucao('Não foi possível carregar a evolução clínica.');
        setEvolucao(null);
      });
  }, [inicio, fim, recarregar]);

  // Lista de pacientes para o seletor do relatório por paciente.
  useEffect(() => {
    apiRequest<{ pacientes: PatientPage }>('/patients?pageSize=100')
      .then((response) => setPacientes(response.pacientes.items))
      .catch(() => setPacientes([]));
  }, []);

  async function loadProfile(): Promise<PerfilConsultorio> {
    if (profileRef.current) return profileRef.current;
    const response = await apiRequest<{
      nutricionista: { nome: string; crn: string | null };
    }>('/me');
    // Best-effort: sem logo, o perfil segue só com nome e CRN e o
    // cabeçalho do PDF não muda.
    const logo = await carregarLogoConsultorio();
    profileRef.current = {
      nome: response.nutricionista.nome,
      crn: response.nutricionista.crn,
      ...(logo ? { logo } : {}),
    };
    return profileRef.current;
  }

  async function gerarPdfPaciente() {
    if (!pacienteSelecionado || !inicio || !fim) return;
    setGerandoPdfPaciente(true);
    try {
      const response = await apiRequest(
        `/reports/patients/${pacienteSelecionado}?inicio=${inicio}&fim=${fim}`,
        { schema: relatorioPacienteResponseSchema },
      );
      const perfil = await loadProfile();
      const blob = await gerarRelatorioPacientePdf(
        response.relatorio,
        perfil,
      );
      baixarArquivo(blob, nomeArquivoRelatorioPaciente(response.relatorio));
      setNotice('Relatório do paciente gerado em PDF.');
    } catch {
      setNotice('Não foi possível gerar o relatório do paciente.');
    }
    window.setTimeout(() => setNotice(''), 4000);
    setGerandoPdfPaciente(false);
  }

  function aplicarPreset(item: PeriodoPreset) {
    setPreset(item);
    setShowPeriodMenu(false);
    if (item === 'Personalizado') return;
    const intervalo = intervaloDoPeriodo(item, hojeLocal());
    setInicio(intervalo.inicio);
    setFim(intervalo.fim);
  }

  function aplicarPersonalizado() {
    if (!customInicio || !customFim) return;
    if (customFim < customInicio) {
      setNotice('A data final deve ser igual ou posterior à inicial.');
      window.setTimeout(() => setNotice(''), 4000);
      return;
    }
    setInicio(customInicio);
    setFim(customFim);
    setShowPeriodMenu(false);
  }

  function exportarCsv() {
    if (!relatorio) return;
    baixarArquivo(
      new Blob([construirCsv(relatorio)], {
        type: 'text/csv;charset=utf-8;',
      }),
      nomeArquivoCsv(relatorio),
    );
    setNotice('Relatório CSV exportado com os dados reais do período.');
    window.setTimeout(() => setNotice(''), 4000);
  }

  async function exportarPdf() {
    if (!relatorio) return;
    try {
      const blob = await gerarRelatorioPdf(relatorio);
      baixarArquivo(blob, nomeArquivoPdf(relatorio));
      setNotice('Relatório PDF exportado com os dados reais do período.');
    } catch {
      setNotice('Não foi possível gerar o PDF. Tente novamente.');
    }
    window.setTimeout(() => setNotice(''), 4000);
  }

  useEffect(() => {
    setConfig({
      title: 'Relatórios',
      actions: (
        <div className="flex items-center gap-1.5">
          <button
            className="btn-secondary"
            onClick={exportarCsv}
            disabled={!relatorio || loading}
          >
            <FileSpreadsheet size={14} />
            <span className="hidden sm:inline">Exportar CSV</span>
            <span className="sm:hidden">CSV</span>
          </button>
          <button
            className="btn-primary"
            onClick={exportarPdf}
            disabled={!relatorio || loading}
          >
            <Download size={14} />
            <span className="hidden sm:inline">Exportar PDF</span>
            <span className="sm:hidden">PDF</span>
          </button>
        </div>
      ),
    });

    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset, relatorio, loading]);

  const data = relatorio;
  const maxReceita = data
    ? Math.max(1, ...data.receitaPorMes.map((item) => item.receita))
    : 1;
  const receitaTotal = data?.financeiro.receitaPaga ?? 0;

  const linhasAtendimento = useMemo(() => {
    if (!data) return [];
    const { consultorio } = data;
    return [
      {
        label: 'Consultas realizadas',
        value: String(consultorio.consultasRealizadas),
        detail: 'Atendimentos concluídos no período',
      },
      {
        label: 'Retornos',
        value: String(consultorio.retornos),
        detail: 'Consultas de retorno concluídas no período',
      },
      {
        label: 'Taxa de retorno',
        value: formatarTaxa(consultorio.taxaRetorno),
        detail: 'Retornos ÷ consultas realizadas',
      },
      {
        label: 'Taxa de ocupação',
        value: formatarTaxa(consultorio.taxaOcupacao),
        detail: 'Tempo agendado ÷ capacidade do expediente',
      },
      {
        label: 'Taxa de comparecimento',
        value: formatarTaxa(consultorio.taxaComparecimento),
        detail: 'Consultas realizadas ÷ agendadas',
      },
      {
        label: 'Faltas',
        value: String(consultorio.faltas),
        detail: 'Pacientes que não compareceram',
      },
      {
        label: 'Cancelamentos',
        value: String(consultorio.cancelamentos),
        detail: 'Consultas canceladas previamente',
      },
      {
        label: 'Novos pacientes',
        value: String(consultorio.novosPacientes),
        detail: 'Primeiro atendimento no período',
      },
    ];
  }, [data]);

  const visibleRows = useMemo(
    () =>
      linhasAtendimento.filter((row) =>
        row.label
          .toLocaleLowerCase('pt-BR')
          .includes(query.toLocaleLowerCase('pt-BR')),
      ),
    [linhasAtendimento, query],
  );

  return (
    <div className="min-h-screen">
      <main className="main">
        <div className="content">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[#7c8c81]">
                VISÃO DO CONSULTÓRIO
              </div>
              <h1 className="text-[26px] font-bold tracking-[-1px] text-[#20352c]">
                Decisões com contexto
              </h1>
              <p className="mt-1 max-w-[620px] text-[12px] leading-5 text-[#7d8b83]">
                Acompanhe os indicadores que ajudam a entender a saúde do
                consultório e identificar onde agir.
              </p>
            </div>

            <div className="relative flex items-center gap-1.5 rounded-lg border border-[#e5ebe6] bg-white p-1">
              {/* O botão do período e o menu têm o próprio contêiner
                  `relative`: antes o menu era `absolute` em relação à barra
                  inteira (botão + abas) e abria longe do botão. */}
              <div className="relative">
                <button
                  className="btn-secondary"
                  onClick={() => setShowPeriodMenu((current) => !current)}
                >
                  <CalendarDays size={14} />
                  <span className="hidden sm:inline">
                    {inicio && fim ? rotuloPeriodo(inicio, fim) : preset}
                  </span>
                  <span className="sm:hidden">Período</span>
                  <ChevronDown size={13} />
                </button>

                {showPeriodMenu && (
                  <div className="absolute left-0 top-11 z-20 w-56 rounded-xl border border-[#e5ebe6] bg-white p-1.5 shadow-lg">
                  {PERIODOS.map((item) => (
                    <button
                      key={item}
                      onClick={() => aplicarPreset(item)}
                      className={`block w-full rounded-lg px-3 py-2.5 text-left text-[11px] ${preset === item ? 'bg-[#edf5ef] font-semibold text-[#287653]' : 'text-[#53665a] hover:bg-[#f7f9f7]'}`}
                    >
                      {item}
                    </button>
                  ))}
                  {preset === 'Personalizado' && (
                    <div className="mt-1 border-t border-[#edf1ed] p-2">
                      <label className="mb-1 block text-[10px] font-semibold text-[#53665a]">
                        Início
                      </label>
                      <input
                        type="date"
                        value={customInicio}
                        onChange={(event) =>
                          setCustomInicio(event.target.value)
                        }
                        className="mb-2 w-full rounded-lg border border-[#e7ece7] px-2 py-1.5 text-[11px] text-[#304638] outline-none"
                      />
                      <label className="mb-1 block text-[10px] font-semibold text-[#53665a]">
                        Fim
                      </label>
                      <input
                        type="date"
                        value={customFim}
                        onChange={(event) => setCustomFim(event.target.value)}
                        className="mb-2 w-full rounded-lg border border-[#e7ece7] px-2 py-1.5 text-[11px] text-[#304638] outline-none"
                      />
                      <button
                        onClick={aplicarPersonalizado}
                        className="btn-primary w-full justify-center"
                      >
                        Aplicar período
                      </button>
                    </div>
                  )}
                </div>
              )}
              </div>

              {(
                [
                  'Visão geral',
                  'Atendimentos',
                  'Pacientes',
                  'Financeiro',
                ] as ReportTab[]
              ).map((item) => (
                <button
                  key={item}
                  onClick={() => setTab(item)}
                  className={`rounded-md px-3 py-2 text-[10px] font-semibold transition ${tab === item ? 'bg-[#eaf4ed] text-[#287653]' : 'text-[#7d8b83] hover:bg-[#f7f9f7]'}`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          {loading && (
            <p className="mb-4 text-[12px] text-[#87948b]">
              Carregando relatório...
            </p>
          )}

          {erro && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#f3d9d7] bg-[#fdf6f5] px-4 py-3">
              <div className="mt-0.5 text-[#b85c52]">
                <CircleAlert size={15} />
              </div>
              <div className="flex-1">
                <p className="text-[11px] leading-5 text-[#7a4a45]">{erro}</p>
                {detalheErro && (
                  <p className="mt-1 text-[11px] leading-5 text-[#7a4a45]">{detalheErro}</p>
                )}
                <button
                  type="button"
                  onClick={() => setRecarregar((current) => current + 1)}
                  className="btn-secondary mt-2"
                >
                  Tentar novamente
                </button>
              </div>
            </div>
          )}

          {data && (
            <>
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#e5eee7] bg-[#f5f9f5] px-4 py-3">
                <div className="mt-0.5 text-[#4f966d]">
                  <CheckCircle2 size={15} />
                </div>
                <p className="text-[11px] leading-5 text-[#627568]">
                  <span className="font-semibold text-[#355743]">
                    Leitura rápida:
                  </span>{' '}
                  no período selecionado, a receita é de{' '}
                  <strong>{formatarMoeda(data.financeiro.receitaPaga)}</strong>{' '}
                  e foram realizadas{' '}
                  <strong>
                    {data.consultorio.consultasRealizadas} consultas
                  </strong>
                  . Use os detalhes abaixo para investigar mudanças e planejar
                  os próximos passos.
                </p>
              </div>

              {(tab === 'Visão geral' || tab === 'Financeiro') && (
                <>
                  <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="panel p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-[#7d8b83]">
                          Receita recebida
                        </span>
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#e9f5ed] text-[#287653]">
                          <Wallet size={16} />
                        </span>
                      </div>
                      <div className="mt-3 text-[25px] font-bold tracking-[-1px] text-[#20352c]">
                        {formatarMoeda(data.financeiro.receitaPaga)}
                      </div>
                      <div className="mt-2 text-[10px] text-[#87948b]">
                        Receitas pagas no período
                      </div>
                    </div>
                    <div className="panel p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-[#7d8b83]">
                          Consultas realizadas
                        </span>
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#edf2fa] text-[#5576a3]">
                          <CalendarDays size={16} />
                        </span>
                      </div>
                      <div className="mt-3 text-[25px] font-bold tracking-[-1px] text-[#20352c]">
                        {data.consultorio.consultasRealizadas}
                      </div>
                      <div className="mt-2 text-[10px] text-[#87948b]">
                        Atendimentos concluídos no período
                      </div>
                    </div>
                    <div className="panel p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-[#7d8b83]">
                          Novos pacientes
                        </span>
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#f2edf9] text-[#8664a7]">
                          <Users size={16} />
                        </span>
                      </div>
                      <div className="mt-3 text-[25px] font-bold tracking-[-1px] text-[#20352c]">
                        {data.consultorio.novosPacientes}
                      </div>
                      <div className="mt-2 text-[10px] text-[#87948b]">
                        Primeiro atendimento no período
                      </div>
                    </div>
                    <div className="panel p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-[#7d8b83]">
                          Taxa de comparecimento
                        </span>
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#fff5e6] text-[#a8752c]">
                          <CheckCircle2 size={16} />
                        </span>
                      </div>
                      <div className="mt-3 text-[25px] font-bold tracking-[-1px] text-[#20352c]">
                        {formatarTaxa(data.consultorio.taxaComparecimento)}
                      </div>
                      <div className="mt-2 text-[10px] text-[#87948b]">
                        Consultas realizadas ÷ agendadas
                      </div>
                    </div>
                  </section>
                  <section className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-[1.5fr_1fr]">
                    <div className="panel p-4 sm:p-5">
                      <div className="mb-5 flex items-start justify-between">
                        <div>
                          <h2 className="section-title">Evolução da receita</h2>
                          <p className="section-subtitle">
                            Valores recebidos ao longo do período
                          </p>
                        </div>
                        <span className="rounded-lg bg-[#f5f8f5] p-2 text-[#718278]">
                          <TrendingUp size={16} />
                        </span>
                      </div>
                      <div className="mb-4 flex items-baseline gap-2">
                        <span className="text-[22px] font-bold tracking-[-.8px] text-[#20352c]">
                          {formatarMoeda(receitaTotal)}
                        </span>
                        <span className="text-[10px] text-[#87948b]">
                          no total
                        </span>
                      </div>
                      <div className="flex h-[178px] items-end gap-3 border-b border-[#e9eee9] px-1 sm:gap-5">
                        {data.receitaPorMes.map((item) => (
                          <div
                            key={item.mes}
                            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                          >
                            <div className="flex h-[145px] w-full items-end justify-center">
                              <div
                                title={`${rotuloMes(item.mes)}: ${formatarMoeda(item.receita)}`}
                                className="w-full max-w-[46px] rounded-t-md bg-[#76ae87] transition hover:bg-[#4f966d]"
                                style={{
                                  height: `${Math.max(8, (item.receita / maxReceita) * 100)}%`,
                                }}
                              />
                            </div>
                            <span className="pb-2 text-[10px] text-[#87948b]">
                              {rotuloMes(item.mes)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-4 flex items-center gap-2 text-[10px] text-[#87948b]">
                        <span className="h-2 w-2 rounded-sm bg-[#76ae87]" />
                        Receita recebida{' '}
                      </div>
                    </div>
                    <div className="panel p-4 sm:p-5">
                      <div className="mb-5">
                        <h2 className="section-title">Origem da receita</h2>
                        <p className="section-subtitle">
                          Distribuição por forma de pagamento
                        </p>
                      </div>
                      {data.financeiro.receitaPorFormaPagamento.length ===
                      0 ? (
                        <p className="text-[11px] text-[#87948b]">
                          Sem receitas pagas no período.
                        </p>
                      ) : (
                        <div className="space-y-5">
                          {data.financeiro.receitaPorFormaPagamento.map(
                            (row, index) => {
                              const percent =
                                receitaTotal > 0
                                  ? Math.round(
                                      (row.total / receitaTotal) * 100,
                                    )
                                  : 0;
                              return (
                                <div key={row.formaPagamento ?? 'sem-forma'}>
                                  <div className="mb-2 flex items-center justify-between gap-3">
                                    <span className="text-[11px] text-[#53665a]">
                                      {rotuloFormaPagamento(row.formaPagamento)}
                                    </span>
                                    <span className="whitespace-nowrap text-[11px] font-semibold text-[#304638]">
                                      {formatarMoeda(row.total)}
                                    </span>
                                  </div>
                                  <div className="h-2 overflow-hidden rounded-full bg-[#edf1ed]">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${percent}%`,
                                        backgroundColor:
                                          CORES_ORIGEM[
                                            index % CORES_ORIGEM.length
                                          ],
                                      }}
                                    />
                                  </div>
                                  <div className="mt-1 text-right text-[9px] text-[#98a39b]">
                                    {percent}%
                                  </div>
                                </div>
                              );
                            },
                          )}
                        </div>
                      )}
                      <div className="mt-5 rounded-lg bg-[#f6f9f6] p-3 text-[10px] leading-4 text-[#7d8b83]">
                        Atendimentos hospitalares sem cobrança individual não
                        entram nesta composição. Ajuste as categorias conforme
                        o modelo de faturamento.
                      </div>
                    </div>
                  </section>
                </>
              )}

              {(tab === 'Visão geral' || tab === 'Atendimentos') && (
                <section className="panel mb-5 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf1ed] p-4 sm:p-5">
                    <div>
                      <h2 className="section-title">Resumo de atendimentos</h2>
                      <p className="section-subtitle">
                        Volume, faltas e novos pacientes no período
                      </p>
                    </div>
                    <label className="flex items-center gap-2 rounded-lg border border-[#e7ece7] bg-[#fbfcfb] px-3 py-2 text-[#98a39b]">
                      <Search size={14} />
                      <input
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Buscar indicador"
                        aria-label="Buscar indicador"
                        className="w-[130px] bg-transparent text-[11px] text-[#304638] outline-none placeholder:text-[#9ba69e]"
                      />
                    </label>
                  </div>
                  <div className="divide-y divide-[#f0f3f0]">
                    {visibleRows.map((row) => (
                      <div
                        key={row.label}
                        className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5"
                      >
                        <div className="grid h-9 w-9 place-items-center rounded-lg bg-[#f3f7f3] text-[#65816d]">
                          <ClipboardList size={16} />
                        </div>
                        <div className="min-w-[150px] flex-1">
                          <div className="text-[12px] font-semibold text-[#304638]">
                            {row.label}
                          </div>
                          <div className="mt-1 text-[10px] text-[#87948b]">
                            {row.detail}
                          </div>
                        </div>
                        <div className="min-w-[48px] text-right text-[18px] font-bold text-[#304638]">
                          {row.value}
                        </div>
                      </div>
                    ))}
                  </div>
                  {visibleRows.length === 0 && (
                    <div className="p-8 text-center text-[12px] text-[#87948b]">
                      Nenhum indicador corresponde à busca.
                    </div>
                  )}
                  <div className="flex items-center justify-between border-t border-[#edf1ed] bg-[#fafcf9] px-4 py-3 sm:px-5">
                    <span className="text-[10px] text-[#87948b]">
                      Indicadores reais do período
                    </span>
                    <button
                      onClick={() => setShowDetails((current) => !current)}
                      className="flex items-center gap-1 text-[10px] font-semibold text-[#287653]"
                    >
                      {showDetails ? 'Ocultar metodologia' : 'Como interpretar'}
                      <ChevronDown
                        size={12}
                        className={showDetails ? 'rotate-180' : ''}
                      />
                    </button>
                  </div>
                  {showDetails && (
                    <div className="border-t border-[#edf1ed] bg-[#fafcf9] px-4 py-3 text-[10px] leading-5 text-[#718278] sm:px-5">
                      Compare períodos de duração equivalente. Taxa de
                      comparecimento: consultas realizadas sobre consultas
                      efetivamente agendadas (cancelamentos não entram).
                      Taxa de ocupação: tempo agendado (sem cancelamentos)
                      sobre a capacidade do expediente (dias de atendimento
                      × horário configurado). Novos pacientes: primeiro
                      atendimento concluído no período.
                    </div>
                  )}
                </section>
              )}

              {(tab === 'Visão geral' || tab === 'Pacientes') && (
                <>
                <section className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-[1.1fr_1fr]">
                  <div className="panel p-4 sm:p-5">
                    <div className="mb-4">
                      <h2 className="section-title">Pacientes em risco</h2>
                      <p className="section-subtitle">
                        Sem consulta há mais tempo que o intervalo padrão de
                        retorno e sem retorno agendado
                      </p>
                    </div>
                    {data.pacientesEmRisco.length === 0 ? (
                      <p className="text-[11px] text-[#87948b]">
                        Nenhum paciente em risco no momento.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#f0f3f0]">
                        {data.pacientesEmRisco.map((paciente) => (
                          <div
                            key={paciente.id}
                            className="flex flex-wrap items-center gap-3 py-3"
                          >
                            <div className="grid h-9 w-9 place-items-center rounded-lg bg-[#fff5e6] text-[#a8752c]">
                              <Users size={16} />
                            </div>
                            <div className="min-w-[150px] flex-1">
                              <div className="text-[12px] font-semibold text-[#304638]">
                                {paciente.nome}
                              </div>
                              <div className="mt-1 text-[10px] text-[#87948b]">
                                {paciente.contato}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[11px] font-semibold text-[#304638]">
                                {paciente.ultimaConsulta === null
                                  ? 'Nunca atendido'
                                  : `${paciente.diasSemConsulta} dias sem consulta`}
                              </div>
                              <div className="mt-1 text-[10px] text-[#87948b]">
                                {paciente.ultimaConsulta === null
                                  ? 'Sem retorno agendado'
                                  : `Última em ${formatarDataBr(paciente.ultimaConsulta)}`}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="mt-4 rounded-lg bg-[#f6f9f6] p-3 text-[10px] leading-4 text-[#7d8b83]">
                      O limite usa o intervalo padrão de retorno das
                      Configurações. Ajuste-o por lá para deixar a lista mais
                      ou menos sensível.
                    </p>
                  </div>
                  <div className="panel p-4 sm:p-5">
                    <div className="mb-4 flex items-start justify-between">
                      <div>
                        <h2 className="section-title">Ações sugeridas</h2>
                        <p className="section-subtitle">
                          Próximos passos a partir dos indicadores
                        </p>
                      </div>
                      <span className="rounded-lg bg-[#fff5e6] p-2 text-[#a8752c]">
                        <CircleAlert size={16} />
                      </span>
                    </div>
                    <div className="space-y-3">
                      <button
                        onClick={() => {
                          setNotice(
                            'Abra a tela de agenda para revisar as faltas e combinar retornos conforme o contexto de cada paciente.',
                          );
                          window.setTimeout(() => setNotice(''), 4000);
                        }}
                        className="flex w-full items-start gap-3 rounded-xl border border-[#edf1ed] p-3 text-left transition hover:border-[#c9dfcf] hover:bg-[#fbfdfb]"
                      >
                        <div className="mt-0.5 text-[#a8752c]">
                          <CalendarDays size={16} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-[#304638]">
                            Revisar faltas e cancelamentos
                          </div>
                          <p className="mt-1 text-[10px] leading-4 text-[#87948b]">
                            Houve {data.consultorio.faltas} faltas no período.
                            Verifique quais precisam de contato ou remarcação.
                          </p>
                        </div>
                        <ArrowRight size={14} className="mt-0.5 text-[#87948b]" />
                      </button>
                      <button
                        onClick={() => setTab('Financeiro')}
                        className="flex w-full items-start gap-3 rounded-xl border border-[#edf1ed] p-3 text-left transition hover:border-[#c9dfcf] hover:bg-[#fbfdfb]"
                      >
                        <div className="mt-0.5 text-[#287653]">
                          <Wallet size={16} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-[#304638]">
                            Acompanhar a evolução financeira
                          </div>
                          <p className="mt-1 text-[10px] leading-4 text-[#87948b]">
                            A receita paga no período é de{' '}
                            {formatarMoeda(data.financeiro.receitaPaga)} e há{' '}
                            {formatarMoeda(data.financeiro.aReceber)} a receber.
                          </p>
                        </div>
                        <ArrowRight size={14} className="mt-0.5 text-[#87948b]" />
                      </button>
                      <button
                        onClick={() => setTab('Pacientes')}
                        className="flex w-full items-start gap-3 rounded-xl border border-[#edf1ed] p-3 text-left transition hover:border-[#c9dfcf] hover:bg-[#fbfdfb]"
                      >
                        <div className="mt-0.5 text-[#5576a3]">
                          <Users size={16} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-[#304638]">
                            Retomar contato com pacientes em risco
                          </div>
                          <p className="mt-1 text-[10px] leading-4 text-[#87948b]">
                            {data.pacientesEmRisco.length === 0
                              ? 'Nenhum paciente em risco no momento.'
                              : `${data.pacientesEmRisco.length} ${data.pacientesEmRisco.length === 1 ? 'paciente precisa' : 'pacientes precisam'} de contato para agendar o retorno.`}
                          </p>
                        </div>
                        <ArrowRight size={14} className="mt-0.5 text-[#87948b]" />
                      </button>
                    </div>
                  </div>
                </section>

                {tab === 'Pacientes' && (
                  <>
                    <section className="panel mb-5 p-4 sm:p-5">
                      <div className="mb-4">
                        <h2 className="section-title">
                          Evolução clínica média
                        </h2>
                        <p className="section-subtitle">
                          Variação média entre a primeira e a última medição
                          de cada paciente no período
                        </p>
                      </div>
                      {erroEvolucao ? (
                        <p className="text-[11px] text-[#b85c52]">
                          {erroEvolucao}
                        </p>
                      ) : !evolucao ? (
                        <p className="text-[11px] text-[#87948b]">
                          Carregando evolução clínica...
                        </p>
                      ) : evolucao.pacientesComMedicoes === 0 ? (
                        <p className="text-[11px] leading-5 text-[#87948b]">
                          Nenhuma medição registrada no período. Quando houver
                          medições registradas, a variação média de peso e IMC
                          aparece aqui.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                          <div className="rounded-xl bg-[#f6f9f6] p-4">
                            <div className="text-[11px] text-[#7d8b83]">
                              Pacientes com medições
                            </div>
                            <div className="mt-2 text-[20px] font-bold text-[#20352c]">
                              {evolucao.pacientesComMedicoes}
                            </div>
                          </div>
                          <div className="rounded-xl bg-[#f6f9f6] p-4">
                            <div className="text-[11px] text-[#7d8b83]">
                              Pacientes com evolução
                            </div>
                            <div className="mt-2 text-[20px] font-bold text-[#20352c]">
                              {evolucao.pacientesComEvolucao}
                            </div>
                            <div className="mt-1 text-[10px] text-[#87948b]">
                              Com ao menos duas medições no período
                            </div>
                          </div>
                          <div className="rounded-xl bg-[#f6f9f6] p-4">
                            <div className="text-[11px] text-[#7d8b83]">
                              Variação média de peso
                            </div>
                            <div className="mt-2 text-[20px] font-bold text-[#20352c]">
                              {formatarVariacao(
                                evolucao.variacaoMediaPesoKg,
                                'kg',
                              )}
                            </div>
                          </div>
                          <div className="rounded-xl bg-[#f6f9f6] p-4">
                            <div className="text-[11px] text-[#7d8b83]">
                              Variação média de IMC
                            </div>
                            <div className="mt-2 text-[20px] font-bold text-[#20352c]">
                              {formatarVariacao(
                                evolucao.variacaoMediaImc,
                                '',
                                2,
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </section>

                    <section className="panel mb-5 p-4 sm:p-5">
                      <div className="mb-4">
                        <h2 className="section-title">
                          Relatório por paciente
                        </h2>
                        <p className="section-subtitle">
                          Gere um PDF com os dados de um paciente no período
                          selecionado, para entregar a ele
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <select
                          value={pacienteSelecionado}
                          onChange={(event) =>
                            setPacienteSelecionado(event.target.value)
                          }
                          aria-label="Paciente do relatório"
                          className="min-w-[220px] flex-1 rounded-lg border border-[#e7ece7] bg-white px-3 py-2 text-[12px] text-[#304638] outline-none"
                        >
                          <option value="">Selecione um paciente</option>
                          {pacientes.map((paciente) => (
                            <option key={paciente.id} value={paciente.id}>
                              {paciente.nome}
                            </option>
                          ))}
                        </select>
                        <button
                          className="btn-primary"
                          onClick={gerarPdfPaciente}
                          disabled={
                            !pacienteSelecionado ||
                            gerandoPdfPaciente ||
                            !inicio ||
                            !fim
                          }
                        >
                          <FileText size={14} />
                          {gerandoPdfPaciente
                            ? 'Gerando PDF...'
                            : 'Gerar PDF'}
                        </button>
                      </div>
                      <p className="mt-4 rounded-lg bg-[#f6f9f6] p-3 text-[10px] leading-4 text-[#7d8b83]">
                        O relatório inclui os dados do paciente, as consultas
                        do período e as medições registradas (quando houver).
                        Planos alimentares não entram neste relatório por
                        enquanto.
                      </p>
                    </section>
                  </>
                )}
                </>
              )}

              {tab === 'Financeiro' && (
                <section className="panel mb-5 p-4 sm:p-5">
                  <div className="mb-5">
                    <h2 className="section-title">Resumo financeiro</h2>
                    <p className="section-subtitle">
                      Receitas, ticket médio e pendências do período
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-xl bg-[#f6f9f6] p-4">
                      <div className="text-[11px] text-[#7d8b83]">
                        Receita paga
                      </div>
                      <div className="mt-2 text-[20px] font-bold text-[#20352c]">
                        {formatarMoeda(data.financeiro.receitaPaga)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#f6f9f6] p-4">
                      <div className="text-[11px] text-[#7d8b83]">
                        Ticket médio por consulta
                      </div>
                      <div className="mt-2 text-[20px] font-bold text-[#20352c]">
                        {data.financeiro.ticketMedioConsulta === null
                          ? '—'
                          : formatarMoeda(data.financeiro.ticketMedioConsulta)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#f6f9f6] p-4">
                      <div className="text-[11px] text-[#7d8b83]">
                        A receber
                      </div>
                      <div className="mt-2 text-[20px] font-bold text-[#20352c]">
                        {formatarMoeda(data.financeiro.aReceber)}
                      </div>
                      <div className="mt-1 text-[10px] text-[#87948b]">
                        {data.financeiro.aReceberQuantidade === 1
                          ? '1 lançamento pendente'
                          : `${data.financeiro.aReceberQuantidade} lançamentos pendentes`}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#f6f9f6] p-4">
                      <div className="text-[11px] text-[#7d8b83]">Vencido</div>
                      <div className="mt-2 text-[20px] font-bold text-[#b85c52]">
                        {formatarMoeda(data.financeiro.vencido)}
                      </div>
                      <div className="mt-1 text-[10px] text-[#87948b]">
                        {data.financeiro.vencidoQuantidade === 1
                          ? '1 lançamento vencido'
                          : `${data.financeiro.vencidoQuantidade} lançamentos vencidos`}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              <div className="flex flex-col gap-2 border-t border-[#e9eee9] py-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[10px] text-[#9aa59d]">
                  Dados reais do consultório no período selecionado
                  {inicio && fim ? ` (${rotuloPeriodo(inicio, fim)})` : ''}.
                </p>
                <div className="flex items-center gap-3">
                  <button
                    onClick={exportarCsv}
                    className="flex items-center gap-1.5 text-[10px] font-semibold text-[#287653]"
                  >
                    <FileSpreadsheet size={13} />
                    Exportar CSV
                  </button>
                  <button
                    onClick={exportarPdf}
                    className="flex items-center gap-1.5 text-[10px] font-semibold text-[#718278]"
                  >
                    <FileText size={13} />
                    Exportar PDF
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {notice && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex max-w-[calc(100vw-2rem)] items-start gap-2 rounded-xl border border-[#dce9df] bg-white px-4 py-3 text-[12px] text-[#355743] shadow-lg"
        >
          <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#287653]" />
          <span>{notice}</span>
          <button
            aria-label="Fechar aviso"
            onClick={() => setNotice('')}
            className="ml-2 text-[#87948b]"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
