'use client';

import {
  ArrowDownUp,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Plus,
  Search,
  SlidersHorizontal,
  Users,
  X,
  CircleAlert,
  Clock3,
  CheckCircle2,
  RotateCcw,
  Phone,
  Mail,
  FileText,
  Eye,
  Archive,
  ArchiveRestore,
  Pencil,
} from 'lucide-react';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { useModalStore } from '../../../stores/modal-store';
import { useHeaderStore } from '../../../stores/header-store';
import { FormsNewPatient } from '../../../components/pacientes/forms-patient';
import { apiRequest } from '../../../lib/api';
import { toast } from 'sonner';
import { PatientPage, PatientListRecord, PATIENT_STATUS, PATIENT_STATUS_LABELS, ATENDIMENTOS, ATENDIMENTOS_LABELS, SEX_LABELS, type AppointmentRecord } from '@salgaapp/shared';
import { getInitials } from '../../../utils/name';
import { useRouter } from 'next/navigation';
import { FormsNewAppointment } from '../../../components/agenda/forms-appointment';
import { Button } from '../../../components/ui/button';
import { useAppointmentContext } from '../../../stores/appointment-store';
import { TablePagination } from '../../../components/ui/table/table-pagination';
import { ArchivePatientDialog } from '../../../components/pacientes/archive-patient-dialog';
import { BotaoAcessoAplicativoPaciente } from '../../../components/paciente/acesso-aplicativo';
import { ResumoAppPacienteModal } from '../../../components/pacientes/resumo-app-paciente';
import {
  archivePatient,
  archiveSuccessMessage,
  listFutureAppointments,
  restorePatient,
} from '../../../lib/archive-patient';
import { ShortcutLabel } from '../../../components/ui/label';
import { useKeyboardShortcut } from '../../../hooks/use-keyboard-shortcut';
import { calculateAgeByDate, formatarDataNascimento, parseDataPaciente, toExtensiveDate } from '../../../utils/date';
import { usePersonaStore } from '../../../stores/persona-store';
import { confirmarAcaoEmPersona } from '../../../lib/persona';

type PatientsResponse = { pacientes: PatientPage };

export default function PatientsPage() {
  const [patients, setPatients] = useState<PatientListRecord[]>([]);
  const [query, setQuery] = useState('');
  const [careFilter, setCareFilter] = useState('Todos');
  const [clinicalFilter, setClinicalFilter] = useState('Todas as condições');
  const [statusFilter, setStatusFilter] = useState('Todos os status');
  // Arquivamento: a lista carrega arquivados junto (incluirArquivados) e
  // este filtro decide o que mostrar — "ativos" é o comportamento de
  // antes (arquivados invisíveis); "arquivados" é onde se restaura.
  const [archivedFilter, setArchivedFilter] = useState<'ativos' | 'arquivados' | 'todos'>('ativos');
  const [sortAZ, setSortAZ] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<PatientListRecord | null>(null);
  // Arquivamento: o alvo do diálogo e as consultas futuras dele (null
  // enquanto carregam, para o diálogo esperar antes de confirmar).
  const [archiveTarget, setArchiveTarget] = useState<PatientListRecord | null>(null);
  const [archiveAppointments, setArchiveAppointments] = useState<AppointmentRecord[] | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, totalItems: 0 });

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);

  const setAppointmentPatient = useAppointmentContext((state) => state.setPatient);

  // Modo persona: a lista é a do nutricionista-alvo (a API resolve o
  // dono pelos dados do header de persona).
  const persona = usePersonaStore((state) => state.persona);

  useEffect(() => {
    setConfig({
      title: "Pacientes",
      actions: (
        <button
          className="btn-primary"
          onClick={() => openModal(<FormsNewPatient onClose={() => { closeModal(); }} />, "side")}
        >
          <Plus size={15} />
          Novo Paciente
          <ShortcutLabel label="Ctrl N" />
        </button>
      )
    });

    return reset;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

  useEffect(() => {
    setLoading(true);
    apiRequest<PatientsResponse>("/patients?incluirArquivados=true").then((response) => {
      setPagination({ page: response.pacientes.page, pageSize: response.pacientes.pageSize, totalItems: response.pacientes.total });
      setPatients(response.pacientes.items);
    }).catch((reason) => {
      toast.error(reason instanceof Error ? reason.message : "Erro ao buscar dados.");
    }).finally(() => {
      setLoading(false);
    });
// eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona?.nutricionistaId]);

  async function loadPatients(page: number) {
    const response = await apiRequest<{ pacientes: PatientPage }>(
      `/patients?page=${page}&pageSize=${pagination.pageSize}&incluirArquivados=true`
    );

    setPatients(response.pacientes.items);

    setPagination({
      page: response.pacientes.page,
      pageSize: response.pacientes.pageSize,
      totalItems: response.pacientes.total,
    });
  }

  const router = useRouter();

  // Dados do modal de detalhes, derivados do paciente selecionado.
  // `contato` é o contato principal — e-mail ou telefone (o cadastro
  // pede para repetir um dos dois): quando e-mail/telefone estão vazios,
  // o contato aparece na linha que combina com o formato dele.
  const selectedBirthDate = selectedPatient
    ? parseDataPaciente(selectedPatient.dataNascimento)
    : null;
  const selectedEmail =
    selectedPatient?.email ??
    (selectedPatient && selectedPatient.contato.includes("@")
      ? selectedPatient.contato
      : null);
  const selectedPhone =
    selectedPatient?.telefone ??
    (selectedPatient && !selectedPatient.contato.includes("@")
      ? selectedPatient.contato
      : null);

  const filteredPatients = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('pt-BR');
    return patients
      .filter(
        (patient) =>
          !normalizedQuery ||
          patient.nome.toLocaleLowerCase('pt-BR').includes(normalizedQuery),
      )
      .filter(
        (patient) => careFilter === 'Todos' || patient.agendamentos?.proximo?.atendimento === careFilter,
      )
      .filter(
        (patient) =>
          statusFilter === 'Todos os status' || patient.status === statusFilter,
      )
      .filter(
        (patient) =>
          archivedFilter === 'todos' ||
          (archivedFilter === 'arquivados' ? patient.arquivadoEm !== null : patient.arquivadoEm === null),
      )
      .sort((a, b) =>
        sortAZ
          ? a.nome.localeCompare(b.nome, 'pt-BR')
          : b.nome.localeCompare(a.nome, 'pt-BR'),
      );
  }, [patients, query, careFilter, statusFilter, archivedFilter, sortAZ]);

  // Os cartões contam só pacientes não arquivados — o sentido que já
  // tinham antes de os arquivados entrarem na carga da lista.
  const nonArchivedPatients = useMemo(
    () => patients.filter((patient) => patient.arquivadoEm === null),
    [patients],
  );
  const activeCount = nonArchivedPatients.filter(
    (patient) => patient.status === PATIENT_STATUS.ATIVO,
  ).length;
  const pendingCount = nonArchivedPatients.filter(
    (patient) => patient.status === PATIENT_STATUS.RETORNO_PENDENTE,
  ).length;
  const privateCount = nonArchivedPatients.filter(
    (patient) => patient.agendamentos?.proximo?.atendimento === ATENDIMENTOS.PARTICULAR,
  ).length;

  const hasFilters =
    query.trim() !== '' ||
    careFilter !== 'Todos' ||
    clinicalFilter !== 'Todas as condições' ||
    statusFilter !== 'Todos os status' ||
    archivedFilter !== 'ativos';

  function resetFilters() {
    setQuery('');
    setCareFilter('Todos');
    setClinicalFilter('Todas as condições');
    setStatusFilter('Todos os status');
    setArchivedFilter('ativos');
  }


  function markFollowUp(patient: PatientListRecord) {
    setPatients((current) =>
      current.map((item) =>
        item.id === patient.id ? { ...item, status: PATIENT_STATUS.ATIVO } : item,
      ),
    );
    setSelectedPatient({ ...patient });
    setNotice(`Retorno de ${patient.nome} marcado para acompanhamento.`);
    window.setTimeout(() => setNotice(''), 3500);
  }

  function openArchiveDialog(patient: PatientListRecord) {
    setArchiveTarget(patient);
    setArchiveAppointments(null);
    listFutureAppointments(patient.id)
      .then((appointments) => setArchiveAppointments(appointments))
      .catch(() => setArchiveAppointments([]));
  }

  async function confirmArchive() {
    if (!archiveTarget || archiving) return;
    if (
      !(await confirmarAcaoEmPersona(
        "Este arquivamento altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    setArchiving(true);
    try {
      const response = await archivePatient(archiveTarget.id);
      setPatients((current) =>
        current.filter((item) => item.id !== archiveTarget.id),
      );
      if (selectedPatient?.id === archiveTarget.id) setSelectedPatient(null);
      toast.success(archiveSuccessMessage(response.consultasCanceladas));
      setArchiveTarget(null);
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao arquivar paciente.',
      );
    } finally {
      setArchiving(false);
    }
  }

  function openEditPatient(patient: PatientListRecord) {
    setSelectedPatient(null);
    openModal(
      <FormsNewPatient
        data={patient}
        onClose={() => {
          closeModal();
        }}
        onCreated={(updated) => {
          // O registro atualizado não traz `agendamentos`: o spread
          // mantém o resumo da linha e o `arquivadoEm` novo.
          setPatients((current) =>
            current.map((item) =>
              item.id === updated.id ? { ...item, ...updated } : item,
            ),
          );
          setSelectedPatient((current) =>
            current?.id === updated.id ? { ...current, ...updated } : current,
          );
        }}
      />,
      "side",
    );
  }

  async function restoreArchived(patient: PatientListRecord) {
    try {
      const response = await restorePatient(patient.id);
      setPatients((current) =>
        current.map((item) =>
          item.id === patient.id ? { ...item, ...response.paciente } : item,
        ),
      );
      if (selectedPatient?.id === patient.id) setSelectedPatient(null);
      toast.success(`Paciente ${patient.nome} restaurado.`);
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao restaurar paciente.',
      );
    }
  }

  const handleOpenShortcuts = useCallback(() => {
      openModal(<FormsNewPatient onClose={() => { closeModal(); }} />, "side");
    }, [openModal, closeModal]);

  useKeyboardShortcut("n", handleOpenShortcuts);

  // ESC fecha o modal de detalhes (padrão do site; sem botão
  // "Fechar" embaixo — decisão de 2026-12-20, restam o X e o clique
  // fora).
  useEffect(() => {
    if (!selectedPatient) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedPatient(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedPatient]);

  return (
    <div className="min-h-screen">
      {mobileNavOpen && (
        <button
          aria-label="Fechar menu"
          className="fixed inset-0 z-10 bg-black/20 md:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <main className="main">
        <div className="content">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
                GESTÃO DE CUIDADO
              </div>
              <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
                Seus pacientes
              </h1>
              <p className="mt-1 max-w-[620px] text-[12px] leading-5 text-[var(--muted)]">
                Encontre rapidamente um paciente, revise seu acompanhamento e
                identifique quem precisa de atenção.
              </p>
            </div>
            <button
              className="btn-secondary"
              onClick={() => setShowFilters((current) => !current)}
            >
              <SlidersHorizontal size={15} />
              {showFilters ? 'Ocultar filtros' : 'Filtros avançados'}
              <ChevronDown
                size={13}
                className={showFilters ? 'rotate-180' : ''}
              />
            </button>
          </div>

          <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <Users size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Pacientes ativos
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {activeCount}
                </div>
              </div>
              <div className="ml-auto text-[10px] text-[var(--muted)]">
                de {nonArchivedPatients.length}
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)]">
                <Clock3 size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Retornos pendentes
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {pendingCount}
                </div>
              </div>
              <button
                onClick={() => {
                  setStatusFilter(PATIENT_STATUS.RETORNO_PENDENTE);
                  setShowFilters(true);
                }}
                className="ml-auto text-[11px] font-semibold text-[var(--green-text)]"
              >
                Revisar
              </button>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue-text)]">
                <ClipboardList size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Atendimento particular
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {privateCount}
                </div>
              </div>
              <div className="ml-auto text-[10px] text-[var(--muted)]">
                pacientes
              </div>
            </div>
          </section>

          <section className="panel overflow-hidden">
            <div className="border-b border-[var(--line)] p-4 sm:p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="section-title">Lista de pacientes</h2>
                  <p className="section-subtitle">
                    {filteredPatients.length} de {pagination.totalItems}{' '}
                    {pagination.totalItems === 1 ? 'resultado' : 'resultados'}
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <label className="flex min-w-0 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[var(--muted)] sm:w-[270px]">
                    <Search size={15} />
                    <input
                      aria-label="Buscar paciente por nome"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Buscar por nome..."
                      className="w-full bg-transparent text-[12px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                    />
                    <kbd className="hidden rounded border text-nowrap border-[var(--line)] bg-[var(--panel)] px-1.5 py-0.5 text-[9px] text-[var(--muted)] md:inline">
                      ⌘ K
                    </kbd>
                  </label>
                  <button
                    className="btn-secondary"
                    onClick={() => setSortAZ((current) => !current)}
                  >
                    <ArrowDownUp size={14} />
                    Nome {sortAZ ? 'A–Z' : 'Z–A'}
                  </button>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                  <SlidersHorizontal size={13} />
                  Filtrar:
                </span>
                <select
                  aria-label="Filtrar por tipo de atendimento"
                  value={careFilter}
                  onChange={(event) => setCareFilter(event.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="Todos">Todos os atendimentos</option>
                  {Object.values(ATENDIMENTOS).map((atendimento) => (
                    <option key={atendimento} value={atendimento}>
                      {ATENDIMENTOS_LABELS[atendimento]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por status"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option>Todos os status</option>
                  {Object.values(PATIENT_STATUS).map((status) => (
                    <option key={status} value={status}>
                      {PATIENT_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por arquivamento"
                  value={archivedFilter}
                  onChange={(event) => setArchivedFilter(event.target.value as 'ativos' | 'arquivados' | 'todos')}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="ativos">Pacientes ativos</option>
                  <option value="arquivados">Pacientes arquivados</option>
                  <option value="todos">Todos os pacientes</option>
                </select>
                {hasFilters && (
                  <button
                    onClick={resetFilters}
                    className="flex items-center gap-1 px-2 py-2 text-[11px] font-semibold text-[var(--green-text)] hover:text-[var(--green-text)]"
                  >
                    <RotateCcw size={12} />
                    Limpar filtros
                  </button>
                )}
              </div>
              {showFilters && (
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--panel-soft)] p-3 text-[11px] text-[var(--muted)]">
                  <CircleAlert size={14} className="text-[var(--muted)]" />
                  <span>
                    Use os filtros para localizar pacientes por modalidade de
                    atendimento ou necessidade de
                    acompanhamento.
                  </span>
                  <button
                    className="ml-auto font-semibold text-[var(--green-text)]"
                    onClick={resetFilters}
                  >
                    Redefinir
                  </button>
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-left">
                <thead>
                  <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
                    <th className="px-5 py-3">Paciente</th>
                    <th className="px-4 py-3">Atendimento</th>
                    <th className="px-4 py-3">Última consulta</th>
                    <th className="px-4 py-3">Próximo retorno</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredPatients.map((patient) => (
                    <tr
                      key={patient.id}
                      className="group transition-colors hover:bg-[var(--panel-soft)]"
                    >
                      <td className="px-5 py-3.5">
                        <button
                          onClick={() => setSelectedPatient(patient)}
                          className="flex items-center gap-3 text-left"
                        >
                          <span className={`avatar alt2`}>
                            {getInitials(patient.nome)}
                          </span>
                          <span className="min-w-0">
                            <span className="block whitespace-nowrap text-[12px] font-semibold text-[var(--ink)] group-hover:text-[var(--green-text)]">
                              {patient.nome}
                            </span>
                            <span className="mt-1 block max-w-[190px] truncate text-[10px] text-[var(--muted)]">
                              {patient.contato || 'Contato não informado'}
                            </span>
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`pill ${patient.agendamentos?.proximo?.atendimento === ATENDIMENTOS.PARTICULAR ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : 'bg-[var(--blue-soft)] text-[var(--blue-text)]'}`}
                        >
                          {patient.agendamentos.proximo ? ATENDIMENTOS_LABELS[patient.agendamentos.proximo.atendimento] : 'Tipo de atendimento não informado'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="whitespace-nowrap text-[11px] text-[var(--muted)]">
                          {patient.agendamentos.ultimo ? toExtensiveDate(patient.agendamentos.ultimo.data) : 'Sem consulta'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        {patient.agendamentos.proximo ? (
                          <span className="whitespace-nowrap text-[11px] text-[var(--ink-soft)]">
                            {toExtensiveDate(patient.agendamentos.proximo.data)}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--amber-text)]">
                            Não agendado
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="flex flex-wrap items-center gap-1">
                          <span
                            className={`pill ${patient.status === PATIENT_STATUS.ATIVO ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : patient.status === PATIENT_STATUS.RETORNO_PENDENTE ? 'bg-[var(--amber-soft)] text-[var(--amber-text)]' : 'bg-[var(--panel-soft)] text-[var(--muted)]'}`}
                          >
                            {patient.status === PATIENT_STATUS.ATIVO ? (
                              <CheckCircle2 size={11} />
                            ) : patient.status === PATIENT_STATUS.RETORNO_PENDENTE ? (
                              <Clock3 size={11} />
                            ) : (
                              <CircleAlert size={11} />
                            )}
                            {PATIENT_STATUS_LABELS[patient.status]}
                          </span>
                          {patient.arquivadoEm !== null && (
                            <span className="pill bg-[var(--panel-soft)] text-[var(--muted)]">
                              <Archive size={11} />
                              Arquivado
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 gap-1 flex justify-start">
                        <button
                          aria-label={`Ver detalhes de ${patient.nome}`}
                          onClick={() => setSelectedPatient(patient)}
                          className="rounded-lg border border-transparent p-2 text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          aria-label={`Editar paciente ${patient.nome}`}
                          onClick={() => openEditPatient(patient)}
                          className="rounded-lg border border-transparent p-2 text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                        >
                          <Pencil size={15} />
                        </button>
                        {patient.arquivadoEm !== null ? (
                          <button
                            aria-label={`Restaurar paciente ${patient.nome}`}
                            onClick={() => void restoreArchived(patient)}
                            className="rounded-lg border border-transparent p-2 text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                          >
                            <ArchiveRestore size={15} />
                          </button>
                        ) : (
                          <button
                            aria-label={`Arquivar paciente ${patient.nome}`}
                            onClick={() => openArchiveDialog(patient)}
                            className="rounded-lg border border-transparent p-2 text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--panel)] hover:text-[var(--red-text)]"
                          >
                            <Archive size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredPatients.length === 0 && (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--green-soft)] text-[var(--green-text)]">
                    <Search size={20} />
                  </div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                    Nenhum paciente encontrado
                  </h3>
                  <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                    Tente outro nome ou ajuste os filtros para ampliar os
                    resultados.
                  </p>
                  <button
                    onClick={resetFilters}
                    className="mt-4 text-[12px] font-semibold text-[var(--green-text)]"
                  >
                    Limpar busca e filtros
                  </button>
                </div>
              )}
            </div>
            {/* Footer com paginação */}
            <TablePagination pagination={pagination} onPageChange={loadPatients} />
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

      {selectedPatient && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#17251d]/35 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedPatient(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="patient-details-title"
            className="my-auto w-full max-w-[640px] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`grid h-12 w-12 place-items-center rounded-2xl bg-[var(--green-soft)] text-[13px] font-bold text-[var(--green-text)] alt2`}
                >
                  {getInitials(selectedPatient.nome)}
                </div>
                <div>
                  <h2
                    id="patient-details-title"
                    className="text-[17px] font-bold text-[var(--ink)]"
                  >
                    {selectedPatient.nome}
                  </h2>
                  <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
                    Paciente
                    {selectedPatient.arquivadoEm !== null && (
                      <span className="pill bg-[var(--panel-soft)] text-[var(--muted)]">
                        <Archive size={11} />
                        Arquivado
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <button
                aria-label="Fechar detalhes"
                onClick={() => setSelectedPatient(null)}
                className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
              >
                <X size={17} />
              </button>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[var(--panel-soft)] p-3">
                <div className="text-[10px] text-[var(--muted)]">Atendimento</div>
                <div className="mt-1 text-[12px] font-semibold text-[var(--ink)]">
                  {selectedPatient.agendamentos?.proximo
                    ? ATENDIMENTOS_LABELS[selectedPatient.agendamentos.proximo.atendimento]
                    : 'Tipo de atendimento não informado'}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--panel-soft)] p-3">
                <div className="text-[10px] text-[var(--muted)]">Status</div>
                <div className="mt-1 text-[12px] font-semibold text-[var(--ink)]">
                  {PATIENT_STATUS_LABELS[selectedPatient.status]}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--panel-soft)] p-3">
                <div className="text-[10px] text-[var(--muted)]">Nascimento</div>
                <div className="mt-1 text-[12px] font-semibold text-[var(--ink)]">
                  {formatarDataNascimento(selectedPatient.dataNascimento)}
                  {selectedBirthDate !== null &&
                    ` · ${calculateAgeByDate(selectedBirthDate)} anos`}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--panel-soft)] p-3">
                <div className="text-[10px] text-[var(--muted)]">Sexo</div>
                <div className="mt-1 text-[12px] font-semibold text-[var(--ink)]">
                  {SEX_LABELS[selectedPatient.sexo]}
                </div>
              </div>
              <div className="col-span-2 rounded-xl border border-[var(--line)] p-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[10px] text-[var(--muted)]">
                      Última consulta
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--ink-soft)]">
                      {selectedPatient.agendamentos?.ultimo
                        ? toExtensiveDate(selectedPatient.agendamentos.ultimo.data)
                        : 'Sem consulta'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--muted)]">
                      Próximo retorno
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--ink-soft)]">
                      {selectedPatient.agendamentos?.proximo
                        ? toExtensiveDate(selectedPatient.agendamentos.proximo.data)
                        : 'Não agendado'}
                    </div>
                  </div>
                </div>
              </div>
              <div className="col-span-2 space-y-2 rounded-xl border border-[var(--line)] p-3">
                <div className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)]">
                  <Mail size={13} className="text-[var(--muted)]" />
                  {selectedEmail ?? 'E-mail não informado'}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)]">
                  <Phone size={13} className="text-[var(--muted)]" />
                  {selectedPhone ?? 'Telefone não informado'}
                </div>
              </div>
            </div>
            <div className="mt-5 rounded-xl border border-[var(--line)] p-3">
              <BotaoAcessoAplicativoPaciente
                mostrarEstado
                pacienteArquivado={selectedPatient.arquivadoEm !== null}
                pacienteId={selectedPatient.id}
                pacienteNome={selectedPatient.nome}
              />
            </div>
            <ResumoAppPacienteModal
              pacienteId={selectedPatient.id}
              onAbrirAba={(aba) =>
                router.push(
                  `/app/paciente?id=${selectedPatient.id}&aba=${encodeURIComponent(aba)}`,
                )
              }
            />
            <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[var(--line)] pt-4">

              <Button
                variant="secondary"
                onClick={() => openEditPatient(selectedPatient)}
              >
                <Pencil size={14} />
                Editar dados
              </Button>

              {selectedPatient.arquivadoEm !== null ? (
                <Button
                  variant="primary"
                  onClick={() => void restoreArchived(selectedPatient)}
                >
                  <ArchiveRestore size={14} />
                  Restaurar
                </Button>
              ) : (
                <Button
                  variant="primary"
                  onClick={() => {
                    setAppointmentPatient(selectedPatient);
                    openModal(
                      <FormsNewAppointment
                        onClose={() => {
                          closeModal();
                          setAppointmentPatient(null);
                        }} />
                      )
                  }}
                >
                  <CalendarDays size={14} />
                  Agendar
                </Button>
              )}
              <Button
                variant="primary"
                onClick={() => {
                  router.push(`/app/paciente?id=${selectedPatient.id}`)
                }}
              >
                <FileText size={14} />
                Abrir Ficha
              </Button>
            </div>
          </div>
        </div>
      )}
      {archiveTarget && (
        <ArchivePatientDialog
          patientNome={archiveTarget.nome}
          appointments={archiveAppointments}
          confirming={archiving}
          onClose={() => {
            if (!archiving) setArchiveTarget(null);
          }}
          onConfirm={() => void confirmArchive()}
        />
      )}
    </div>
  );
}
