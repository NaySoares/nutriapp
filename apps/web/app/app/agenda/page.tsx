'use client';

import {
  CalendarDays,
  ChevronRight,
  Clock3,
  ListFilter,
  MapPin,
  Plus,
  Search,
  X,
  CheckCircle2,
  CircleAlert,
  Video,
  Hospital,
  UserRound,
  SlidersHorizontal,
  RotateCcw,
  FileText,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, Suspense } from 'react';
import { useHeaderStore } from '../../../stores/header-store';
import { usePersonaStore } from '../../../stores/persona-store';
import { confirmarAcaoEmPersona } from '../../../lib/persona';
import { useModalStore } from '../../../stores/modal-store';
import { FormsNewAppointment } from '../../../components/agenda/forms-appointment';
import { FormsNewPatient } from '../../../components/pacientes/forms-patient';
import { CompleteAppointmentForm } from '../../../components/agenda/complete-appointment-form';
import { TrilhaDia } from '../../../components/agenda/trilha-dia';
import { apiRequest } from '../../../lib/api';
import { toast } from 'sonner';
import { AppointmentRecord, AppointmentStatus, ATENDIMENTOS_LABELS, STATUS_AGENDAMENTO, STATUS_AGENDAMENTO_LABELS, TIPOS_CONSULTA_LABELS, LOCAIS_LABELS, AppointmentCreateInput, DEFAULT_SETTINGS, horasAteConsulta, type Atendimentos, type ConclusaoFinanceira, type PatientRecord } from '@salgaapp/shared';
import { getInitials } from '../../../utils/name';
import { diaSemanaLongo } from '../../../utils/date';
import { Button } from '../../../components/ui/button';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSettingsStore } from '../../../stores/settings-store';

import {
  MonthCalendar,
  WeekCalendar,
  WeekNavigator,
  useMonthNavigation,
  useWeekNavigation,
  statusStyles,
  statusToColor,
} from '../../../components/week-calendar';
import { useKeyboardShortcut } from '../../../hooks/use-keyboard-shortcut';
import { ShortcutLabel } from '../../../components/ui/label';

const dateLabel = (date: string) => {
  if (!date) return '';
  return new Date(`${date}T12:00:00`)
    .toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
    .replace(' de ', ' ')
    .replace('.', '');
};

function AgendaPageContent() {
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [view, setView] = useState<'Semana' | 'Dia' | 'Mês'>('Semana');
  const [query, setQuery] = useState('');
  // Os filtros guardam os valores do enum, não os rótulos exibidos:
  // `atendimento` é "particular" | "hospitalar" e `status` é
  // "confirmada" | "aguardando_confirmacao" | ... — comparar com os
  // rótulos ("Particular", "Confirmada") nunca casava e qualquer filtro
  // diferente de "Todos" esvaziava o calendário (ver docs/decisoes.md).
  const [typeFilter, setTypeFilter] = useState<'todos' | Atendimentos>(
    'todos',
  );
  // Filtro inicial por query string (ex.: Relatórios → /app/agenda?status=falta).
  // Valor inválido é ignorado e cai em "todos".
  const statusInicial = useSearchParams()?.get('status');
  const [statusFilter, setStatusFilter] = useState<
    'todos' | AppointmentStatus
  >(() =>
    statusInicial &&
    (STATUS_AGENDAMENTO as readonly string[]).includes(statusInicial)
      ? (statusInicial as AppointmentStatus)
      : 'todos',
  );
  const [showFilters, setShowFilters] = useState(false);
  const [selectedAppointment, setSelectedAppointment] =
    useState<AppointmentRecord | null>(null);
  const [pendingCancel, setPendingCancel] =
    useState<AppointmentRecord | null>(null);
  const [pendingDelete, setPendingDelete] =
    useState<AppointmentRecord | null>(null);
  const [pendingComplete, setPendingComplete] =
    useState<AppointmentRecord | null>(null);

  // Modo persona (admin agindo em nome de um nutricionista): a agenda
  // mostra os dados dele (o header vai na requisição, ver lib/api.ts)
  // e TODAS as ações existem — criar, mudar status, concluir,
  // remarcar e excluir — com confirmação dupla antes de cada uma (ver
  // lib/persona.ts) e auditoria na API. A exclusão continua valendo
  // para qualquer status em persona (exceção da PR #60).
  const persona = usePersonaStore((state) => state.persona);

  const settings = useSettingsStore((state) => state.settings);
  const loadSettings = useSettingsStore((state) => state.loadSettings);
  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);

  const router = useRouter();

  const { weekDates, selectedDate, setSelectedDate, rangeLabel, goToPreviousWeek, goToNextWeek, goToToday, goToDate } =
  useWeekNavigation();

  const monthNav = useMonthNavigation();

  // Recarrega quando a persona muda (entrar/sair no admin ou no
  // banner): sem o header a lista é a do dono da sessão; com ele, a
  // do nutricionista-alvo. Também reconcilia a lista após excluir: a
  // remoção local é otimista e o refetch garante que a tela reflete o
  // servidor (se a exclusão não persistiu, a consulta volta à lista em
  // vez de sumir em silêncio).
  const loadAppointments = useCallback(async (silent = false) => {
    setLoading(true);
    try {
      const response = await apiRequest<{agendamentos: AppointmentRecord[]}>("/appointments");
      setAppointments(response.agendamentos);
    } catch (reason) {
      if (!silent) {
        toast.error(reason instanceof Error ? reason.message : "Erro ao buscar dados.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAppointments();
  }, [persona?.nutricionistaId, loadAppointments]);

  useEffect(() => {
    setConfig({
      title: "Agenda",
      subtitle: "Organize seus atendimentos",
      actions: (
        <button
          className="btn-primary"
          onClick={() => void abrirNovoAtendimento()}
        >
          <Plus size={15} />
          Novo atendimento
          <ShortcutLabel label="Ctrl N" />
        </button>
      )
    });

    return reset;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset, persona?.nutricionistaId]);

  // Abrir o formulário de criação. A confirmação dupla em persona
  // acontece no submit do formulário (forms-appointment.tsx): é lá
  // que a criação realmente acontece — confirmar antes abriria o
  // modal mesmo para quem desiste sem salvar, e o formulário também
  // é aberto pelo dashboard e pela lista de pacientes.
  const abrirNovoAtendimento = useCallback(
    (data?: AppointmentCreateInput) => {
      openModal(
        <FormsNewAppointment
          data={data}
          onClose={() => {
            closeModal();
          }}
          onCreated={(newAppointment) => {
            setAppointments((current) => [newAppointment, ...current]);
          }}
          // Edição do agendamento futuro a partir do aviso de consulta
          // futura: o formulário vira edição (PATCH) e a lista precisa
          // refletir o agendamento atualizado, como na edição normal.
          onUpdated={(updated) => {
            setAppointments((current) =>
              current.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            );
          }}
        />,
      );
    },
    [openModal, closeModal],
  );

  // Consulta antiga sem paciente vinculado (criada antes de o novo
  // atendimento cadastrar o paciente junto): o detalhe oferece
  // cadastrar o paciente com o nome já preenchido e vincula a consulta
  // a ele — depois disso o "Abrir Ficha" aparece no mesmo detalhe.
  const cadastrarPacienteDaConsulta = useCallback(
    (appointment: AppointmentRecord) => {
      openModal(
        <FormsNewPatient
          prefill={{ nome: appointment.pacienteNome }}
          onClose={() => {
            closeModal();
          }}
          onCreated={(patient: PatientRecord) => {
            void (async () => {
              // O cadastro já confirmou em persona no formulário; o
              // vínculo é outra alteração nos dados do alvo.
              if (
                !(await confirmarAcaoEmPersona(
                  'Esta alteração muda os dados desse nutricionista',
                ))
              ) {
                toast.info(
                  'Paciente cadastrado. Edite a consulta e selecione o paciente para vincular.',
                );
                return;
              }
              try {
                const response = await apiRequest<{
                  agendamento: AppointmentRecord;
                }>(`/appointments/${appointment.id}`, {
                  method: 'PATCH',
                  data: { pacienteId: patient.id },
                });
                setAppointments((current) =>
                  current.map((item) =>
                    item.id === response.agendamento.id
                      ? response.agendamento
                      : item,
                  ),
                );
                setSelectedAppointment(response.agendamento);
                toast.success('Paciente cadastrado e vinculado à consulta.');
              } catch (reason) {
                toast.error(
                  reason instanceof Error
                    ? `Paciente cadastrado, mas não foi possível vincular à consulta: ${reason.message}`
                    : 'Paciente cadastrado, mas não foi possível vincular à consulta. Edite a consulta e selecione o paciente.',
                );
              }
            })();
          }}
        />,
        'side',
      );
    },
    [openModal, closeModal],
  );

  // Busca, modalidade e status valem para as três visões; só o recorte de
  // data muda (semana, mês inteiro ou dia selecionado).
  const matchesSearchFilters = useCallback(
    (appointment: AppointmentRecord) => {
      const matchesName = appointment.pacienteNome
        .toLocaleLowerCase('pt-BR')
        .includes(query.trim().toLocaleLowerCase('pt-BR'));
      const matchesType =
        typeFilter === 'todos' || appointment.atendimento === typeFilter;
      const matchesStatus =
        statusFilter === 'todos' || appointment.status === statusFilter;
      return matchesName && matchesType && matchesStatus;
    },
    [query, typeFilter, statusFilter],
  );

  const filtered = useMemo(
    () =>
      appointments
        .filter(
          (appointment) =>
            weekDates.includes(appointment.data) &&
            matchesSearchFilters(appointment),
        )
        .sort((a, b) => a.horario.localeCompare(b.horario)),
    [appointments, weekDates, matchesSearchFilters],
  );

  // Sem recorte de data: alimenta os contadores da visão de mês, que cobre
  // o mês inteiro (a lista da semana continua usando `filtered`).
  const monthFiltered = useMemo(
    () =>
      appointments
        .filter(matchesSearchFilters)
        .sort((a, b) => a.horario.localeCompare(b.horario)),
    [appointments, matchesSearchFilters],
  );

  const selectedDayAppointments = filtered
    .filter((appointment) => appointment.data === selectedDate)
    .sort((a, b) => a.horario.localeCompare(b.horario));

  const weekCountWithoutCanceled = filtered.filter((appointment) => appointment.status != "cancelada").length;

  const confirmedCount = filtered.filter(
    (appointment) => appointment.status === 'confirmada',
  ).length;
  const pendingCount = filtered.filter(
    (appointment) => appointment.status === 'aguardando_confirmacao',
  ).length;
  const missedCount = filtered.filter(
    (appointment) => appointment.status === 'falta',
  ).length;
  const hasFilters =
    query.trim() !== '' || typeFilter !== 'todos' || statusFilter !== 'todos';

  function resetFilters() {
    setQuery('');
    setTypeFilter('todos');
    setStatusFilter('todos');
  }

  async function updateStatus(appointment: AppointmentRecord, status: AppointmentStatus) {
    // Em modo persona, a confirmação dupla vem antes da mudança de
    // status; os modais de cancelar-perto e de concluir (com o
    // lançamento) continuam sendo o segundo passo.
    if (
      !(await confirmarAcaoEmPersona(
        "Esta alteração muda os dados desse nutricionista",
      ))
    ) {
      return;
    }
    // Cancelar perto da consulta não bloqueia: pede confirmação usando o
    // limite configurado ("avisar ao cancelar com menos de X horas").
    if (status === "cancelada") {
      const limiteHoras = settings?.avisoCancelamentoHoras ?? DEFAULT_SETTINGS.avisoCancelamentoHoras;
      if (limiteHoras > 0 && horasAteConsulta(appointment.data, appointment.horario) < limiteHoras) {
        setPendingCancel(appointment);
        return;
      }
    }

    // Concluir consulta particular pede valor e forma de pagamento: o
    // lançamento de receita é criado junto, no Financeiro.
    if (status === "concluida" && appointment.atendimento === "particular") {
      setPendingComplete(appointment);
      return;
    }

    await doUpdateStatus(appointment, status);
  }

  async function doUpdateStatus(appointment: AppointmentRecord, status: AppointmentStatus, financeiro?: ConclusaoFinanceira) {
    setPendingCancel(null);
    setPendingComplete(null);
    // Atualização otimista do status: se o PATCH falhar, reverte — sem
    // isto a tela mostrava o status novo enquanto o servidor mantinha o
    // antigo, e o botão Excluir aparecia para uma consulta que a API
    // recusa excluir (422 CONSULTA_NAO_CANCELADA).
    const previousStatus = appointment.status;
    setAppointments((current) =>
      current.map((item) =>
        item.id === appointment.id ? { ...item, status } : item,
      ),
    );

    const payload = { status, ...(financeiro ? { financeiro } : {}) };

    setLoading(true);
    try {
      await apiRequest(`/appointments/${appointment.id}`, { method: "PATCH", data: payload });
      toast.success(
        financeiro
          ? "Consulta concluída e lançamento criado no Financeiro."
          : "Status atualizado com sucesso."
      );
    } catch (reason) {
      setAppointments((current) =>
        current.map((item) =>
          item.id === appointment.id ? { ...item, status: previousStatus } : item,
        ),
      );
      toast.error(
        reason instanceof Error ? reason.message : "Não foi possível editar o status do atendimento."
      );
    } finally {
      setLoading(false);
    }

    setSelectedAppointment(null);
  }

  // Excluir só existe para consultas canceladas (trava da API, ver
  // docs/decisoes.md): o cancelamento em si continua sendo o PATCH de
  // status acima — aqui só some o registro cancelado do histórico.
  // Em modo persona, a confirmação dupla vem antes do diálogo de
  // exclusão (o diálogo é o segundo passo).
  async function solicitarExclusao(appointment: AppointmentRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta exclusão altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    setPendingDelete(appointment);
  }

  async function doDeleteAppointment(appointment: AppointmentRecord) {
    setPendingDelete(null);
    setLoading(true);
    try {
      await apiRequest(`/appointments/${appointment.id}`, { method: "DELETE" });
      setAppointments((current) =>
        current.filter((item) => item.id !== appointment.id),
      );
      toast.success("Consulta excluída.");
      // Reconcilia com o servidor (silencioso: a exclusão já foi
      // confirmada; uma falha aqui não desfaz o sucesso nem mostra erro).
      await loadAppointments(true);
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : "Não foi possível excluir a consulta."
      );
    } finally {
      setLoading(false);
    }

    setSelectedAppointment(null);
  }

  const handleOpenShortcuts = useCallback(() => {
      abrirNovoAtendimento();
    }, [abrirNovoAtendimento]);

  useKeyboardShortcut("n", handleOpenShortcuts);

  return (
    <div className="min-h-screen bg-[var(--panel-soft)] text-[var(--ink-soft)]">
      <main className="agenda-main">
        <div className="agenda-content">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
                {view === 'Mês'
                  ? 'PLANEJAMENTO MENSAL'
                  : view === 'Dia'
                    ? 'AGENDA DO DIA'
                    : 'PLANEJAMENTO SEMANAL'}
              </div>
              <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
                {persona
                  ? `Agenda de ${persona.nome}`
                  : 'Sua agenda, sem complicação'}
              </h1>
              <p className="mt-1 max-w-[620px] text-[12px] leading-5 text-[var(--muted)]">
                {persona
                  ? `Você está vendo a agenda de ${persona.nome} em modo persona. Criar, editar, concluir, remarcar e excluir funcionam como na agenda dele — cada alteração pede confirmação e é registrada em auditoria.`
                  : 'Visualize os atendimentos, confirme horários e identifique espaços livres para organizar a rotina.'}
              </p>
            </div>
            {view === 'Mês' ? (
              <WeekNavigator
                rangeLabel={monthNav.monthLabel}
                onPrevious={monthNav.goToPreviousMonth}
                onNext={monthNav.goToNextMonth}
                onToday={() => {
                  monthNav.goToToday();
                  if (monthNav.today) setSelectedDate(monthNav.today);
                }}
                previousLabel="Mês anterior"
                nextLabel="Próximo mês"
              />
            ) : (
              <WeekNavigator
                rangeLabel={rangeLabel}
                onPrevious={goToPreviousWeek}
                onNext={goToNextWeek}
                onToday={goToToday}
              />
            )}
          </div>

          {/* Trilha do dia selecionado, no topo: progresso dos
              atendimentos do dia (verde feito/passado, amarelo
              atual/próximo, cinza seguintes). Usa os mesmos
              agendamentos filtrados da lista do dia e o fuso das
              Configurações para hoje/agora. */}
          {selectedDate && (
            <TrilhaDia
              appointments={selectedDayAppointments}
              selectedDate={selectedDate}
              timezone={settings?.timezone ?? DEFAULT_SETTINGS.timezone}
              hasFilters={hasFilters}
              onSelectAppointment={setSelectedAppointment}
            />
          )}

          <section className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <div className="agenda-panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <CalendarDays size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Atendimentos na semana
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {weekCountWithoutCanceled}
                </div>
              </div>
            </div>
            <div className="agenda-panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <CheckCircle2 size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">Confirmadas</div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {confirmedCount}
                </div>
              </div>
            </div>
            <button
              onClick={() => setStatusFilter('aguardando_confirmacao')}
              className="agenda-panel flex items-center gap-3 p-4 text-left transition hover:border-[var(--line-strong)]"
            >
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)]">
                <Clock3 size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Aguardando confirmação
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {pendingCount}
                </div>
              </div>
              <ChevronRight size={15} className="ml-auto text-[var(--muted)]" />
            </button>
            <button
              onClick={() => setStatusFilter('falta')}
              className="agenda-panel flex items-center gap-3 p-4 text-left transition hover:border-[var(--line-strong)]"
            >
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
                <CircleAlert size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Faltas para revisar
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {missedCount}
                </div>
              </div>
              <ChevronRight size={15} className="ml-auto text-[var(--muted)]" />
            </button>
          </section>

          <section className="agenda-panel overflow-hidden">
            <div className="flex flex-col gap-4 border-b border-[var(--line)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[14px] font-bold text-[var(--ink)]">
                    Calendário de atendimentos
                  </h2>
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    Selecione um dia para ver a agenda detalhada.
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-[var(--panel-soft)] p-1">
                  <button
                    onClick={() => setView('Semana')}
                    className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${view === 'Semana' ? 'bg-[var(--panel)] text-[var(--green-text)] shadow-sm' : 'text-[var(--muted)]'}`}
                  >
                    Semana
                  </button>
                  <button
                    onClick={() => setView('Mês')}
                    className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${view === 'Mês' ? 'bg-[var(--panel)] text-[var(--green-text)] shadow-sm' : 'text-[var(--muted)]'}`}
                  >
                    Mês
                  </button>
                  <button
                    onClick={() => setView('Dia')}
                    className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${view === 'Dia' ? 'bg-[var(--panel)] text-[var(--green-text)] shadow-sm' : 'text-[var(--muted)]'}`}
                  >
                    Dia
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[var(--muted)] lg:w-[260px]">
                  <Search size={14} />
                  <input
                    aria-label="Buscar consulta por nome do paciente"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Buscar paciente..."
                    className="w-full bg-transparent text-[11px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filtrar modalidade"
                    value={typeFilter}
                    onChange={(event) =>
                      setTypeFilter(
                        event.target.value as 'todos' | Atendimentos,
                      )
                    }
                    className="agenda-select"
                  >
                    <option value="todos">Todos os atendimentos</option>
                    <option value="particular">
                      {ATENDIMENTOS_LABELS.particular}
                    </option>
                    <option value="hospitalar">
                      {ATENDIMENTOS_LABELS.hospitalar}
                    </option>
                  </select>
                  <select
                    aria-label="Filtrar status da consulta"
                    value={statusFilter}
                    onChange={(event) =>
                      setStatusFilter(
                        event.target.value as 'todos' | AppointmentStatus,
                      )
                    }
                    className="agenda-select"
                  >
                    <option value="todos">Todos os status</option>
                    {STATUS_AGENDAMENTO.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_AGENDAMENTO_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  <button
                    className="agenda-secondary"
                    onClick={() => setShowFilters((current) => !current)}
                  >
                    <SlidersHorizontal size={13} />
                    {showFilters ? 'Menos filtros' : 'Filtros'}
                  </button>
                  {hasFilters && (
                    <button
                      onClick={resetFilters}
                      className="flex items-center gap-1 px-2 text-[11px] font-semibold text-[var(--green-text)]"
                    >
                      <RotateCcw size={12} />
                      Limpar
                    </button>
                  )}
                </div>
              </div>
              {showFilters && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--panel-soft)] p-3 text-[11px] text-[var(--muted)]">
                  <ListFilter size={14} />
                  <span>
                    Os filtros afetam a trilha do dia, os cartões da semana, os
                    contadores do mês e a lista do dia selecionado.
                  </span>
                  <button
                    className="ml-auto font-semibold text-[var(--green-text)]"
                    onClick={resetFilters}
                  >
                    Redefinir filtros
                  </button>
                </div>
              )}
            </div>

            {view === 'Semana' ? (
              <WeekCalendar
                weekDates={weekDates}
                selectedDate={selectedDate}
                appointments={filtered}
                onSelectDate={setSelectedDate}
                onSelectAppointment={setSelectedAppointment}
                onAddAppointment={(date) => {
                  void abrirNovoAtendimento({ data: date } as AppointmentCreateInput);
                }}
              />
            ) : view === 'Mês' ? (
              <MonthCalendar
                monthWeeks={monthNav.monthWeeks}
                displayedMonth={monthNav.displayedMonth}
                today={monthNav.today}
                selectedDate={selectedDate}
                weekdayHeaders={monthNav.weekdayHeaders}
                appointments={monthFiltered}
                onSelectDate={(date) => {
                  goToDate(date);
                  setView('Dia');
                }}
              />
            ) : (
              <div className="p-4 sm:p-5">
                <div className="mb-4 flex items-center gap-3">
                  <div className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                    <CalendarDays size={20} />
                  </div>
                  <div>
                    <h3 className="text-[13px] font-bold text-[var(--ink)]">
                      {diaSemanaLongo(selectedDate)}
                    </h3>
                    <p className="mt-1 text-[11px] text-[var(--muted)]">
                      {dateLabel(selectedDate)} ·{' '}
                      {selectedDayAppointments.length} atendimentos
                    </p>
                  </div>
                  <button
                    onClick={() => void abrirNovoAtendimento({ data: selectedDate } as AppointmentCreateInput)}
                    className="agenda-primary ml-auto"
                  >
                    <Plus size={14} />
                    Agendar
                  </button>
                </div>
                {selectedDayAppointments.length ? (
                  <div className="space-y-2">
                    {selectedDayAppointments.map((appointment) => (
                      <button
                        key={appointment.id}
                        onClick={() => setSelectedAppointment(appointment)}
                        className="flex w-full items-center gap-3 rounded-xl border border-[var(--line)] p-3 text-left transition hover:bg-[var(--panel-soft)] sm:gap-4 sm:p-4"
                      >
                        <div className="w-12 shrink-0 text-[12px] font-bold text-[var(--ink-soft)]">
                          {appointment.horario}
                        </div>
                        <div className={`agenda-avatar ${statusToColor(appointment.status)}`}>
                          {getInitials(appointment.pacienteNome)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12px] font-semibold text-[var(--ink)]">
                            {appointment.pacienteNome}
                          </div>
                          <div className="mt-1 text-[10px] text-[var(--muted)]">
                            {TIPOS_CONSULTA_LABELS[appointment.tipoConsulta]} · {appointment.duracao} min
                          </div>
                          <div className="mt-1 flex items-center gap-1 text-[10px] text-[var(--muted)]">
                            <MapPin size={11} />
                            {LOCAIS_LABELS[appointment.local]}
                          </div>
                        </div>
                        <span
                          className={`appointment-status hidden sm:inline-flex ${statusStyles[appointment.status]}`}
                        >
                          {STATUS_AGENDAMENTO_LABELS[appointment.status]}
                        </span>
                        <ChevronRight size={15} className="text-[var(--muted)]" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[var(--line)] px-5 py-12 text-center">
                    <CalendarDays
                      size={24}
                      className="mx-auto text-[var(--muted)]"
                    />
                    <p className="mt-3 text-[13px] font-semibold text-[var(--ink)]">
                      Agenda livre neste dia
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--muted)]">
                      Você pode reservar um horário para um paciente.
                    </p>
                    <button
                      onClick={() => void abrirNovoAtendimento({ data: selectedDate } as AppointmentCreateInput)}
                      className="agenda-primary mt-4"
                    >
                      <Plus size={14} />
                      Nova consulta
                    </button>
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--line)] px-4 py-3 sm:px-5">
              <span className="text-[10px] font-semibold text-[var(--muted)]">
                STATUS
              </span>
              <span className="appointment-status status-confirmed">
                <CheckCircle2 size={10} />
                Confirmada
              </span>
              <span className="appointment-status status-waiting">
                <Clock3 size={10} />
                Aguardando confirmação
              </span>
              <span className="appointment-status status-done">Concluída</span>
              <span className="appointment-status status-missed">
                <CircleAlert size={10} />
                Falta
              </span>
            </div>
          </section>
        </div>
      </main>

      {notice && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex max-w-[calc(100vw-2rem)] items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-[12px] text-[var(--ink-soft)] shadow-lg"
        >
          <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--green-text)]" />
          <span>{notice}</span>
          <button
            aria-label="Fechar aviso"
            onClick={() => setNotice('')}
            className="ml-2 text-[var(--muted)]"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {selectedAppointment && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#17251d]/35 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget)
              setSelectedAppointment(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="appointment-detail-title"
            className="my-auto w-full max-w-[460px] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`agenda-avatar h-12 w-12 rounded-2xl text-[12px] ${statusToColor(selectedAppointment.status)}`}
                >
                  {getInitials(selectedAppointment.pacienteNome)}
                </div>
                <div>
                  <h2
                    id="appointment-detail-title"
                    className="text-[17px] font-bold text-[var(--ink)]"
                  >
                    {selectedAppointment.pacienteNome}
                  </h2>
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    {TIPOS_CONSULTA_LABELS[selectedAppointment.tipoConsulta]}
                  </p>
                </div>
              </div>
              <button
                aria-label="Fechar detalhes"
                onClick={() => setSelectedAppointment(null)}
                className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
              >
                <X size={17} />
              </button>
            </div>
            <div className="mt-5 space-y-3 rounded-xl bg-[var(--panel-soft)] p-4">
              <div className="flex items-center gap-2 text-[12px] text-[var(--ink-soft)]">
                <CalendarDays size={15} className="text-[var(--muted)]" />
                {selectedAppointment.data}
              </div>
              <div className="flex items-center gap-2 text-[12px] text-[var(--ink-soft)]">
                <Clock3 size={15} className="text-[var(--muted)]" />
                {selectedAppointment.horario} · {selectedAppointment.duracao}{' '}
                minutos
              </div>
              <div className="flex items-center gap-2 text-[12px] text-[var(--ink-soft)]">
                {selectedAppointment.local === 'online' ? (
                  <Video size={15} className="text-[var(--muted)]" />
                ) : selectedAppointment.local === 'hospital' ? (
                  <Hospital size={15} className="text-[var(--muted)]" />
                ) : (
                  <MapPin size={15} className="text-[var(--muted)]" />
                )}
                {LOCAIS_LABELS[selectedAppointment.local]}
              </div>
              <div className="flex items-center gap-2 text-[12px] text-[var(--ink-soft)]">
                <UserRound size={15} className="text-[var(--muted)]" />
                Atendimento {TIPOS_CONSULTA_LABELS[selectedAppointment.tipoConsulta]}
              </div>
              <div className="pt-1">
                <span
                  className={`appointment-status ${statusStyles[selectedAppointment.status]}`}
                >
                  {STATUS_AGENDAMENTO_LABELS[selectedAppointment.status]}
                </span>
              </div>
            </div>
            <div className="mt-5">
              <div className="mb-2 text-[11px] font-semibold text-[var(--ink-soft)]">
                Atualizar status
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    'confirmada',
                    'concluida',
                    'falta',
                    'cancelada',
                  ] as AppointmentStatus[]
                ).map((status) => (
                  <button
                    key={status}
                    onClick={() => updateStatus(selectedAppointment, status)}
                    disabled={selectedAppointment.status === status}
                    className={`rounded-lg border px-3 py-2 text-[10px] font-semibold transition disabled:cursor-default disabled:opacity-45 ${status === 'falta' ? 'border-[var(--line)] text-[var(--red-text)] hover:bg-[var(--red-soft)]' : 'border-[var(--line)] text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]'}`}
                  >
                    {STATUS_AGENDAMENTO_LABELS[status]}
                  </button>
                ))}
              </div>
              <p className="mt-3 text-[10px] leading-4 text-[var(--muted)]">
                Registre faltas com cuidado e revise o contexto antes de decidir sobre o próximo contato.
              </p>
              {selectedAppointment.atendimento === 'hospitalar' && (
                <p className="mt-2 text-[10px] leading-4 text-[var(--muted)]">
                  Atendimento hospitalar: ao concluir, nenhum lançamento é
                  criado no Financeiro (faturamento institucional).
                </p>
              )}
            </div>
            <div className="mt-5 flex justify-end border-t border-[var(--line)] pt-4 gap-2">
              {/* Excluir vale para a consulta cancelada — e, em modo
                  persona, para qualquer status (exceção da PR #60, ver
                  docs/decisoes.md). A confirmação dupla em persona é o
                  modal genérico (lib/persona.ts); o diálogo abaixo é o
                  segundo passo. */}
              {(selectedAppointment.status === 'cancelada' || persona) && (
                <button
                  onClick={() => void solicitarExclusao(selectedAppointment)}
                  className="mr-auto flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 py-2 text-[11px] font-semibold text-[var(--red-text)] hover:bg-[var(--red-soft)]"
                >
                  <Trash2 size={13} />
                  Excluir consulta
                </button>
              )}
              {/* Editar abre o mesmo formulário de agendamento, pré-preenchido
                  com os dados da consulta (PATCH). Em modo persona a edição
                  também aparece: o formulário pede a confirmação dupla no
                  submit (como na criação) e a API registra em auditoria. */}
              <button
                onClick={() =>
                  openModal(
                    <FormsNewAppointment
                      appointment={selectedAppointment}
                      onClose={() => {
                        closeModal();
                      }}
                      onUpdated={(updated) => {
                        setAppointments((current) =>
                          current.map((item) =>
                            item.id === updated.id ? updated : item,
                          ),
                        );
                        setSelectedAppointment(updated);
                      }}
                    />,
                  )
                }
                className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 py-2 text-[11px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]"
              >
                <Pencil size={13} />
                Editar
              </button>
              <Button
                variant="secondary"
                onClick={() => setSelectedAppointment(null)}
              >
                Fechar
              </Button>
              {selectedAppointment.pacienteId ? (
                <Button
                  variant="primary"
                  onClick={() => {
                    router.push(
                      `/app/paciente?id=${selectedAppointment.pacienteId}`,
                    );
                  }}
                >
                  <FileText size={14} />
                  Abrir Ficha
                </Button>
              ) : (
                // Consulta sem paciente vinculado não tem ficha para
                // abrir: em vez de o botão simplesmente sumir, o
                // caminho é cadastrar o paciente e vincular (acima).
                <Button
                  variant="primary"
                  onClick={() =>
                    cadastrarPacienteDaConsulta(selectedAppointment)
                  }
                >
                  <UserRound size={14} />
                  Cadastrar paciente
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {pendingCancel && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-[420px] rounded-2xl bg-[var(--panel)] p-5 shadow-xl"
          >
            <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)]">
              <CircleAlert size={19} />
            </div>
            <h2 className="text-[16px] font-bold text-[var(--ink)]">
              Cancelar uma consulta próxima
            </h2>
            <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">
              Esta consulta acontece em menos de{" "}
              {settings?.avisoCancelamentoHoras ??
                DEFAULT_SETTINGS.avisoCancelamentoHoras}{" "}
              horas. Cancelar agora pode deixar um horário vago sem tempo de
              reposição. Deseja cancelar mesmo assim?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPendingCancel(null)}>
                Voltar
              </Button>
              <button
                className="rounded-lg bg-[var(--red)] px-4 py-2 text-[12px] font-semibold text-[var(--on-red)]"
                onClick={() => void doUpdateStatus(pendingCancel, "cancelada")}
              >
                Cancelar consulta
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingDelete && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-appointment-title"
            className="w-full max-w-[420px] rounded-2xl bg-[var(--panel)] p-5 shadow-xl"
          >
            <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
              <Trash2 size={19} />
            </div>
            <h2 id="delete-appointment-title" className="text-[16px] font-bold text-[var(--ink)]">
              {persona ? 'Excluir consulta?' : 'Excluir consulta cancelada?'}
            </h2>
            <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">
              {pendingDelete.pacienteNome} · {pendingDelete.data} às{' '}
              {pendingDelete.horario}. A consulta some do histórico e esta
              ação não pode ser desfeita.
              {persona &&
                ` Em modo persona, consultas em qualquer status podem ser excluídas — a ação será registrada em auditoria em seu nome, em nome de ${persona.nome}.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPendingDelete(null)}>
                Voltar
              </Button>
              <button
                className="rounded-lg bg-[var(--red)] px-4 py-2 text-[12px] font-semibold text-[var(--on-red)]"
                onClick={() => void doDeleteAppointment(pendingDelete)}
              >
                Excluir consulta
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingComplete && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#17251d]/35 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget)
              setPendingComplete(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="complete-appointment-title"
            className="my-auto w-full max-w-[500px] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
          >
            <CompleteAppointmentForm
              appointment={pendingComplete}
              settings={settings}
              submitting={loading}
              onConfirm={(financeiro) =>
                void doUpdateStatus(pendingComplete, "concluida", financeiro)
              }
              onCancel={() => setPendingComplete(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// O `useSearchParams()` da página exige um Suspense boundary para o
// `next build` com `output: 'export'` conseguir pré-renderizar a página
// estática (o filtro inicial vem por query string, sem valor em build).
export default function AgendaPage() {
  return (
    <Suspense>
      <AgendaPageContent />
    </Suspense>
  );
}
