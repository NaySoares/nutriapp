'use client';

import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ClipboardList,
  FileSpreadsheet,
  ShieldAlert,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useHeaderStore } from '../../../../stores/header-store';
import { useAuthStore } from '../../../../stores/auth-store';
import { ApiError, apiRequest } from '../../../../lib/api';
import { toast } from 'sonner';
import {
  adminRelatorioPlataformaResponseSchema,
  type AdminRelatorioPlataformaResponse,
  type User,
} from '@salgaapp/shared';
import {
  hojeLocal,
  intervaloDoPeriodo,
  rotuloPeriodo,
  PERIODOS,
  type PeriodoPreset,
} from '../../relatorios/relatorios-utils';
import {
  construirCsvPorNutricionista,
  nomeArquivoCsvAdmin,
} from './relatorios-admin-utils';

const money = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Rótulo e cor do status de pagamento (mesmo mapa da aba Plano e do admin). */
const STATUS_PAGAMENTO_LABELS: Record<
  AdminRelatorioPlataformaResponse['relatorio']['porNutricionista'][number]['statusPagamento'],
  { label: string; className: string }
> = {
  sem_plano: { label: 'Sem plano ativo', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  ativa: { label: 'Ativa', className: 'bg-[var(--green-soft)] text-[var(--green-text)]' },
  inadimplente: { label: 'Inadimplente', className: 'bg-[var(--red-soft)] text-[var(--red-text)]' },
  cancelada: { label: 'Cancelada', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  teste: { label: 'Em teste', className: 'bg-[var(--blue-soft)] text-[var(--blue-text)]' },
  vip: { label: 'VIP', className: 'bg-[var(--purple-soft)] text-[var(--purple-text)]' },
};

function baixarArquivo(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = nome;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function AdminRelatoriosPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [preset, setPreset] = useState<PeriodoPreset>('Este mês');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [customInicio, setCustomInicio] = useState('');
  const [customFim, setCustomFim] = useState('');
  const [showPeriodMenu, setShowPeriodMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const [relatorio, setRelatorio] =
    useState<AdminRelatorioPlataformaResponse['relatorio'] | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [recarregar, setRecarregar] = useState(0);

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const storeUser = useAuthStore((state) => state.user);
  const setStoreUser = useAuthStore((state) => state.setUser);

  const isAdmin = user?.role === 'ADMINISTRADOR';
  const accessDenied = !loadingUser && (!user || !isAdmin || forbidden);

  function exportarCsv() {
    if (!relatorio) return;
    baixarArquivo(
      new Blob([construirCsvPorNutricionista(relatorio)], {
        type: 'text/csv;charset=utf-8;',
      }),
      nomeArquivoCsvAdmin(relatorio)
    );
    setNotice('Relatório CSV exportado com os dados reais do período.');
    window.setTimeout(() => setNotice(''), 4000);
  }

  useEffect(() => {
    setConfig({
      title: 'Relatórios',
      actions: (
        <button
          className="btn-secondary"
          onClick={exportarCsv}
          disabled={!relatorio || loading}
        >
          <FileSpreadsheet size={14} />
          <span className="hidden sm:inline">Exportar CSV</span>
          <span className="sm:hidden">CSV</span>
        </button>
      ),
    });

    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset, relatorio, loading]);

  // A store é alimentada pelo dashboard; quem entra direto aqui (refresh)
  // precisa do /me antes de decidir se pode ver a tela (mesmo padrão da
  // tela de Administração).
  useEffect(() => {
    if (storeUser) {
      setUser(storeUser);
      setLoadingUser(false);
      return;
    }
    let ignore = false;
    setLoadingUser(true);
    apiRequest<{ nutricionista: User }>('/me', { skipPersona: true })
      .then(({ nutricionista }) => {
        if (ignore) return;
        setStoreUser(nutricionista);
        setUser(nutricionista);
      })
      .catch((reason) => {
        if (ignore) return;
        setForbidden(true);
        toast.error(
          reason instanceof Error
            ? reason.message
            : 'Faça login para acessar a administração.'
        );
      })
      .finally(() => {
        if (!ignore) setLoadingUser(false);
      });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    if (!isAdmin || !inicio || !fim) return;
    setLoading(true);
    setErro('');
    apiRequest(`/admin/relatorios?inicio=${inicio}&fim=${fim}`, {
      schema: adminRelatorioPlataformaResponseSchema,
    })
      .then((response) => setRelatorio(response.relatorio))
      .catch((reason) => {
        if (reason instanceof ApiError && reason.status === 403) {
          setForbidden(true);
          return;
        }
        setErro('Não foi possível carregar o relatório da plataforma.');
        setRelatorio(null);
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, inicio, fim, recarregar]);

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

  const linhasVisaoGeral = useMemo(() => {
    if (!relatorio) return [];
    return [
      {
        label: 'Novos nutricionistas',
        value: String(relatorio.nutricionistas.novosNoPeriodo),
        detail: 'Cadastros no período',
      },
      {
        label: 'Novos pacientes',
        value: String(relatorio.pacientes.novosNoPeriodo),
        detail: 'Pacientes cadastrados no período',
      },
      {
        label: 'Pacientes com medição',
        value: String(relatorio.medicoes.pacientesComMedicao),
        detail: 'Pacientes com ao menos uma medição no período',
      },
      {
        label: 'Medições registradas',
        value: String(relatorio.medicoes.total),
        detail: 'Medições de todos os nutricionistas no período',
      },
      {
        label: 'Planos criados no período',
        value: String(relatorio.planos.criadosNoPeriodo),
        detail: 'Planos alimentares (modelos e de paciente)',
      },
      {
        label: 'Modelos de plano',
        value: String(relatorio.planos.modelos),
        detail: 'Planos modelo compartilhados na plataforma',
      },
      {
        label: 'Faltas',
        value: String(relatorio.atendimentos.faltas),
        detail: 'Consultas com falta no período',
      },
      {
        label: 'Cancelamentos',
        value: String(relatorio.atendimentos.cancelamentos),
        detail: 'Consultas canceladas no período',
      },
      {
        label: 'A receber de assinaturas',
        value: money(relatorio.assinaturas.aReceber),
        detail: 'Cobranças pendentes com vencimento no período',
      },
      {
        label: 'Vencido de assinaturas',
        value: money(relatorio.assinaturas.vencido),
        detail: 'Cobranças vencidas (total, de qualquer vencimento)',
      },
    ];
  }, [relatorio]);

  if (accessDenied) {
    return (
      <div className="min-h-screen">
        <main className="main">
          <div className="content">
            <div className="panel flex flex-col items-center px-6 py-14 text-center">
              <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--red-soft)] text-[var(--red-text)]">
                <ShieldAlert size={20} />
              </div>
              <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                Acesso restrito
              </h3>
              <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                Esta área é exclusiva para administradores do sistema. Se
                você deveria ter acesso, peça a um administrador para
                verificar o seu perfil.
              </p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <main className="main">
        <div className="content">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
                ADMINISTRAÇÃO · RELATÓRIOS DA PLATAFORMA
              </div>
              <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
                A plataforma em números
              </h1>
              <p className="mt-1 max-w-[620px] text-[12px] leading-5 text-[var(--muted)]">
                Cadastros, atendimentos, medições, planos e receita de
                assinaturas de todos os nutricionistas no período.
              </p>
            </div>

            <div className="relative flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-1">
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
                  <div className="absolute left-0 top-11 z-20 w-56 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-1.5 shadow-lg">
                    {PERIODOS.map((item) => (
                      <button
                        key={item}
                        onClick={() => aplicarPreset(item)}
                        className={`block w-full rounded-lg px-3 py-2.5 text-left text-[11px] ${preset === item ? 'bg-[var(--green-soft)] font-semibold text-[var(--green-text)]' : 'text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]'}`}
                      >
                        {item}
                      </button>
                    ))}
                    {preset === 'Personalizado' && (
                      <div className="mt-1 border-t border-[var(--line)] p-2">
                        <label className="mb-1 block text-[10px] font-semibold text-[var(--ink-soft)]">
                          Início
                        </label>
                        <input
                          type="date"
                          value={customInicio}
                          onChange={(event) =>
                            setCustomInicio(event.target.value)
                          }
                          className="mb-2 w-full rounded-lg border border-[var(--line)] px-2 py-1.5 text-[11px] text-[var(--ink)] outline-none"
                        />
                        <label className="mb-1 block text-[10px] font-semibold text-[var(--ink-soft)]">
                          Fim
                        </label>
                        <input
                          type="date"
                          value={customFim}
                          onChange={(event) =>
                            setCustomFim(event.target.value)
                          }
                          className="mb-2 w-full rounded-lg border border-[var(--line)] px-2 py-1.5 text-[11px] text-[var(--ink)] outline-none"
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
            </div>
          </div>

          {loading && (
            <p className="mb-4 text-[12px] text-[var(--muted)]">
              Carregando relatório...
            </p>
          )}

          {erro && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--amber-soft)] px-4 py-3">
              <div className="mt-0.5 text-[var(--red-text)]">
                <CircleAlert size={15} />
              </div>
              <div className="flex-1">
                <p className="text-[11px] leading-5 text-[var(--red-text)]">{erro}</p>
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

          {relatorio && (
            <>
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3">
                <div className="mt-0.5 text-[var(--green-text)]">
                  <CheckCircle2 size={15} />
                </div>
                <p className="text-[11px] leading-5 text-[var(--muted)]">
                  <span className="font-semibold text-[var(--ink-soft)]">
                    Leitura rápida:
                  </span>{' '}
                  no período selecionado, a receita de assinaturas é de{' '}
                  <strong>{money(relatorio.assinaturas.receitaRecebida)}</strong>{' '}
                  e foram realizadas{' '}
                  <strong>
                    {relatorio.atendimentos.concluidos} consultas
                  </strong>{' '}
                  em {relatorio.nutricionistas.ativos} nutricionistas ativos.
                </p>
              </div>

              <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="panel p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--muted)]">
                      Nutricionistas ativos
                    </span>
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green-text)]">
                      <Users size={16} />
                    </span>
                  </div>
                  <div className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]">
                    {relatorio.nutricionistas.ativos}
                  </div>
                  <div className="mt-2 text-[10px] text-[var(--muted)]">
                    De {relatorio.nutricionistas.total} cadastrados
                  </div>
                </div>
                <div className="panel p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--muted)]">
                      Pacientes ativos
                    </span>
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--purple-soft)] text-[var(--purple-text)]">
                      <Users size={16} />
                    </span>
                  </div>
                  <div className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]">
                    {relatorio.pacientes.ativos}
                  </div>
                  <div className="mt-2 text-[10px] text-[var(--muted)]">
                    De {relatorio.pacientes.total} cadastrados
                  </div>
                </div>
                <div className="panel p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--muted)]">
                      Consultas concluídas
                    </span>
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--blue-soft)] text-[var(--blue-text)]">
                      <CalendarDays size={16} />
                    </span>
                  </div>
                  <div className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]">
                    {relatorio.atendimentos.concluidos}
                  </div>
                  <div className="mt-2 text-[10px] text-[var(--muted)]">
                    {relatorio.atendimentos.faltas}{' '}
                    {relatorio.atendimentos.faltas === 1 ? 'falta' : 'faltas'} no período
                  </div>
                </div>
                <div className="panel p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--muted)]">
                      Receita de assinaturas
                    </span>
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--amber-soft)] text-[var(--amber-text)]">
                      <Wallet size={16} />
                    </span>
                  </div>
                  <div className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]">
                    {money(relatorio.assinaturas.receitaRecebida)}
                  </div>
                  <div className="mt-2 text-[10px] text-[var(--muted)]">
                    Cobranças pagas no período
                  </div>
                </div>
              </section>

              <section className="panel mb-5 overflow-hidden">
                <div className="border-b border-[var(--line)] p-4 sm:p-5">
                  <h2 className="section-title">Visão geral do período</h2>
                  <p className="section-subtitle">
                    Cadastros, medições, planos e pendências da plataforma
                  </p>
                </div>
                <div className="divide-y divide-[var(--line)]">
                  {linhasVisaoGeral.map((row) => (
                    <div
                      key={row.label}
                      className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5"
                    >
                      <div className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--panel-soft)] text-[var(--muted)]">
                        <ClipboardList size={16} />
                      </div>
                      <div className="min-w-[150px] flex-1">
                        <div className="text-[12px] font-semibold text-[var(--ink)]">
                          {row.label}
                        </div>
                        <div className="mt-1 text-[10px] text-[var(--muted)]">
                          {row.detail}
                        </div>
                      </div>
                      <div className="min-w-[48px] text-right text-[18px] font-bold text-[var(--ink)]">
                        {row.value}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="panel mb-5 overflow-hidden">
                <div className="border-b border-[var(--line)] p-4 sm:p-5">
                  <h2 className="section-title">Por nutricionista</h2>
                  <p className="section-subtitle">
                    Pacientes, consultas, planos, medições e receita de
                    assinatura de cada nutricionista no período
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left">
                    <thead>
                      <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
                        <th className="px-5 py-3">Nutricionista</th>
                        <th className="px-4 py-3">Plano</th>
                        <th className="px-4 py-3">Pacientes</th>
                        <th className="px-4 py-3">Consultas</th>
                        <th className="px-4 py-3">Faltas</th>
                        <th className="px-4 py-3">Planos</th>
                        <th className="px-4 py-3">Medições</th>
                        <th className="px-4 py-3">Receita</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {relatorio.porNutricionista.map((item) => (
                        <tr
                          key={item.id}
                          className="transition-colors hover:bg-[var(--panel-soft)]"
                        >
                          <td className="px-5 py-3.5">
                            <span className="block text-[12px] font-semibold text-[var(--ink)]">
                              {item.nome}
                            </span>
                            <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                              {item.email}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`pill ${STATUS_PAGAMENTO_LABELS[item.statusPagamento].className}`}
                            >
                              {STATUS_PAGAMENTO_LABELS[item.statusPagamento].label}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                            {item.pacientesAtivos}
                          </td>
                          <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                            {item.consultasConcluidas}
                          </td>
                          <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                            {item.faltas}
                          </td>
                          <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                            {item.planos}
                          </td>
                          <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                            {item.medicoes}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-[11px] font-semibold text-[var(--ink)]">
                            {money(item.receitaRecebida)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {relatorio.porNutricionista.length === 0 && (
                    <div className="flex flex-col items-center px-6 py-14 text-center">
                      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--panel-soft)] text-[var(--green-text)]">
                        <Users size={20} />
                      </div>
                      <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                        Nenhum nutricionista
                      </h3>
                      <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                        Quando houver nutricionistas cadastrados, os números
                        de cada um aparecem aqui.
                      </p>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between border-t border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3 sm:px-5">
                  <span className="text-[10px] text-[var(--muted)]">
                    Dados reais da plataforma no período selecionado
                    {inicio && fim ? ` (${rotuloPeriodo(inicio, fim)})` : ''}.
                  </span>
                </div>
              </section>
            </>
          )}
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
    </div>
  );
}
