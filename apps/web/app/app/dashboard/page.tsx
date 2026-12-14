'use client';

import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  CircleAlert,
  Clock3,
  MoreHorizontal,
  Plus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useHeaderStore } from '../../../stores/header-store';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useModalStore } from '../../../stores/modal-store';
import { getCurrentDay } from '../../../utils/date';
import { apiRequest } from '../../../lib/api';
import { useAuthStore } from '../../../stores/auth-store';
import { usePersonaStore } from '../../../stores/persona-store';
import {
  ATENDIMENTOS,
  ATENDIMENTOS_LABELS,
  STATUS_AGENDAMENTO_LABELS,
  TIPOS_CONSULTA_LABELS,
  mesAnterior,
  nomeComPrefixo,
  perfilClinicoResponseSchema,
  relatorioOverviewResponseSchema,
  type AppointmentRecord,
  type EvolucaoMes,
  type PatientPage,
  type PerfilClinico,
  type ResumoFinanceiro,
  type User,
  type VisaoGeralRelatorio,
} from '@salgaapp/shared';
import { getInitials } from '../../../utils/name';
import { FormsNewAppointment } from '../../../components/agenda/forms-appointment';
import { useKeyboardShortcut } from '../../../hooks/use-keyboard-shortcut';
import { ShortcutLabel } from '../../../components/ui/label';
import {
  DayStrip,
  WeekNavigatorMinimal,
  formatDayLabel,
  groupByDay,
  statusStyles,
  useWeekNavigation,
} from '../../../components/week-calendar';
import {
  contarSemRetornoMaisDe7Dias,
  detalheRisco,
  formatarMoeda,
  formatarVariacaoPercentual,
  hojeLocal,
  intervaloDoMes,
  rotuloMes,
  rotuloMesCurto,
  rotulosEixoGrafico,
  variacaoPercentual,
} from './dashboard-utils';

const FILTERS = ['Todos', ...Object.values(ATENDIMENTOS)] as const;
type Filter = (typeof FILTERS)[number];
interface TKpiCard {
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  value: string;
  foot: React.ReactNode;
  action?: () => void;
}

interface TFallowup {
  initials: string;
  tone: string;
  name: string;
  detail: string;
  days: string;
  onClick: () => void;
}

const TONS_FOLLOWUP = ['alt1', 'alt2', 'alt3'] as const;

export default function DashboardPage() {

  const [filter, setFilter] = useState<Filter>('Todos');
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);

  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  // Dados reais do painel (cada fonte falha sozinha: sem dado, mostra
  // estado vazio em vez de número inventado).
  const [overview, setOverview] = useState<VisaoGeralRelatorio | null>(null);
  const [resumoMes, setResumoMes] = useState<ResumoFinanceiro | null>(null);
  const [resumoMesAnterior, setResumoMesAnterior] =
    useState<ResumoFinanceiro | null>(null);
  const [evolucaoFin, setEvolucaoFin] = useState<EvolucaoMes[] | null>(null);
  const [totalPacientes, setTotalPacientes] = useState<number | null>(null);
  const [perfil, setPerfil] = useState<PerfilClinico | null>(null);
  const [carregandoDados, setCarregandoDados] = useState(true);

  const router = useRouter();
  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);

  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);
  const setUser = useAuthStore((state) => state.setUser);
  const user = useAuthStore((state) => state.user);

  const week = useWeekNavigation();

  // Modo persona: o painel é o do nutricionista-alvo (a API resolve o
  // dono pelos dados do header de persona). Só leitura — o /me da
  // identidade continua sendo o do admin (skipPersona).
  const persona = usePersonaStore((state) => state.persona);

  useEffect(() => {
    let ignore = false;
    apiRequest<{ agendamentos: AppointmentRecord[] }>('/appointments', {
      params: { from: week.weekDates[0], to: week.weekDates[6] },
    })
      .then((response) => { if (!ignore) setAppointments(response.agendamentos); })
      .catch((reason) => toast.error(reason instanceof Error ? reason.message : 'Erro ao buscar dados.'));
    return () => { ignore = true; };
  }, [week.weekDates, persona?.nutricionistaId]);

  const byDay = useMemo(() => groupByDay(appointments), [appointments]);
  const dayAppointments = useMemo(
    () => (byDay.get(week.selectedDate) ?? []).filter((a) => filter === 'Todos' || a.atendimento === filter),
    [byDay, week.selectedDate, filter],
  );

  useEffect(() => {
    setLoading(true);
    // Identidade de quem está logado (não do alvo em persona): a
    // sidebar e o papel de admin dependem dela (ver lib/api.ts).
    apiRequest<{nutricionista: User }>("/me", { skipPersona: true }).then(({ nutricionista }) => {
      setUser(nutricionista);
    }).catch((reason) => {
      toast.error(reason instanceof Error ? reason.message : "Faça login para acessar o perfil.");
    }).finally(() => {
      setLoading(false);
    });
// eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Período e dados do painel só no cliente (a página é exportada
  // estática: avaliar `new Date()` no render gravaria a data do build).
  useEffect(() => {
    let ignore = false;
    const hoje = hojeLocal();
    const { inicio, fim } = intervaloDoMes(hoje);

    apiRequest(`/reports/overview?inicio=${inicio}&fim=${fim}`, {
      schema: relatorioOverviewResponseSchema,
    })
      .then((response) => { if (!ignore) setOverview(response.relatorio); })
      .catch(() => { /* sem dados: o painel mostra estado vazio */ });

    apiRequest<{ resumo: ResumoFinanceiro }>('/finance/summary')
      .then((response) => {
        if (ignore) return undefined;
        setResumoMes(response.resumo);
        return apiRequest<{ resumo: ResumoFinanceiro }>(
          `/finance/summary?mes=${mesAnterior(response.resumo.mes)}`,
        );
      })
      .then((response) => {
        if (!ignore && response) setResumoMesAnterior(response.resumo);
      })
      .catch(() => { /* sem dados: o painel mostra estado vazio */ });

    apiRequest<{ evolucao: EvolucaoMes[] }>('/finance/evolution?meses=6')
      .then((response) => { if (!ignore) setEvolucaoFin(response.evolucao); })
      .catch(() => { /* sem dados: o painel mostra estado vazio */ });

    apiRequest<{ pacientes: PatientPage }>('/patients?page=1&pageSize=1')
      .then((response) => { if (!ignore) setTotalPacientes(response.pacientes.total); })
      .catch(() => { /* sem dados: o painel mostra estado vazio */ });

    apiRequest('/reports/clinical-profile', {
      schema: perfilClinicoResponseSchema,
    })
      .then((response) => { if (!ignore) setPerfil(response.perfil); })
      .catch(() => { /* sem dados: o painel mostra estado vazio */ })
      .finally(() => { if (!ignore) setCarregandoDados(false); });

    return () => { ignore = true; };
  }, [persona?.nutricionistaId]);

  const abrirNovoAtendimento = useCallback(() => {
    openModal(<FormsNewAppointment onClose={() => { closeModal(); }} />);
  }, [openModal, closeModal]);

  // Mesmo atalho das outras telas (Agenda, Pacientes etc.): Ctrl+N
  // abre a ação principal do header — aqui, novo atendimento.
  useKeyboardShortcut('n', abrirNovoAtendimento);

  useEffect(() => {
    setConfig({
      title: "Visão Geral",
      subtitle: getCurrentDay(),
      actions: (
        <button
          className="btn-primary"
          onClick={abrirNovoAtendimento}
        >
          <Plus size={15} />
          Novo atendimento
          <ShortcutLabel label="Ctrl N" />
        </button>
      )
    });

    return reset;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset, abrirNovoAtendimento]);

  const goTo = (href: string) => {
    router.push(href);
  };

  const pendencias = overview?.pacientesEmRisco ?? [];
  const topPendencias = pendencias.slice(0, 3);
  const semRetorno7d = overview
    ? contarSemRetornoMaisDe7Dias(overview.pacientesEmRisco)
    : 0;
  const variacaoReceita =
    resumoMes && resumoMesAnterior
      ? variacaoPercentual(resumoMes.receitas, resumoMesAnterior.receitas)
      : null;
  const mesAtual = resumoMes?.mes ?? null;
  const mesAnteriorRotulo = mesAtual ? rotuloMes(mesAnterior(mesAtual)) : '—';
  const maxEvolucao = evolucaoFin
    ? Math.max(0, ...evolucaoFin.map((item) => item.receitas))
    : 0;

  function GraphClinical() {
    const linhas = perfil
      ? [
          { label: 'Eutrofia', count: perfil.eutrofico, color: '#2d8057' },
          { label: 'Sobrepeso', count: perfil.sobrepeso, color: '#78b78c' },
          { label: 'Obesidade', count: perfil.obesidade, color: '#d8b76c' },
          { label: 'Baixo peso', count: perfil.baixoPeso, color: '#e59b79' },
          { label: 'Sem medição', count: perfil.semMedicao, color: '#c4d4c8' },
        ]
      : [];
    const textoVisao = (() => {
      if (perfil === null) {
        return carregandoDados
          ? 'Carregando perfil clínico…'
          : 'Sem dados para acompanhamento.';
      }
      if (perfil.comMedicao === 0) {
        return perfil.totalPacientes === 0
          ? 'Nenhum paciente ativo.'
          : 'Nenhum paciente com medição registrada. Registre a primeira avaliação na ficha do paciente.';
      }
      return perfil.eutrofico === 1
        ? '1 paciente está classificado como eutrófico. Consulte a evolução individual antes de definir condutas.'
        : `${perfil.eutrofico} pacientes estão classificados como eutróficos. Consulte a evolução individual antes de definir condutas.`;
    })();
    return (
      <div className="panel p-5 sm:p-6">
      <div className="mb-5 flex items-start justify-between">
        <div>
          <h2 className="section-title">
            Perfil clínico dos pacientes
          </h2>
          <p className="section-subtitle">
            Distribuição por classificação registrada
          </p>
        </div>
        <button
          onClick={() => goTo('/app/relatorios')}
          aria-label="Mais detalhes clínicos"
          className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
        >
          <MoreHorizontal size={18} />
        </button>
      </div>
      {perfil === null ? (
        <p className="py-9 text-center text-[12px] text-[var(--muted)]">
          {carregandoDados
            ? 'Carregando perfil clínico…'
            : 'Não foi possível carregar o perfil clínico.'}
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-6 py-1 sm:gap-7">
          <div className="chart-donut">
            <div className="donut-center">
              <span className="text-[26px] font-bold tracking-[-1px]">
                {perfil.totalPacientes}
              </span>
              <span className="mt-0.5 text-[9px] text-[var(--muted)]">
                pacientes
              </span>
            </div>
          </div>
          <div className="min-w-[145px] flex-1 space-y-3">
            {linhas.map((c) => (
              <div key={c.label} className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: c.color }}
                />
                <span className="flex-1 text-[10px] text-[var(--muted)]">
                  {c.label}
                </span>
                <span className="text-[11px] font-bold text-[var(--ink-soft)]">
                  {c.count}
                </span>
                <span className="w-7 text-right text-[9px] text-[var(--muted)]">
                  {perfil.totalPacientes > 0
                    ? `${Math.round((c.count / perfil.totalPacientes) * 100)}%`
                    : '—'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="mt-6 rounded-xl bg-[var(--panel-soft)] p-3.5">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 rounded-lg bg-[var(--panel)] p-2 text-[var(--green-text)]">
            <Activity size={15} />
          </div>
          <div>
            <div className="text-[11px] font-bold text-[var(--ink-soft)]">
              Visão para acompanhamento
            </div>
            <p className="mt-1 text-[10px] leading-[1.6] text-[var(--muted)]">
              {textoVisao}
            </p>
          </div>
        </div>
      </div>
      <button
        onClick={() => goTo('/app/pacientes')}
        className="mt-4 flex w-full items-center justify-center gap-1.5 border-t border-[var(--line)] pt-4 text-[11px] font-bold text-[var(--green-text)]"
      >
        Explorar pacientes <ArrowRight size={13} />
      </button>
    </div>
    )
  }

  function appointmentsOnThisWeek(appointments: AppointmentRecord[]) {
    const weekDates = week.weekDates;
    return appointments.filter((a) => weekDates.includes(a.data));
  }

  return (
    <div className="min-h-screen">
      <main className="main">
        <div className="content">
          {notice && (
            <div
              role="status"
              className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-[var(--line-strong)] bg-[var(--green-soft)] px-4 py-3 text-[12px] text-[var(--ink-soft)]"
            >
              <span className="flex items-center gap-2">
                <Check size={15} />
                {notice}
              </span>
              <button onClick={() => setNotice('')} aria-label="Fechar aviso">
                <X size={15} />
              </button>
            </div>
          )}

          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-[25px] font-bold tracking-[-1px]">
                Bom dia, {user ? nomeComPrefixo(user.nome, user.prefixoNome) : ''}.
              </h1>
              <p className="mt-1.5 text-[12px] text-[var(--muted)]">
                Aqui está o resumo da sua clínica para hoje.
              </p>
            </div>
          </div>

          {/* KpiCard */}
          <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              icon={<CalendarDays size={17} />}
              iconBg="bg-[var(--green-soft)] text-[var(--green-text)]"
              label="Consultas nesta semana"
              value={appointmentsOnThisWeek(appointments).length.toString()}
              foot={<span>consulte a agenda para detalhes</span>}
            />
            <KpiCard
              icon={<Users size={17} />}
              iconBg="bg-[var(--blue-soft)] text-[var(--blue-text)]"
              label="Pacientes ativos"
              value={totalPacientes === null ? '—' : String(totalPacientes)}
              foot={
                overview ? (
                  <>
                    <span className="font-semibold text-[var(--green-text)]">{overview.consultorio.novosPacientes} novos</span>
                    <span> neste mês</span>
                  </>
                ) : (
                  <span>{carregandoDados ? 'carregando…' : 'sem dados'}</span>
                )
              }
            />
            <KpiCard
              icon={<CircleAlert size={17} />}
              iconBg="bg-[var(--amber-soft)] text-[var(--amber-text)]"
              label="Faltas para acompanhar"
              value={overview ? String(pendencias.length) : '—'}
              foot={
                overview ? (
                  <>
                    <span className="font-semibold text-[var(--amber-text)]">
                      {semRetorno7d} sem retorno
                    </span>
                    <span> há mais de 7 dias</span>
                  </>
                ) : (
                  <span>{carregandoDados ? 'carregando…' : 'sem dados'}</span>
                )
              }
              action={() =>
                document
                  .getElementById('followups')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }
            />
            <KpiCard
              icon={<Wallet size={17} />}
              iconBg="bg-[var(--purple-soft)] text-[var(--purple-text)]"
              label="Receita recebida no mês"
              value={resumoMes ? formatarMoeda(resumoMes.receitas) : '—'}
              foot={
                variacaoReceita !== null ? (
                  <>
                    {variacaoReceita >= 0 ? (
                      <ArrowUpRight size={13} className="text-[var(--green-text)]" />
                    ) : (
                      <ArrowDownRight size={13} className="text-[var(--amber-text)]" />
                    )}
                    <span
                      className={`font-semibold ${variacaoReceita >= 0 ? 'text-[var(--green-text)]' : 'text-[var(--amber-text)]'}`}
                    >
                      {formatarVariacaoPercentual(variacaoReceita)}
                    </span>
                    <span> vs. mês anterior</span>
                  </>
                ) : (
                  <span>
                    {carregandoDados ? 'carregando…' : 'sem base no mês anterior'}
                  </span>
                )
              }
            />
          </section>

          {/* Agenda da semana */}
          <section className="mb-6 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(330px,1fr)]">
            <div className="panel p-5 sm:p-6">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="section-title">Agenda da semana</h2>
                  <p className="section-subtitle">
                    Seus próximos atendimentos e compromissos
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <WeekNavigatorMinimal
                    rangeLabel={week.rangeLabel}
                    onPrevious={week.goToPreviousWeek}
                    onNext={week.goToNextWeek}
                    onToday={week.goToToday}
                  />
                </div>
              </div>
              <DayStrip
                weekDates={week.weekDates}
                selectedDate={week.selectedDate}
                today={week.today ?? undefined}
                onSelectDate={week.setSelectedDate}
                hideWeekends={true}
              />
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-[var(--muted)]">{formatDayLabel(week.selectedDate)}</div>
                <div className="flex gap-1">
                  {FILTERS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFilter(f)}
                      className={`rounded-md px-2 py-1.5 text-[9px] font-semibold ${
                        filter === f ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : 'text-[var(--muted)] hover:bg-[var(--panel-soft)]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                {dayAppointments.length ? (
                  dayAppointments.map((a) => (
                    <div key={a.id} className="table-row">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="avatar alt1">{getInitials(a.pacienteNome)}</div>
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-bold text-[var(--ink-soft)]">{a.pacienteNome}</div>
                          <div className="mt-1 truncate text-[10px] text-[var(--muted)]">{TIPOS_CONSULTA_LABELS[a.tipoConsulta]}</div>
                        </div>
                      </div>
                      <div className="hide-mobile">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ink-soft)]">
                          <Clock3 size={12} className="text-[var(--muted)]" />
                          {a.horario}
                        </div>
                        <div className="mt-1 text-[9px] text-[var(--muted)]">{ATENDIMENTOS_LABELS[a.atendimento]}</div>
                      </div>
                      <div className="hide-mobile">
                        <span className={`appointment-status ${statusStyles[a.status]}`}>{STATUS_AGENDAMENTO_LABELS[a.status]}</span>
                      </div>
                      <button
                        type="button"
                        aria-label={`Opções para ${a.pacienteNome}`}
                        onClick={() => setNotice(`Atendimento de ${a.pacienteNome}: abra o prontuário para ver detalhes.`)}
                        className="justify-self-end rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
                      >
                        <MoreHorizontal size={17} />
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="py-9 text-center text-[12px] text-[var(--muted)]">
                    {filter === 'Todos'
                      ? 'Nenhum atendimento neste dia.'
                      : `Nenhum atendimento ${filter.toLowerCase()} neste dia.`}
                  </div>
                )}
              </div>
              <button
                onClick={() => goTo('/app/agenda')}
                className="mt-4 flex w-full items-center justify-center gap-1.5 border-t border-[var(--line)] pt-4 text-[11px] font-bold text-[var(--green-text)]"
              >
                Visualizar na agenda <ArrowRight size={13} />
              </button>
            </div>

            <GraphClinical />
          </section>

          <section className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]">
            <div className="panel p-5 sm:p-6">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="section-title">Resumo financeiro</h2>
                  <p className="section-subtitle">
                    Acompanhamento de recebimentos · atendimentos particulares
                  </p>
                </div>
                <button
                  onClick={() => goTo('/app/financeiro')}
                  className="btn-secondary"
                >
                  Ver financeiro <ArrowRight size={12} />
                </button>
              </div>
              <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--line)] p-3.5">
                  <div className="text-[10px] text-[var(--muted)]">
                    Recebido em {mesAtual ? rotuloMes(mesAtual) : '—'}
                  </div>
                  <div className="mt-2 text-[19px] font-bold tracking-[-.7px]">
                    {resumoMes ? formatarMoeda(resumoMes.receitas) : '—'}
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-[9px] font-semibold text-[var(--green-text)]">
                    {variacaoReceita !== null ? (
                      <>
                        {variacaoReceita >= 0 ? (
                          <ArrowUpRight size={12} />
                        ) : (
                          <ArrowDownRight size={12} />
                        )}
                        <span>{formatarVariacaoPercentual(variacaoReceita)}</span>
                        <span> vs. mês anterior</span>
                      </>
                    ) : (
                      <span className="text-[var(--muted)]">
                        {carregandoDados ? 'carregando…' : 'sem base no mês anterior'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--line)] p-3.5">
                  <div className="text-[10px] text-[var(--muted)]">
                    A receber no mês
                  </div>
                  <div className="mt-2 text-[19px] font-bold tracking-[-.7px]">
                    {resumoMes ? formatarMoeda(resumoMes.aReceber) : '—'}
                  </div>
                  <div className="mt-1 text-[9px] text-[var(--muted)]">
                    {resumoMes
                      ? `${resumoMes.aReceberQuantidade} ${resumoMes.aReceberQuantidade === 1 ? 'lançamento pendente' : 'lançamentos pendentes'}`
                      : carregandoDados ? 'carregando…' : 'sem dados'}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--line)] p-3.5">
                  <div className="text-[10px] text-[var(--muted)]">
                    Recebido em {mesAnteriorRotulo}
                  </div>
                  <div className="mt-2 text-[19px] font-bold tracking-[-.7px]">
                    {resumoMesAnterior ? formatarMoeda(resumoMesAnterior.receitas) : '—'}
                  </div>
                  <div className="mt-1 text-[9px] text-[var(--muted)]">
                    Mês anterior fechado
                  </div>
                </div>
              </div>
              {evolucaoFin === null || maxEvolucao === 0 ? (
                <p className="border-t border-[var(--line)] pt-4 text-[11px] text-[var(--muted)]">
                  {carregandoDados
                    ? 'Carregando evolução financeira…'
                    : 'Sem dados financeiros no período.'}
                </p>
              ) : (
                <div className="flex items-end gap-3 border-t border-[var(--line)] pt-4">
                  <div className="flex w-12 flex-col justify-end gap-1 pb-1 text-[9px] text-[var(--muted)]">
                    {rotulosEixoGrafico(maxEvolucao).map((rotulo, indice) => (
                      <span key={indice}>{rotulo}</span>
                    ))}
                  </div>
                  <div className="flex flex-1 items-end justify-between gap-2">
                    {evolucaoFin.map((b, indice) => (
                      <div key={b.mes} className="fin-bar">
                        <div
                          className={`fin-bar-inner ${indice === evolucaoFin.length - 1 ? 'current' : ''}`}
                          style={{ height: `${maxEvolucao ? (b.receitas / maxEvolucao) * 100 : 0}%` }}
                        />
                        <span
                          className={`text-[9px] ${indice === evolucaoFin.length - 1 ? 'font-bold text-[var(--green-text)]' : 'text-[var(--muted)]'}`}
                        >
                          {rotuloMesCurto(b.mes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div id="followups" className="panel p-5 sm:p-6">
              <div className="mb-5 flex items-start justify-between">
                <div>
                  <h2 className="section-title">Precisam de atenção</h2>
                  <p className="section-subtitle">
                    Faltas e retornos pendentes
                  </p>
                </div>
                <span className="pill bg-[var(--amber-soft)] text-[var(--amber-text)]">
                  {carregandoDados
                    ? '—'
                    : `${pendencias.length} ${pendencias.length === 1 ? 'pendência' : 'pendências'}`}
                </span>
              </div>
              {topPendencias.length === 0 ? (
                <p className="py-6 text-center text-[12px] text-[var(--muted)]">
                  {carregandoDados
                    ? 'Carregando pendências…'
                    : 'Nenhuma pendência no momento.'}
                </p>
              ) : (
                <div className="space-y-4">
                  {topPendencias.map((paciente, indice) => {
                    const { detalhe, dias } = detalheRisco(paciente);
                    return (
                      <Followup
                        key={paciente.id}
                        initials={getInitials(paciente.nome)}
                        tone={TONS_FOLLOWUP[indice % TONS_FOLLOWUP.length]!}
                        name={paciente.nome}
                        detail={detalhe}
                        days={dias}
                        onClick={() => goTo(`/app/paciente?id=${paciente.id}`)}
                      />
                    );
                  })}
                </div>
              )}
              <button
                onClick={() => goTo('/app/relatorios')}
                className="mt-5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] py-2.5 text-[11px] font-bold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]"
              >
                Ver todas as pendências <ArrowRight size={13} />
              </button>
              <div className="mt-4 flex items-start gap-2 rounded-lg bg-[var(--amber-soft)] p-3 text-[10px] leading-[1.5] text-[var(--amber-text)]">
                <CircleAlert size={14} className="mt-0.5 shrink-0" />
                Priorize um contato acolhedor; uma falta não significa
                necessariamente abandono do tratamento.
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

function KpiCard({ icon, iconBg, label, value, foot, action }: TKpiCard) {
  return (
    <div
      onClick={action}
      className={`panel p-4 ${action ? 'cursor-pointer transition-shadow hover:shadow-sm' : ''}`}
    >
      <div className="mb-4 flex items-start justify-between">
        <div className="kpi-label">{label}</div>
        <div
          className={`grid h-8 w-8 place-items-center rounded-[10px] ${iconBg}`}
        >
          {icon}
        </div>
      </div>
      <div className="kpi-value">{value}</div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1 text-[9px] text-[var(--muted)]">
        {foot}
      </div>
    </div>
  );
}

function Followup({ initials, tone, name, detail, days, onClick }: TFallowup) {
  return (
    <div className="flex items-center gap-3">
      <div className={`avatar ${tone}`}>{initials}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[11px] font-bold text-[var(--ink-soft)]">
          {name}
        </div>
        <div className="mt-1 truncate text-[10px] text-[var(--muted)]">{detail}</div>
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <span className="text-[9px] text-[var(--muted)]">{days}</span>
        <button
          onClick={onClick}
          className="text-[10px] font-bold text-[var(--green-text)] hover:underline"
        >
          Revisar
        </button>
      </div>
    </div>
  );
}
