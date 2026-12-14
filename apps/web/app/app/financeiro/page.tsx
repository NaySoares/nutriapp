'use client';

import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Clock3,
  Download,
  FileText,
  Filter,
  Pause,
  Pencil,
  Play,
  Plus,
  Receipt,
  Repeat,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useHeaderStore } from '../../../stores/header-store';
import { apiRequest } from '../../../lib/api';
import { usePersonaStore } from '../../../stores/persona-store';
import { confirmarAcaoEmPersona } from '../../../lib/persona';
import { toast } from 'sonner';
import type {
  DespesaRecorrenteRecord,
  EvolucaoMes,
  FormaPagamento,
  LancamentoFinanceiroRecord,
  PatientListRecord,
  ResumoFinanceiro,
  StatusLancamento,
  TipoLancamento,
} from '@salgaapp/shared';
import {
  CATEGORIAS_LANCAMENTO_SUGERIDAS,
  FORMAS_PAGAMENTO_LABELS,
  STATUS_LANCAMENTO_LABELS,
} from '@salgaapp/shared';
import {
  agruparReceitasPorSemana,
  baixarArquivo,
  baixarBlob,
  formatarData,
  gerarCsvLancamentos,
  hojeLocal,
  iniciaisDoNome,
  mesAtualLocal,
  rotuloMes,
  rotuloMesCurto,
  ultimosMeses,
} from './financeiro-utils';
import {
  gerarExtratoPdf,
  gerarReciboPdf,
  type PerfilConsultorio,
} from './recibo-pdf';
import { carregarLogoConsultorio } from '../../../lib/pdf-cabecalho';
import { montarVerificacaoRecibo } from '../../../lib/recibo-verificavel';
import { ShortcutLabel } from '../../../components/ui/label/shortcut-label';
import { Tooltip } from '../../../components/ui/tooltip';

const money = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const statusPill: Record<StatusLancamento, string> = {
  pago: 'bg-[var(--green-soft)] text-[var(--green-text)]',
  pendente: 'bg-[var(--amber-soft)] text-[var(--amber-text)]',
  vencido: 'bg-[var(--red-soft)] text-[var(--red-text)]',
};

type EntryForm = {
  tipo: TipoLancamento;
  descricao: string;
  pacienteId: string;
  valor: string;
  data: string;
  dataVencimento: string;
  categoria: string;
  formaPagamento: FormaPagamento | '';
  status: 'pago' | 'pendente';
  nfseNumero: string;
  nfseUrl: string;
};

const novoFormulario = (): EntryForm => ({
  tipo: 'receita',
  descricao: '',
  pacienteId: '',
  valor: '',
  data: hojeLocal(),
  dataVencimento: '',
  categoria: 'Consulta',
  formaPagamento: 'pix',
  status: 'pendente',
  nfseNumero: '',
  nfseUrl: '',
});

type RecurringForm = {
  descricao: string;
  valor: string;
  categoria: string;
  formaPagamento: FormaPagamento | '';
  diaVencimento: string;
};

const novoFormularioRecorrencia = (): RecurringForm => ({
  descricao: '',
  valor: '',
  categoria: 'Aluguel',
  formaPagamento: '',
  diaVencimento: '10',
});

export default function FinancePage() {
  const [month, setMonth] = useState('');
  const [monthOptions, setMonthOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [entries, setEntries] = useState<LancamentoFinanceiroRecord[]>([]);
  const [summary, setSummary] = useState<ResumoFinanceiro | null>(null);
  const [evolution, setEvolution] = useState<EvolucaoMes[]>([]);
  const [recurring, setRecurring] = useState<DespesaRecorrenteRecord[]>([]);
  const [recurringRefreshKey, setRecurringRefreshKey] = useState(0);
  const [patients, setPatients] = useState<{ id: string; nome: string }[]>(
    [],
  );
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | StatusLancamento>(
    'todos',
  );
  const [typeFilter, setTypeFilter] = useState<'todos' | TipoLancamento>(
    'todos',
  );
  const [paymentFilter, setPaymentFilter] = useState<'todos' | FormaPagamento>(
    'todos',
  );
  const [sortByAmount, setSortByAmount] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [editing, setEditing] = useState<LancamentoFinanceiroRecord | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] =
    useState<LancamentoFinanceiroRecord | null>(null);
  const [form, setForm] = useState<EntryForm>(novoFormulario);
  const [saving, setSaving] = useState(false);

  const [showRecurringModal, setShowRecurringModal] = useState(false);
  const [editingRecurring, setEditingRecurring] =
    useState<DespesaRecorrenteRecord | null>(null);
  const [deleteRecurringTarget, setDeleteRecurringTarget] =
    useState<DespesaRecorrenteRecord | null>(null);
  const [recurringForm, setRecurringForm] = useState<RecurringForm>(
    novoFormularioRecorrencia,
  );
  const [savingRecurring, setSavingRecurring] = useState(false);

  // Perfil do consultório (nome e CRN) para o cabeçalho dos PDFs: buscado
  // sob demanda, uma vez, e reutilizado nos recibos e no extrato.
  const profileRef = useRef<PerfilConsultorio | null>(null);

  async function loadProfile(): Promise<PerfilConsultorio> {
    if (profileRef.current) return profileRef.current;
    const response = await apiRequest<{
      nutricionista: {
        nome: string;
        prefixoNome?: 'dr' | 'dra' | null;
        crn: string | null;
      };
    }>('/me');
    // Best-effort: sem logo, o perfil segue só com nome e CRN e o
    // cabeçalho do PDF não muda.
    const logo = await carregarLogoConsultorio();
    profileRef.current = {
      nome: response.nutricionista.nome,
      prefixoNome: response.nutricionista.prefixoNome ?? null,
      crn: response.nutricionista.crn,
      ...(logo ? { logo } : {}),
    };
    return profileRef.current;
  }

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);

  // Modo persona: os lançamentos são os do nutricionista-alvo (a API
  // resolve o dono pelos dados do header de persona).
  const persona = usePersonaStore((state) => state.persona);

  // Mês corrente e opções só no cliente (a página é exportada estática:
  // avaliar `new Date()` no render gravaria o mês do build).
  useEffect(() => {
    setMonth(mesAtualLocal());
    setMonthOptions(ultimosMeses(12));
  }, []);

  useEffect(() => {
    apiRequest<{ pacientes: PatientListRecord[] }>('/patients?pageSize=100')
      .then((response) =>
        setPatients(
          response.pacientes.map((patient) => ({
            id: patient.id,
            nome: patient.nome,
          })),
        ),
      )
      .catch(() => undefined);
  }, [persona?.nutricionistaId]);

  useEffect(() => {
    setConfig({
      title: 'Financeiro',
      subtitle: 'Acompanhe os lançamentos e pagamentos do consultório',
      actions: (
        <button
          className="btn-primary"
          onClick={() => {
            setEditing(null);
            setForm(novoFormulario());
            setShowAddModal(true);
          }}
        >
          <Plus size={15} />
          Novo lançamento
          <ShortcutLabel label="Ctrl N" />
        </button>
      ),
    });

    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

  useEffect(() => {
    if (!month) return;
    setLoading(true);
    Promise.all([
      apiRequest<{ lancamentos: LancamentoFinanceiroRecord[] }>(
        `/finance/entries?mes=${month}`,
      ),
      apiRequest<{ resumo: ResumoFinanceiro }>(
        `/finance/summary?mes=${month}`,
      ),
      apiRequest<{ evolucao: EvolucaoMes[] }>('/finance/evolution?meses=12'),
    ])
      .then(([entriesResponse, summaryResponse, evolutionResponse]) => {
        setEntries(entriesResponse.lancamentos);
        setSummary(summaryResponse.resumo);
        setEvolution(evolutionResponse.evolucao);
      })
      .catch((reason) => {
        toast.error(
          reason instanceof Error
            ? reason.message
            : 'Não foi possível carregar o financeiro.',
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, [month, refreshKey, persona?.nutricionistaId]);

  useEffect(() => {
    apiRequest<{ recorrencias: DespesaRecorrenteRecord[] }>(
      '/finance/recurring',
    )
      .then((response) => setRecurring(response.recorrencias))
      .catch(() => undefined);
  }, [recurringRefreshKey, persona?.nutricionistaId]);

  const filteredEntries = useMemo(
    () =>
      entries
        .filter(
          (entry) =>
            !query.trim() ||
            entry.descricao
              .toLocaleLowerCase('pt-BR')
              .includes(query.trim().toLocaleLowerCase('pt-BR')) ||
            (entry.pacienteNome ?? '')
              .toLocaleLowerCase('pt-BR')
              .includes(query.trim().toLocaleLowerCase('pt-BR')),
        )
        .filter(
          (entry) => statusFilter === 'todos' || entry.status === statusFilter,
        )
        .filter(
          (entry) => typeFilter === 'todos' || entry.tipo === typeFilter,
        )
        .filter(
          (entry) =>
            paymentFilter === 'todos' ||
            entry.formaPagamento === paymentFilter,
        )
        .sort((a, b) =>
          sortByAmount ? b.valor - a.valor : b.data.localeCompare(a.data),
        ),
    [entries, query, statusFilter, typeFilter, paymentFilter, sortByAmount],
  );

  const semanas = useMemo(
    () => (month ? agruparReceitasPorSemana(entries, month) : []),
    [entries, month],
  );
  const maxSemana = Math.max(0, ...semanas.map((faixa) => faixa.valor));
  const maxEvolucao = Math.max(
    0,
    ...evolution.flatMap((item) => [item.receitas, item.despesas]),
  );

  const receitas = summary?.receitas ?? 0;
  const despesas = summary?.despesas ?? 0;
  const saldo = summary?.saldo ?? 0;
  const aReceber = summary?.aReceber ?? 0;
  const aReceberQuantidade = summary?.aReceberQuantidade ?? 0;
  const vencido = summary?.vencido ?? 0;
  const vencidoQuantidade = summary?.vencidoQuantidade ?? 0;
  const pendente = Math.max(0, aReceber - vencido);
  const totalRecebimentos = receitas + aReceber;
  const hasFilters =
    query.trim() !== '' ||
    statusFilter !== 'todos' ||
    typeFilter !== 'todos' ||
    paymentFilter !== 'todos';

  function clearFilters() {
    setQuery('');
    setStatusFilter('todos');
    setTypeFilter('todos');
    setPaymentFilter('todos');
  }

  function openEdit(entry: LancamentoFinanceiroRecord) {
    setEditing(entry);
    setForm({
      tipo: entry.tipo,
      descricao: entry.descricao,
      pacienteId: entry.pacienteId ?? '',
      valor: String(entry.valor),
      data: entry.data,
      dataVencimento: entry.dataVencimento,
      categoria: entry.categoria,
      formaPagamento: entry.formaPagamento ?? '',
      status: entry.status === 'pago' ? 'pago' : 'pendente',
      nfseNumero: entry.nfseNumero ?? '',
      nfseUrl: entry.nfseUrl ?? '',
    });
    setShowAddModal(true);
  }

  async function saveEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const valorNumerico = Number(form.valor);
    if (!form.descricao.trim() || Number.isNaN(valorNumerico) || valorNumerico <= 0) {
      toast.error('Informe a descrição e um valor maior que zero.');
      return;
    }
    const payload = {
      tipo: form.tipo,
      descricao: form.descricao.trim(),
      valor: valorNumerico,
      data: form.data,
      ...(form.dataVencimento
        ? { dataVencimento: form.dataVencimento }
        : {}),
      categoria: form.categoria.trim() || 'Outros',
      formaPagamento: form.formaPagamento === '' ? null : form.formaPagamento,
      status: form.status,
      pacienteId: form.pacienteId === '' ? null : form.pacienteId,
      // NFS-e emitida por fora (opcional, só faz sentido em receita):
      // vazio limpa a referência; o SalgaApp não emite NFS-e.
      nfseNumero:
        form.tipo === 'receita' && form.nfseNumero.trim()
          ? form.nfseNumero.trim()
          : null,
      nfseUrl:
        form.tipo === 'receita' && form.nfseUrl.trim()
          ? form.nfseUrl.trim()
          : null,
    };
    setSaving(true);
    try {
      if (
        !(await confirmarAcaoEmPersona(
          "Este lançamento altera os dados desse nutricionista",
        ))
      ) {
        return;
      }
      if (editing) {
        await apiRequest(`/finance/entries/${editing.id}`, {
          method: 'PATCH',
          data: payload,
        });
        toast.success('Lançamento atualizado.');
      } else {
        await apiRequest('/finance/entries', {
          method: 'POST',
          data: payload,
        });
        toast.success('Lançamento criado.');
      }
      setShowAddModal(false);
      setEditing(null);
      setRefreshKey((current) => current + 1);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível salvar o lançamento.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function markPaid(entry: LancamentoFinanceiroRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta baixa altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      await apiRequest(`/finance/entries/${entry.id}`, {
        method: 'PATCH',
        data: { status: 'pago' },
      });
      toast.success(`${entry.descricao}: lançamento marcado como pago.`);
      setRefreshKey((current) => current + 1);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível dar baixa no lançamento.',
      );
    }
  }

  async function deleteEntry(entry: LancamentoFinanceiroRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta exclusão altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      await apiRequest(`/finance/entries/${entry.id}`, {
        method: 'DELETE',
      });
      toast.success('Lançamento excluído.');
      setDeleteTarget(null);
      setRefreshKey((current) => current + 1);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível excluir o lançamento.',
      );
    }
  }

  async function downloadReceipt(entry: LancamentoFinanceiroRecord) {
    try {
      // Emissão do recibo verificável: a API garante o código
      // persistido (idempotente — regerar devolve o mesmo código;
      // lançamento antigo ganha o código agora) e devolve o
      // lançamento atualizado, com NFS-e registrada.
      const { lancamento } = await apiRequest<{
        lancamento: LancamentoFinanceiroRecord;
      }>(`/finance/entries/${entry.id}/recibo`, { method: 'POST' });
      const perfil = await loadProfile();
      const verificacao = lancamento.codigoVerificadorRecibo
        ? await montarVerificacaoRecibo(lancamento.codigoVerificadorRecibo)
        : undefined;
      const blob = await gerarReciboPdf(lancamento, perfil, verificacao);
      baixarBlob(blob, `recibo-${lancamento.id.slice(0, 8)}.pdf`);
      setEntries((current) =>
        current.map((item) => (item.id === lancamento.id ? lancamento : item)),
      );
    } catch {
      toast.error('Não foi possível gerar o recibo.');
    }
  }

  function exportCsv() {
    if (filteredEntries.length === 0) {
      toast.info('Nenhum lançamento para exportar neste filtro.');
      return;
    }
    baixarArquivo(
      `financeiro-${month}.csv`,
      gerarCsvLancamentos(filteredEntries),
      'text/csv',
    );
    setShowExportMenu(false);
  }

  async function exportPdf() {
    if (!summary || filteredEntries.length === 0) {
      toast.info('Nenhum lançamento para exportar neste filtro.');
      return;
    }
    try {
      const perfil = await loadProfile();
      const blob = await gerarExtratoPdf(month, summary, filteredEntries, perfil);
      baixarBlob(blob, `extrato-financeiro-${month}.pdf`);
      setShowExportMenu(false);
    } catch {
      toast.error('Não foi possível gerar o PDF.');
    }
  }

  function openRecurringEdit(recorrencia: DespesaRecorrenteRecord) {
    setEditingRecurring(recorrencia);
    setRecurringForm({
      descricao: recorrencia.descricao,
      valor: String(recorrencia.valor),
      categoria: recorrencia.categoria,
      formaPagamento: recorrencia.formaPagamento ?? '',
      diaVencimento: String(recorrencia.diaVencimento),
    });
    setShowRecurringModal(true);
  }

  async function saveRecurring(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const valorNumerico = Number(recurringForm.valor);
    const diaNumerico = Number(recurringForm.diaVencimento);
    if (
      !recurringForm.descricao.trim() ||
      Number.isNaN(valorNumerico) ||
      valorNumerico <= 0 ||
      !Number.isInteger(diaNumerico) ||
      diaNumerico < 1 ||
      diaNumerico > 31
    ) {
      toast.error('Informe a descrição, um valor maior que zero e um dia de 1 a 31.');
      return;
    }
    const payload = {
      descricao: recurringForm.descricao.trim(),
      valor: valorNumerico,
      categoria: recurringForm.categoria.trim() || 'Outros',
      formaPagamento:
        recurringForm.formaPagamento === ''
          ? null
          : recurringForm.formaPagamento,
      diaVencimento: diaNumerico,
    };
    setSavingRecurring(true);
    try {
      if (
        !(await confirmarAcaoEmPersona(
          "Esta despesa recorrente altera os dados desse nutricionista",
        ))
      ) {
        return;
      }
      if (editingRecurring) {
        await apiRequest(`/finance/recurring/${editingRecurring.id}`, {
          method: 'PATCH',
          data: payload,
        });
        toast.success('Despesa recorrente atualizada.');
      } else {
        await apiRequest('/finance/recurring', {
          method: 'POST',
          data: payload,
        });
        toast.success('Despesa recorrente criada.');
      }
      setShowRecurringModal(false);
      setEditingRecurring(null);
      setRecurringRefreshKey((current) => current + 1);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível salvar a despesa recorrente.',
      );
    } finally {
      setSavingRecurring(false);
    }
  }

  async function toggleRecurring(recorrencia: DespesaRecorrenteRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta alteração muda os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      await apiRequest(`/finance/recurring/${recorrencia.id}`, {
        method: 'PATCH',
        data: { ativa: !recorrencia.ativa },
      });
      toast.success(
        recorrencia.ativa
          ? 'Despesa recorrente pausada: os próximos meses não geram mais o lançamento.'
          : 'Despesa recorrente retomada.',
      );
      setRecurringRefreshKey((current) => current + 1);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível atualizar a despesa recorrente.',
      );
    }
  }

  async function deleteRecurring(recorrencia: DespesaRecorrenteRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta exclusão altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      await apiRequest(`/finance/recurring/${recorrencia.id}`, {
        method: 'DELETE',
      });
      toast.success(
        'Despesa recorrente excluída. Os lançamentos já gerados foram mantidos.',
      );
      setDeleteRecurringTarget(null);
      setRecurringRefreshKey((current) => current + 1);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível excluir a despesa recorrente.',
      );
    }
  }

  return (
    <div className="min-h-screen bg-[var(--panel-soft)] text-[var(--ink-soft)] main">
      <div className="content">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
              SAÚDE FINANCEIRA DO CONSULTÓRIO
            </div>
            <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
              Seu financeiro, em perspectiva
            </h1>
            <p className="mt-1 max-w-[620px] text-[12px] leading-5 text-[var(--muted)]">
              Veja o que já entrou, o que está previsto e quais pagamentos
              precisam de atenção.
            </p>
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--muted)]">
            <CalendarDays size={14} />
            <select
              aria-label="Selecionar mês"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="bg-transparent outline-none"
            >
              {monthOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown size={13} />
          </label>
        </div>

        <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="panel p-4">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-medium text-[var(--muted)]">
                Receitas no mês
              </div>
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green-text)]">
                <Wallet size={16} />
              </div>
            </div>
            <div
              data-testid="kpi-receitas"
              className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]"
            >
              {money(receitas)}
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[var(--green-text)]">
              <ArrowUpRight size={13} />
              Valores recebidos no mês
            </div>
          </div>
          <div className="panel p-4">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-medium text-[var(--muted)]">
                Despesas no mês
              </div>
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--red-soft)] text-[var(--red-text)]">
                <TrendingUp size={16} />
              </div>
            </div>
            <div
              data-testid="kpi-despesas"
              className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]"
            >
              {money(despesas)}
            </div>
            <div className="mt-2 text-[10px] text-[var(--muted)]">
              Valores pagos no mês
            </div>
          </div>
          <div className="panel p-4">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-medium text-[var(--muted)]">
                Saldo do mês
              </div>
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--blue-soft)] text-[var(--blue-text)]">
                <Wallet size={16} />
              </div>
            </div>
            <div
              data-testid="kpi-saldo"
              className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]"
            >
              {money(saldo)}
            </div>
            <div className="mt-2 text-[10px] text-[var(--muted)]">
              Receitas menos despesas pagas
            </div>
          </div>
          <div className="panel p-4">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-medium text-[var(--muted)]">
                A receber
              </div>
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--amber-soft)] text-[var(--amber-text)]">
                <Clock3 size={16} />
              </div>
            </div>
            <div
              data-testid="kpi-a-receber"
              className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]"
            >
              {money(aReceber)}
            </div>
            <div className="mt-2 text-[10px] text-[var(--muted)]">
              {aReceberQuantidade}{' '}
              {aReceberQuantidade === 1
                ? 'lançamento pendente'
                : 'lançamentos pendentes'}
              {vencidoQuantidade > 0 && (
                <span className="text-[var(--red-text)]">
                  {' '}
                  · {money(vencido)} vencido
                  {vencidoQuantidade === 1 ? '' : 's'}
                </span>
              )}
            </div>
          </div>
        </section>

        <section className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-[1.45fr_1fr]">
          <div className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="section-title">Entradas do mês</h2>
                <p className="section-subtitle">
                  Valores recebidos por semana do mês
                </p>
              </div>
              <span className="rounded-lg bg-[var(--panel-soft)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--muted)]">
                {month ? rotuloMes(month) : '—'}
              </span>
            </div>
            <div className="mt-5 flex items-end justify-between gap-4">
              <div>
                <div className="text-[25px] font-bold tracking-[-1px]">
                  {money(receitas)}
                </div>
                <div className="mt-1 text-[10px] text-[var(--muted)]">
                  Total recebido no período
                </div>
              </div>
              <div className="flex items-center gap-1 text-[10px] font-semibold text-[var(--green-text)]">
                <ArrowUpRight size={13} />
                Entradas registradas
              </div>
            </div>
            <div className="mt-5 grid h-[105px] grid-cols-4 items-end gap-2 sm:gap-4">
              {semanas.map((faixa) => (
                <div
                  key={faixa.rotulo}
                  className="flex h-full flex-col items-center justify-end gap-2"
                >
                  <div className="flex h-[82px] w-full items-end overflow-hidden rounded-t-md bg-[var(--panel-soft)]">
                    <div
                      title={`${faixa.rotulo}: ${money(faixa.valor)}`}
                      className="w-full rounded-t-md bg-[#76aa88] transition-all"
                      style={{
                        height: `${maxSemana ? (faixa.valor / maxSemana) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <span className="text-[9px] text-[var(--muted)]">
                    {faixa.rotulo}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="panel p-5">
            <div>
              <h2 className="section-title">Resumo de recebimentos</h2>
              <p className="section-subtitle">
                Situação das receitas do mês
              </p>
            </div>
            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-2 text-[var(--ink-soft)]">
                    <span className="h-2 w-2 rounded-full bg-[#5c9c73]" />
                    Recebido
                  </span>
                  <span className="font-semibold text-[var(--ink)]">
                    {money(receitas)}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--green-soft)]">
                  <div
                    className="h-full rounded-full bg-[#5c9c73]"
                    style={{
                      width: `${totalRecebimentos ? (receitas / totalRecebimentos) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-2 text-[var(--ink-soft)]">
                    <span className="h-2 w-2 rounded-full bg-[#d6a452]" />
                    Pendente
                  </span>
                  <span className="font-semibold text-[var(--ink)]">
                    {money(pendente)}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--green-soft)]">
                  <div
                    className="h-full rounded-full bg-[#d6a452]"
                    style={{
                      width: `${totalRecebimentos ? (pendente / totalRecebimentos) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-2 text-[var(--ink-soft)]">
                    <span className="h-2 w-2 rounded-full bg-[#c86f64]" />
                    Vencido
                  </span>
                  <span className="font-semibold text-[var(--ink)]">
                    {money(vencido)}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--green-soft)]">
                  <div
                    className="h-full rounded-full bg-[#c86f64]"
                    style={{
                      width: `${totalRecebimentos ? (vencido / totalRecebimentos) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>
            <div className="mt-5 rounded-xl bg-[var(--panel-soft)] p-3">
              <div className="flex items-start gap-2">
                <CircleAlert
                  size={15}
                  className="mt-0.5 shrink-0 text-[var(--amber-text)]"
                />
                <div>
                  <div className="text-[11px] font-semibold text-[var(--ink-soft)]">
                    Próxima ação recomendada
                  </div>
                  <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">
                    Revise os pagamentos vencidos e confirme o contexto antes
                    de enviar lembretes.
                  </p>
                  <button
                    onClick={() => {
                      setStatusFilter('vencido');
                      setShowFilters(true);
                    }}
                    className="mt-2 text-[10px] font-bold text-[var(--green-text)]"
                  >
                    Revisar vencidos →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="panel mb-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="section-title">Evolução da receita</h2>
              <p className="section-subtitle">
                Receitas e despesas pagas nos últimos 12 meses
              </p>
            </div>
            <div className="flex items-center gap-4 text-[10px] font-semibold text-[var(--muted)]">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#5c9c73]" />
                Receitas
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#c86f64]" />
                Despesas
              </span>
            </div>
          </div>
          {evolution.length === 0 ? (
            <p className="mt-5 text-[11px] text-[var(--muted)]">
              {loading
                ? 'Carregando evolução...'
                : 'Sem dados de evolução para o período.'}
            </p>
          ) : (
            <div className="mt-5 grid grid-cols-12 items-end gap-1.5 sm:gap-3">
              {evolution.map((item) => (
                <div
                  key={item.mes}
                  className="flex h-[130px] flex-col items-center justify-end gap-1.5"
                >
                  <div className="flex h-[105px] w-full items-end justify-center gap-1">
                    <div
                      title={`${rotuloMes(item.mes)} — Receitas: ${money(item.receitas)}`}
                      className="w-full max-w-[14px] rounded-t-md bg-[#5c9c73]"
                      style={{
                        height: `${maxEvolucao ? (item.receitas / maxEvolucao) * 100 : 0}%`,
                      }}
                    />
                    <div
                      title={`${rotuloMes(item.mes)} — Despesas: ${money(item.despesas)}`}
                      className="w-full max-w-[14px] rounded-t-md bg-[#c86f64]"
                      style={{
                        height: `${maxEvolucao ? (item.despesas / maxEvolucao) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <span className="text-[9px] text-[var(--muted)]">
                    {rotuloMesCurto(item.mes)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel overflow-hidden">
          <div className="border-b border-[var(--line)] p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="section-title">Lançamentos financeiros</h2>
                <p className="section-subtitle">
                  Acompanhe os pagamentos e atualize o status de cada
                  lançamento
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="flex min-w-0 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[var(--muted)] sm:w-[240px]">
                  <Search size={15} />
                  <input
                    aria-label="Buscar por paciente ou descrição"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Buscar paciente ou descrição..."
                    className="w-full bg-transparent text-[12px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                  />
                </label>
                <button
                  className="btn-secondary"
                  onClick={() => setShowFilters((current) => !current)}
                >
                  <SlidersHorizontal size={14} />
                  Filtros
                  <ChevronDown
                    size={13}
                    className={showFilters ? 'rotate-180' : ''}
                  />
                </button>
                <div className="relative">
                  <button
                    className="btn-secondary"
                    aria-haspopup="true"
                    aria-expanded={showExportMenu}
                    onClick={() => setShowExportMenu((current) => !current)}
                  >
                    <Download size={14} />
                    Exportar
                    <ChevronDown
                      size={13}
                      className={showExportMenu ? 'rotate-180' : ''}
                    />
                  </button>
                  {showExportMenu && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowExportMenu(false)}
                      />
                      <div className="absolute right-0 z-30 mt-2 w-[230px] rounded-xl border border-[var(--line)] bg-[var(--panel)] p-1.5 shadow-xl">
                        <button
                          onClick={exportCsv}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[11px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]"
                        >
                          <Download size={13} />
                          Exportar CSV do mês
                        </button>
                        <button
                          onClick={() => void exportPdf()}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[11px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]"
                        >
                          <FileText size={13} />
                          Exportar PDF do mês
                        </button>
                        <p className="px-3 pb-1.5 pt-1 text-[9px] leading-4 text-[var(--muted)]">
                          Exporta os lançamentos do mês com os filtros
                          aplicados acima.
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                <Filter size={13} />
                Status:
              </span>
              {(['todos', 'pago', 'pendente', 'vencido'] as const).map(
                (status) => (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-lg px-3 py-2 text-[10px] font-semibold transition-colors ${statusFilter === status ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : 'border border-[var(--line)] bg-[var(--panel)] text-[var(--muted)] hover:bg-[var(--panel-soft)]'}`}
                  >
                    {status === 'todos'
                      ? 'Todos os status'
                      : STATUS_LANCAMENTO_LABELS[status]}
                  </button>
                ),
              )}
              {hasFilters && (
                <button
                  onClick={clearFilters}
                  className="ml-auto flex items-center gap-1 px-2 py-2 text-[10px] font-semibold text-[var(--green-text)]"
                >
                  <RotateCcw size={12} />
                  Limpar filtros
                </button>
              )}
            </div>
            {showFilters && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-[var(--panel-soft)] p-3">
                <label className="text-[10px] text-[var(--muted)]">
                  Tipo{' '}
                  <select
                    value={typeFilter}
                    onChange={(event) =>
                      setTypeFilter(
                        event.target.value as 'todos' | TipoLancamento,
                      )
                    }
                    className="ml-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-2 text-[11px] text-[var(--ink-soft)] outline-none"
                  >
                    <option value="todos">Receitas e despesas</option>
                    <option value="receita">Receitas</option>
                    <option value="despesa">Despesas</option>
                  </select>
                </label>
                <label className="text-[10px] text-[var(--muted)]">
                  Pagamento{' '}
                  <select
                    value={paymentFilter}
                    onChange={(event) =>
                      setPaymentFilter(
                        event.target.value as 'todos' | FormaPagamento,
                      )
                    }
                    className="ml-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-2 text-[11px] text-[var(--ink-soft)] outline-none"
                  >
                    <option value="todos">Todas as formas</option>
                    {Object.entries(FORMAS_PAGAMENTO_LABELS).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <button
                  onClick={() => setSortByAmount((current) => !current)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[10px] font-semibold text-[var(--ink-soft)]"
                >
                  Ordenar por valor {sortByAmount ? '↓' : '↕'}
                </button>
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[830px] border-collapse text-left">
              <thead>
                <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
                  <th className="px-5 py-3">Paciente / descrição</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Vencimento</th>
                  <th className="px-4 py-3">Valor</th>
                  <th className="px-4 py-3">Pagamento</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filteredEntries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="group transition-colors hover:bg-[var(--panel-soft)]"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--panel-soft)] text-[10px] font-bold text-[var(--green-text)]">
                          {iniciaisDoNome(entry.pacienteNome)}
                        </span>
                        <span>
                          <span className="block whitespace-nowrap text-[11px] font-semibold text-[var(--ink)]">
                            {entry.pacienteNome ?? entry.descricao}
                          </span>
                          <span className="mt-1 block text-[10px] text-[var(--muted)]">
                            {entry.descricao}
                            <span className="mx-1.5 text-[var(--muted)]">·</span>
                            {entry.categoria}
                            <span className="mx-1.5 text-[var(--muted)]">·</span>
                            {entry.tipo === 'receita' ? 'Receita' : 'Despesa'}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[var(--muted)]">
                      {formatarData(entry.data)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[var(--muted)]">
                      {formatarData(entry.dataVencimento)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[11px] font-semibold text-[var(--ink)]">
                      {entry.tipo === 'despesa' ? '− ' : ''}
                      {money(entry.valor)}
                    </td>
                    <td className="px-4 py-3.5 text-[11px] text-[var(--muted)]">
                      {entry.formaPagamento
                        ? FORMAS_PAGAMENTO_LABELS[entry.formaPagamento]
                        : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`pill ${statusPill[entry.status]}`}>
                        {entry.status === 'pago' ? (
                          <CheckCircle2 size={11} />
                        ) : entry.status === 'pendente' ? (
                          <Clock3 size={11} />
                        ) : (
                          <CircleAlert size={11} />
                        )}
                        {STATUS_LANCAMENTO_LABELS[entry.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5">
                        {entry.status !== 'pago' && (
                          <button
                            onClick={() => void markPaid(entry)}
                            className="whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--green-text)] hover:bg-[var(--green-soft)]"
                          >
                            Marcar pago
                          </button>
                        )}
                        {entry.tipo === 'receita' && entry.status === 'pago' && (
                          <Tooltip content="Baixar recibo em PDF">
                            <button
                              aria-label={`Recibo de ${entry.pacienteNome ?? entry.descricao}`}
                              onClick={() => void downloadReceipt(entry)}
                              className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
                            >
                              <Receipt size={13} />
                            </button>
                          </Tooltip>
                        )}
                        <button
                          aria-label={`Editar lançamento de ${entry.pacienteNome ?? entry.descricao}`}
                          onClick={() => openEdit(entry)}
                          className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          aria-label={`Excluir lançamento de ${entry.pacienteNome ?? entry.descricao}`}
                          onClick={() => setDeleteTarget(entry)}
                          className="rounded-lg p-1.5 text-[var(--red-text)] hover:bg-[var(--red-soft)]"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredEntries.length === 0 && (
              <div className="flex flex-col items-center px-6 py-12 text-center">
                <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--green-soft)] text-[var(--green-text)]">
                  <Search size={20} />
                </div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                  Nenhum lançamento encontrado
                </h3>
                <p className="mt-1 text-[12px] text-[var(--muted)]">
                  {loading
                    ? 'Carregando lançamentos...'
                    : 'Tente outro nome ou ajuste os filtros.'}
                </p>
                {!loading && (
                  <button
                    onClick={clearFilters}
                    className="mt-4 text-[12px] font-semibold text-[var(--green-text)]"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2 border-t border-[var(--line)] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[10px] text-[var(--muted)]">
              Exibindo{' '}
              <span className="font-semibold text-[var(--ink-soft)]">
                {filteredEntries.length}
              </span>{' '}
              de{' '}
              <span className="font-semibold text-[var(--ink-soft)]">
                {entries.length}
              </span>{' '}
              lançamentos
            </p>
            <p className="text-[10px] text-[var(--muted)]">
              {month ? rotuloMes(month) : '—'}
            </p>
          </div>
        </section>

        <section className="panel mb-5 mt-5 overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-[var(--line)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <h2 className="section-title">Despesas recorrentes</h2>
              <p className="section-subtitle">
                Despesas que se repetem todo mês, como o aluguel — o
                lançamento é gerado automaticamente quando o mês é consultado
              </p>
            </div>
            <button
              className="btn-secondary"
              onClick={() => {
                setEditingRecurring(null);
                setRecurringForm(novoFormularioRecorrencia());
                setShowRecurringModal(true);
              }}
            >
              <Repeat size={14} />
              Nova despesa recorrente
            </button>
          </div>
          {recurring.length === 0 ? (
            <p className="px-5 py-6 text-[11px] text-[var(--muted)]">
              Nenhuma despesa recorrente cadastrada. Ex.: aluguel, software
              ou plano de internet do consultório.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {recurring.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center gap-3 px-5 py-3.5"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--panel-soft)] text-[var(--green-text)]">
                    <Repeat size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold text-[var(--ink)]">
                      {item.descricao}
                      {!item.ativa && (
                        <span className="ml-2 rounded-full bg-[var(--panel-soft)] px-2 py-0.5 text-[9px] font-bold text-[var(--muted)]">
                          Pausada
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-[10px] text-[var(--muted)]">
                      {money(item.valor)} por mês · vence dia{' '}
                      {item.diaVencimento} · {item.categoria}
                      {item.formaPagamento
                        ? ` · ${FORMAS_PAGAMENTO_LABELS[item.formaPagamento]}`
                        : ''}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <button
                      aria-label={`${item.ativa ? 'Pausar' : 'Retomar'} ${item.descricao}`}
                      title={
                        item.ativa
                          ? 'Pausar: os próximos meses não geram mais o lançamento'
                          : 'Retomar a geração mensal'
                      }
                      onClick={() => void toggleRecurring(item)}
                      className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
                    >
                      {item.ativa ? <Pause size={13} /> : <Play size={13} />}
                    </button>
                    <button
                      aria-label={`Editar ${item.descricao}`}
                      onClick={() => openRecurringEdit(item)}
                      className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      aria-label={`Excluir ${item.descricao}`}
                      onClick={() => setDeleteRecurringTarget(item)}
                      className="rounded-lg p-1.5 text-[var(--red-text)] hover:bg-[var(--red-soft)]"
                    >
                      <Trash2 size={13} />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3.5">
          <CircleAlert size={15} className="mt-0.5 shrink-0 text-[var(--muted)]" />
          <p className="text-[10px] leading-5 text-[var(--muted)]">
            Lançamentos pendentes com vencimento passado aparecem como
            vencidos. Ao concluir uma consulta particular na agenda, o
            lançamento de receita é criado automaticamente com o valor base
            das Configurações. Receitas pagas têm recibo em PDF, e o mês pode
            ser exportado em CSV ou PDF. Uma despesa recorrente pausada ou
            excluída não apaga os lançamentos já gerados.
          </p>
        </div>
      </div>

      {showAddModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#17251d]/35 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowAddModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="entry-form-title"
            className="my-auto w-full max-w-[500px] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
          >
            <div className="mb-5 flex items-start justify-between">
              <div>
                <div className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[var(--muted)]">
                  FINANCEIRO
                </div>
                <h2
                  id="entry-form-title"
                  className="text-[20px] font-bold tracking-[-.5px] text-[var(--ink)]"
                >
                  {editing ? 'Editar lançamento' : 'Novo lançamento'}
                </h2>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  {editing
                    ? 'Atualize os dados do lançamento.'
                    : 'Registre uma receita ou despesa do consultório.'}
                </p>
              </div>
              <button
                aria-label="Fechar"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
              >
                <X size={17} />
              </button>
            </div>
            <form onSubmit={(event) => void saveEntry(event)} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Tipo
                  </span>
                  <select
                    value={form.tipo}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        tipo: event.target.value as TipoLancamento,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  >
                    <option value="receita">Receita</option>
                    <option value="despesa">Despesa</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Paciente (opcional)
                  </span>
                  <select
                    value={form.pacienteId}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        pacienteId: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  >
                    <option value="">Sem paciente</option>
                    {patients.map((patient) => (
                      <option key={patient.id} value={patient.id}>
                        {patient.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                  Descrição <span className="text-[var(--red-text)]">*</span>
                </span>
                <input
                  required
                  autoFocus
                  value={form.descricao}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      descricao: event.target.value,
                    }))
                  }
                  placeholder="Ex.: Consulta, Aluguel do consultório"
                  className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Valor (R$) <span className="text-[var(--red-text)]">*</span>
                  </span>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.valor}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        valor: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Categoria
                  </span>
                  <input
                    value={form.categoria}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        categoria: event.target.value,
                      }))
                    }
                    list="categorias-lancamento"
                    placeholder="Ex.: Consulta"
                    className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  />
                  <datalist id="categorias-lancamento">
                    {CATEGORIAS_LANCAMENTO_SUGERIDAS.map((categoria) => (
                      <option key={categoria} value={categoria} />
                    ))}
                  </datalist>
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Data do lançamento
                  </span>
                  <input
                    required
                    type="date"
                    value={form.data}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        data: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Vencimento (opcional)
                  </span>
                  <input
                    type="date"
                    value={form.dataVencimento}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        dataVencimento: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Forma de pagamento
                  </span>
                  <select
                    value={form.formaPagamento}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        formaPagamento: event.target.value as
                          | FormaPagamento
                          | '',
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  >
                    <option value="">Não informado</option>
                    {Object.entries(FORMAS_PAGAMENTO_LABELS).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Status inicial
                  </span>
                  <select
                    value={form.status}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        status: event.target.value as 'pago' | 'pendente',
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  >
                    <option value="pendente">Pendente</option>
                    <option value="pago">Pago</option>
                  </select>
                </label>
              </div>
              {form.tipo === 'receita' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                      NFS-e nº (opcional)
                    </span>
                    <input
                      value={form.nfseNumero}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          nfseNumero: event.target.value,
                        }))
                      }
                      placeholder="Emitida na prefeitura"
                      maxLength={40}
                      className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                      Link da NFS-e (opcional)
                    </span>
                    <input
                      type="url"
                      value={form.nfseUrl}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          nfseUrl: event.target.value,
                        }))
                      }
                      placeholder="https://…"
                      maxLength={500}
                      className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                    />
                  </label>
                  <p className="text-[11px] leading-5 text-[var(--muted)] sm:col-span-2">
                    Se você já emitiu a nota fiscal de serviço por fora,
                    registre aqui: o recibo cita a NFS-e e o link de
                    consulta. O SalgaApp não emite NFS-e.
                  </p>
                </div>
              )}
              <div className="flex justify-end gap-2 border-t border-[var(--line)] pt-4">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowAddModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  <Plus size={14} />
                  {editing ? 'Salvar alterações' : 'Adicionar lançamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-[420px] rounded-2xl bg-[var(--panel)] p-5 shadow-xl"
          >
            <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
              <Trash2 size={19} />
            </div>
            <h2 className="text-[16px] font-bold text-[var(--ink)]">
              Excluir lançamento?
            </h2>
            <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">
              {deleteTarget.descricao} · {money(deleteTarget.valor)} ·{' '}
              {formatarData(deleteTarget.data)}. Esta ação não pode ser
              desfeita.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                className="btn-secondary"
                onClick={() => setDeleteTarget(null)}
              >
                Cancelar
              </button>
              <button
                className="rounded-lg bg-[var(--red)] px-4 py-2 text-[12px] font-semibold text-[var(--on-red)]"
                onClick={() => void deleteEntry(deleteTarget)}
              >
                Excluir lançamento
              </button>
            </div>
          </div>
        </div>
      )}

      {showRecurringModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#17251d]/35 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget)
              setShowRecurringModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="recurring-form-title"
            className="my-auto w-full max-w-[500px] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
          >
            <div className="mb-5 flex items-start justify-between">
              <div>
                <div className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[var(--muted)]">
                  FINANCEIRO
                </div>
                <h2
                  id="recurring-form-title"
                  className="text-[20px] font-bold tracking-[-.5px] text-[var(--ink)]"
                >
                  {editingRecurring
                    ? 'Editar despesa recorrente'
                    : 'Nova despesa recorrente'}
                </h2>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Todo mês, no dia escolhido, um lançamento de despesa é
                  gerado automaticamente. Em meses mais curtos, o dia 31 vira
                  o último dia do mês.
                </p>
              </div>
              <button
                aria-label="Fechar"
                onClick={() => setShowRecurringModal(false)}
                className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
              >
                <X size={17} />
              </button>
            </div>
            <form
              onSubmit={(event) => void saveRecurring(event)}
              className="space-y-4"
            >
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                  Descrição <span className="text-[var(--red-text)]">*</span>
                </span>
                <input
                  required
                  autoFocus
                  value={recurringForm.descricao}
                  onChange={(event) =>
                    setRecurringForm((current) => ({
                      ...current,
                      descricao: event.target.value,
                    }))
                  }
                  placeholder="Ex.: Aluguel do consultório"
                  className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Valor mensal (R$) <span className="text-[var(--red-text)]">*</span>
                  </span>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={recurringForm.valor}
                    onChange={(event) =>
                      setRecurringForm((current) => ({
                        ...current,
                        valor: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Dia do vencimento <span className="text-[var(--red-text)]">*</span>
                  </span>
                  <input
                    required
                    type="number"
                    min="1"
                    max="31"
                    value={recurringForm.diaVencimento}
                    onChange={(event) =>
                      setRecurringForm((current) => ({
                        ...current,
                        diaVencimento: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Categoria
                  </span>
                  <input
                    value={recurringForm.categoria}
                    onChange={(event) =>
                      setRecurringForm((current) => ({
                        ...current,
                        categoria: event.target.value,
                      }))
                    }
                    list="categorias-recorrencia"
                    placeholder="Ex.: Aluguel"
                    className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  />
                  <datalist id="categorias-recorrencia">
                    {CATEGORIAS_LANCAMENTO_SUGERIDAS.map((categoria) => (
                      <option key={categoria} value={categoria} />
                    ))}
                  </datalist>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
                    Forma de pagamento
                  </span>
                  <select
                    value={recurringForm.formaPagamento}
                    onChange={(event) =>
                      setRecurringForm((current) => ({
                        ...current,
                        formaPagamento: event.target.value as
                          | FormaPagamento
                          | '',
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                  >
                    <option value="">Não informado</option>
                    {Object.entries(FORMAS_PAGAMENTO_LABELS).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[var(--line)] pt-4">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowRecurringModal(false)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={savingRecurring}
                >
                  <Repeat size={14} />
                  {editingRecurring ? 'Salvar alterações' : 'Criar recorrência'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteRecurringTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-[420px] rounded-2xl bg-[var(--panel)] p-5 shadow-xl"
          >
            <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
              <Trash2 size={19} />
            </div>
            <h2 className="text-[16px] font-bold text-[var(--ink)]">
              Excluir despesa recorrente?
            </h2>
            <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">
              {deleteRecurringTarget.descricao} ·{' '}
              {money(deleteRecurringTarget.valor)} por mês. Os lançamentos já
              gerados serão mantidos; só os próximos meses deixam de gerar o
              lançamento.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                className="btn-secondary"
                onClick={() => setDeleteRecurringTarget(null)}
              >
                Cancelar
              </button>
              <button
                className="rounded-lg bg-[var(--red)] px-4 py-2 text-[12px] font-semibold text-[var(--on-red)]"
                onClick={() => void deleteRecurring(deleteRecurringTarget)}
              >
                Excluir recorrência
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .sidebar {
          position: fixed;
          inset: 0 auto 0 0;
          z-index: 20;
          display: flex;
          width: 238px;
          flex-direction: column;
          border-right: 1px solid var(--line);
          background: var(--panel);
          padding: 27px 17px 18px;
        }
        .main {
          min-height: 100vh;
          margin-left: 238px;
        }
        .topbar {
          position: sticky;
          top: 0;
          z-index: 10;
          display: flex;
          min-height: 74px;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          border-bottom: 1px solid var(--line);
          background: var(--panel);
          padding: 14px 30px;
          backdrop-filter: blur(12px);
        }
        .content {
          margin: 0 auto;
          max-width: 1450px;
          padding: 28px 30px 42px;
        }
        .brand-mark {
          display: grid;
          width: 37px;
          height: 37px;
          place-items: center;
          border-radius: 12px;
          background: var(--green-soft);
          color: var(--green-text);
        }
        .nav-item {
          display: flex;
          align-items: center;
          gap: 11px;
          border-radius: 9px;
          padding: 10px 12px;
          color: var(--muted);
          font-size: 12px;
          font-weight: 500;
          transition:
            background 0.15s,
            color 0.15s;
        }
        .nav-item:hover {
          background: var(--panel-soft);
          color: var(--green-text);
        }
        .nav-item.active {
          background: var(--green-soft);
          color: var(--green-text);
          font-weight: 700;
        }
        .panel {
          border: 1px solid var(--line);
          border-radius: 14px;
          background: var(--panel);
          box-shadow: 0 1px 2px rgba(29, 56, 38, 0.015);
        }
        .section-title {
          font-size: 13px;
          font-weight: 700;
          letter-spacing: -0.2px;
          color: var(--ink);
        }
        .section-subtitle {
          margin-top: 4px;
          font-size: 10px;
          color: var(--muted);
        }
        .btn-primary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          white-space: nowrap;
          border: 1px solid var(--green);
          border-radius: 9px;
          background: var(--green);
          padding: 10px 13px;
          color: var(--on-green);
          font-size: 11px;
          font-weight: 650;
          transition: background 0.15s;
        }
        .btn-primary:hover {
          background: var(--green-dark);
        }
        .btn-secondary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          white-space: nowrap;
          border: 1px solid var(--line);
          border-radius: 9px;
          background: var(--panel);
          padding: 9px 11px;
          color: var(--ink-soft);
          font-size: 11px;
          font-weight: 600;
          transition: background 0.15s;
        }
        .btn-secondary:hover {
          background: var(--panel-soft);
        }
        .pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
          border-radius: 999px;
          padding: 5px 8px;
          font-size: 9px;
          font-weight: 650;
        }
        .mobile-menu {
          display: none;
        }
        @media (max-width: 767px) {
          .sidebar {
            transform: translateX(-100%);
            transition: transform 0.2s ease;
          }
          .sidebar.open {
            transform: translateX(0);
          }
          .main {
            margin-left: 0;
          }
          .mobile-menu {
            display: inline-flex;
          }
          .topbar {
            padding: 12px 16px;
          }
          .content {
            padding: 22px 16px 32px;
          }
        }
        @media (min-width: 768px) and (max-width: 1100px) {
          .sidebar {
            width: 210px;
            padding-left: 13px;
            padding-right: 13px;
          }
          .main {
            margin-left: 210px;
          }
          .topbar {
            padding-left: 22px;
            padding-right: 22px;
          }
          .content {
            padding-left: 22px;
            padding-right: 22px;
          }
        }
      `}</style>
    </div>
  );
}
