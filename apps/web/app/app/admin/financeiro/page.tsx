'use client';

import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  Clock3,
  Crown,
  Search,
  ShieldAlert,
  Timer,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useHeaderStore } from '../../../../stores/header-store';
import { useAuthStore } from '../../../../stores/auth-store';
import { ApiError, apiRequest } from '../../../../lib/api';
import { toast } from 'sonner';
import {
  adminFinanceiroResponseSchema,
  type AdminFinanceiroResponse,
  type User,
} from '@salgaapp/shared';
import {
  formatarData,
  mesAtualLocal,
  rotuloMes,
  rotuloMesCurto,
  ultimosMeses,
} from '../../financeiro/financeiro-utils';

const money = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Rótulo e cor do status de pagamento (mesmo mapa da aba Plano e do admin). */
const STATUS_PAGAMENTO_LABELS: Record<
  AdminFinanceiroResponse['financeiro']['porNutricionista'][number]['statusPagamento'],
  { label: string; className: string }
> = {
  sem_plano: { label: 'Sem plano ativo', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  ativa: { label: 'Ativa', className: 'bg-[var(--green-soft)] text-[var(--green-text)]' },
  inadimplente: { label: 'Inadimplente', className: 'bg-[var(--red-soft)] text-[var(--red-text)]' },
  cancelada: { label: 'Cancelada', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  teste: { label: 'Em teste', className: 'bg-[var(--blue-soft)] text-[var(--blue-text)]' },
  vip: { label: 'VIP', className: 'bg-[var(--purple-soft)] text-[var(--purple-text)]' },
};

const STATUS_COBRANCA_LABELS: Record<
  AdminFinanceiroResponse['financeiro']['cobrancasRecentes'][number]['status'],
  { label: string; className: string }
> = {
  paga: { label: 'Paga', className: 'bg-[var(--green-soft)] text-[var(--green-text)]' },
  pendente: { label: 'Pendente', className: 'bg-[var(--amber-soft)] text-[var(--amber-text)]' },
  vencida: { label: 'Vencida', className: 'bg-[var(--red-soft)] text-[var(--red-text)]' },
  cancelada: { label: 'Cancelada', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
};

const FORMA_PAGAMENTO_LABELS: Record<string, string> = {
  pix: 'Pix',
  cartao: 'Cartão',
  boleto: 'Boleto',
};

type StatusCobrancaFiltro =
  | ''
  | AdminFinanceiroResponse['financeiro']['cobrancasRecentes'][number]['status'];

type StatusPagamentoFiltro =
  | ''
  | AdminFinanceiroResponse['financeiro']['porNutricionista'][number]['statusPagamento'];

/** Busca sem acento/caixa, igual à da API, para o filtro local. */
const normalizarBusca = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export default function AdminFinanceiroPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [month, setMonth] = useState('');
  const [monthOptions, setMonthOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [financeiro, setFinanceiro] =
    useState<AdminFinanceiroResponse['financeiro'] | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [recarregar, setRecarregar] = useState(0);
  // Filtros da lista de cobranças (vão para a API; os KPIs não mudam).
  const [cobrancaStatus, setCobrancaStatus] =
    useState<StatusCobrancaFiltro>('');
  const [cobrancaBusca, setCobrancaBusca] = useState('');
  const [cobrancaBuscaAplicada, setCobrancaBuscaAplicada] = useState('');
  // Filtros locais de "Por nutricionista" (a lista já vem completa).
  const [nutriBusca, setNutriBusca] = useState('');
  const [nutriStatus, setNutriStatus] = useState<StatusPagamentoFiltro>('');
  const router = useRouter();

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const storeUser = useAuthStore((state) => state.user);
  const setStoreUser = useAuthStore((state) => state.setUser);

  const isAdmin = user?.role === 'ADMINISTRADOR';
  const accessDenied = !loadingUser && (!user || !isAdmin || forbidden);

  useEffect(() => {
    setConfig({ title: 'Financeiro' });
    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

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

  // Mês corrente e opções só no cliente (a página é exportada estática:
  // avaliar `new Date()` no render gravaria o mês do build).
  useEffect(() => {
    setMonth(mesAtualLocal());
    setMonthOptions(ultimosMeses(12));
  }, []);

  // A busca de cobranças espera a digitação parar antes de ir à API.
  useEffect(() => {
    const timer = setTimeout(
      () => setCobrancaBuscaAplicada(cobrancaBusca.trim()),
      400
    );
    return () => clearTimeout(timer);
  }, [cobrancaBusca]);

  useEffect(() => {
    if (!isAdmin || !month) return;
    setLoading(true);
    setErro('');
    const params = new URLSearchParams({ mes: month });
    if (cobrancaStatus) params.set('cobrancaStatus', cobrancaStatus);
    if (cobrancaBuscaAplicada) params.set('busca', cobrancaBuscaAplicada);
    apiRequest(`/admin/financeiro?${params.toString()}`, {
      schema: adminFinanceiroResponseSchema,
    })
      .then((response) => setFinanceiro(response.financeiro))
      .catch((reason) => {
        if (reason instanceof ApiError && reason.status === 403) {
          setForbidden(true);
          return;
        }
        setErro('Não foi possível carregar o financeiro da plataforma.');
        setFinanceiro(null);
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, month, recarregar, cobrancaStatus, cobrancaBuscaAplicada]);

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

  const filtrandoCobrancas = Boolean(cobrancaStatus || cobrancaBuscaAplicada);
  const porNutricionistaFiltrado = (financeiro?.porNutricionista ?? []).filter(
    (item) => {
      if (nutriStatus && item.statusPagamento !== nutriStatus) return false;
      const termo = normalizarBusca(nutriBusca.trim());
      if (!termo) return true;
      return (
        normalizarBusca(item.nome).includes(termo) ||
        normalizarBusca(item.email).includes(termo)
      );
    }
  );

  const maxEvolucao = Math.max(
    0,
    ...(financeiro?.evolucao.map((item) => item.recebido) ?? [0])
  );

  return (
    <div className="min-h-screen bg-[var(--panel-soft)] text-[var(--ink-soft)] main">
      <div className="content">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
              ADMINISTRAÇÃO · FINANCEIRO DA PLATAFORMA
            </div>
            <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
              Receita da plataforma
            </h1>
            <p className="mt-1 max-w-[620px] text-[12px] leading-5 text-[var(--muted)]">
              Assinaturas e cobranças de todos os nutricionistas — os
              lançamentos de cada consultório não entram aqui.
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

        {loading && (
          <p className="mb-4 text-[12px] text-[var(--muted)]">
            Carregando financeiro...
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

        {financeiro && (
          <>
            <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="panel p-4">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-medium text-[var(--muted)]">
                    Receita recebida no mês
                  </div>
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green-text)]">
                    <Wallet size={16} />
                  </div>
                </div>
                <div
                  data-testid="kpi-recebido"
                  className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]"
                >
                  {money(financeiro.receitaRecebida)}
                </div>
                <div className="mt-2 text-[10px] text-[var(--muted)]">
                  {financeiro.receitaRecebidaQuantidade === 1
                    ? '1 cobrança paga no mês'
                    : `${financeiro.receitaRecebidaQuantidade} cobranças pagas no mês`}
                </div>
              </div>
              <div className="panel p-4">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-medium text-[var(--muted)]">
                    A receber no mês
                  </div>
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--amber-soft)] text-[var(--amber-text)]">
                    <Clock3 size={16} />
                  </div>
                </div>
                <div
                  data-testid="kpi-a-receber"
                  className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]"
                >
                  {money(financeiro.aReceber)}
                </div>
                <div className="mt-2 text-[10px] text-[var(--muted)]">
                  {financeiro.aReceberQuantidade === 1
                    ? '1 cobrança pendente no mês'
                    : `${financeiro.aReceberQuantidade} cobranças pendentes no mês`}
                </div>
              </div>
              <div className="panel p-4">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-medium text-[var(--muted)]">
                    Vencido
                  </div>
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--red-soft)] text-[var(--red-text)]">
                    <CircleAlert size={16} />
                  </div>
                </div>
                <div
                  data-testid="kpi-vencido"
                  className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]"
                >
                  {money(financeiro.vencido)}
                </div>
                <div className="mt-2 text-[10px] text-[var(--muted)]">
                  {financeiro.vencidoQuantidade === 1
                    ? '1 cobrança vencida (total)'
                    : `${financeiro.vencidoQuantidade} cobranças vencidas (total)`}
                </div>
              </div>
              <div className="panel p-4">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-medium text-[var(--muted)]">
                    Receita mensal recorrente
                  </div>
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--blue-soft)] text-[var(--blue-text)]">
                    <TrendingUp size={16} />
                  </div>
                </div>
                <div
                  data-testid="kpi-recorrente"
                  className="mt-3 text-[25px] font-bold tracking-[-1px] text-[var(--ink)]"
                >
                  {money(financeiro.receitaMensalRecorrente)}
                </div>
                <div className="mt-2 text-[10px] text-[var(--muted)]">
                  {financeiro.assinaturasPagasAtivas === 1
                    ? '1 assinatura paga ativa × R$ 35 — estimativa'
                    : `${financeiro.assinaturasPagasAtivas} assinaturas pagas ativas × R$ 35 — estimativa`}
                </div>
              </div>
            </section>

            {financeiro.totalCobrancasRegistradas === 0 && (
              <div className="mb-5 flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--amber-soft)] px-4 py-3">
                <div className="mt-0.5 text-[var(--amber-text)]">
                  <CircleAlert size={15} />
                </div>
                <p className="text-[11px] leading-5 text-[var(--amber-text)]">
                  Histórico de cobranças ainda vazio: nenhuma cobrança foi
                  registrada até agora. Os valores acima só passam a refletir
                  pagamentos quando o gateway registrar as cobranças (o
                  webhook entra no deploy) — a receita prevista continua
                  sendo a estimativa das assinaturas ativas.
                </p>
              </div>
            )}

            <section className="panel mb-5 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="section-title">Evolução da receita</h2>
                  <p className="section-subtitle">
                    Cobranças pagas nos últimos 12 meses
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[10px] font-semibold text-[var(--muted)]">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#5c9c73]" />
                    Recebido
                  </span>
                </div>
              </div>
              {financeiro.evolucao.length === 0 ? (
                <p className="mt-5 text-[11px] text-[var(--muted)]">
                  Sem dados de evolução para o período.
                </p>
              ) : (
                <div className="mt-5 grid grid-cols-12 items-end gap-1.5 sm:gap-3">
                  {financeiro.evolucao.map((item) => (
                    <div
                      key={item.mes}
                      className="flex h-[130px] flex-col items-center justify-end gap-1.5"
                    >
                      <div className="flex h-[105px] w-full items-end justify-center gap-1">
                        <div
                          title={`${rotuloMes(item.mes)} — Recebido: ${money(item.recebido)}`}
                          className="w-full max-w-[14px] rounded-t-md bg-[#5c9c73]"
                          style={{
                            height: `${maxEvolucao ? (item.recebido / maxEvolucao) * 100 : 0}%`,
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

            <section className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
              <div className="panel p-4 sm:p-5">
                <div className="mb-4">
                  <h2 className="section-title">Assinaturas por tipo</h2>
                  <p className="section-subtitle">
                    Quantos nutricionistas estão em cada situação — teste
                    expirado conta como sem plano
                  </p>
                </div>
                <ul className="mt-3 divide-y divide-[var(--line)]">
                  {financeiro.porStatus.map((item) => (
                    <li
                      key={item.status}
                      className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
                    >
                      <span
                        className={`pill ${STATUS_PAGAMENTO_LABELS[item.status].className}`}
                      >
                        {STATUS_PAGAMENTO_LABELS[item.status].label}
                      </span>
                      <span className="ml-auto text-[11px] font-semibold text-[var(--ink)]">
                        {item.total}{' '}
                        {item.total === 1 ? 'nutricionista' : 'nutricionistas'}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 rounded-lg bg-[var(--panel-soft)] p-3 text-[10px] leading-4 text-[var(--muted)]">
                  Testes ativos: {financeiro.testesAtivos} · VIPs concedidos:{' '}
                  {financeiro.vips.length} · Inadimplentes:{' '}
                  {financeiro.inadimplentes.length}
                </p>
              </div>

              <div className="panel p-4 sm:p-5">
                <div className="mb-4">
                  <h2 className="section-title">Testes expirando</h2>
                  <p className="section-subtitle">
                    Testes gratuitos ativos que terminam em até 7 dias
                  </p>
                </div>
                {financeiro.testesExpirando.length === 0 ? (
                  <p className="text-[11px] text-[var(--muted)]">
                    Nenhum teste expirando nos próximos 7 dias.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-[var(--line)]">
                    {financeiro.testesExpirando.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue-text)]">
                          <Timer size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[12px] font-semibold text-[var(--ink)]">
                            {item.nome}
                          </span>
                          <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                            {item.email}
                          </span>
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--ink)]">
                          {item.diasRestantes === 0
                            ? 'termina hoje'
                            : item.diasRestantes === 1
                              ? 'falta 1 dia'
                              : `faltam ${item.diasRestantes} dias`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-4 border-t border-[var(--line)] pt-4">
                  <h3 className="text-[12px] font-semibold text-[var(--ink)]">
                    VIPs concedidos
                  </h3>
                  {financeiro.vips.length === 0 ? (
                    <p className="mt-2 text-[11px] text-[var(--muted)]">
                      Nenhum VIP ativo no momento.
                    </p>
                  ) : (
                    <ul className="mt-2 divide-y divide-[var(--line)]">
                      {financeiro.vips.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
                        >
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--purple-soft)] text-[var(--purple-text)]">
                            <Crown size={15} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[12px] font-semibold text-[var(--ink)]">
                              {item.nome}
                            </span>
                            <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                              {item.email}
                            </span>
                          </span>
                          <span className="text-[11px] text-[var(--muted)]">
                            desde {formatarData(item.concedidoEm.slice(0, 10))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>

            <section className="panel mb-5 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] p-4 sm:p-5">
                <div>
                  <h2 className="section-title">Inadimplência</h2>
                  <p className="section-subtitle">
                    Nutricionistas com cobranças vencidas — o valor é o total
                    vencido de cada um
                  </p>
                </div>
                <button
                  onClick={() => router.push('/app/admin')}
                  className="flex items-center gap-1 text-[11px] font-semibold text-[var(--green-text)]"
                >
                  Ver usuários
                  <ArrowRight size={13} />
                </button>
              </div>
              {financeiro.inadimplentes.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--panel-soft)] text-[var(--green-text)]">
                    <Wallet size={20} />
                  </div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                    Nenhum inadimplente
                  </h3>
                  <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                    Todas as cobranças estão em dia.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--line)]">
                  {financeiro.inadimplentes.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
                        <CircleAlert size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12px] font-semibold text-[var(--ink)]">
                          {item.nome}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                          {item.email} ·{' '}
                          {item.vencimentoMaisAntigo
                            ? `vencimento mais antigo ${formatarData(item.vencimentoMaisAntigo)}`
                            : 'sem cobrança vencida registrada'}
                        </span>
                      </span>
                      <span className="text-[13px] font-bold text-[var(--red-text)]">
                        {item.valorVencido > 0 ? money(item.valorVencido) : '—'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel mb-5 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] p-4 sm:p-5">
                <div>
                  <h2 className="section-title">Por nutricionista</h2>
                  <p className="section-subtitle">
                    Recebido no mês, a receber no mês, vencido total e
                    próxima cobrança de cada nutricionista
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--muted)]">
                    <Search size={13} />
                    <input
                      aria-label="Buscar nutricionista"
                      value={nutriBusca}
                      onChange={(event) => setNutriBusca(event.target.value)}
                      placeholder="Nome ou e-mail"
                      className="w-36 bg-transparent text-[12px] text-[var(--ink)] outline-none"
                    />
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--muted)]">
                    <select
                      aria-label="Filtrar por situação do plano"
                      value={nutriStatus}
                      onChange={(event) =>
                        setNutriStatus(
                          event.target.value as StatusPagamentoFiltro
                        )
                      }
                      className="bg-transparent text-[12px] outline-none"
                    >
                      <option value="">Todas as situações</option>
                      {(
                        Object.entries(STATUS_PAGAMENTO_LABELS) as [
                          Exclude<StatusPagamentoFiltro, ''>,
                          { label: string },
                        ][]
                      ).map(([valor, item]) => (
                        <option key={valor} value={valor}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={13} />
                  </label>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left">
                  <thead>
                    <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
                      <th className="px-5 py-3">Nutricionista</th>
                      <th className="px-4 py-3">Plano</th>
                      <th className="px-4 py-3">Recebido no mês</th>
                      <th className="px-4 py-3">A receber</th>
                      <th className="px-4 py-3">Vencido</th>
                      <th className="px-4 py-3">Próxima cobrança</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {porNutricionistaFiltrado.map((item) => (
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
                        <td className="whitespace-nowrap px-4 py-3.5 text-[11px] font-semibold text-[var(--ink)]">
                          {money(item.recebidoNoMes)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                          {money(item.aReceber)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-[11px] font-semibold text-[var(--red-text)]">
                          {item.vencido > 0 ? money(item.vencido) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[var(--muted)]">
                          {item.proximaCobranca
                            ? `${formatarData(item.proximaCobranca.vencimento)} · ${money(item.proximaCobranca.valor)}`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {porNutricionistaFiltrado.length === 0 && (
                  <div className="flex flex-col items-center px-6 py-14 text-center">
                    <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--panel-soft)] text-[var(--green-text)]">
                      <Users size={20} />
                    </div>
                    <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                      {financeiro.porNutricionista.length === 0
                        ? 'Nenhum nutricionista'
                        : 'Nenhum nutricionista neste filtro'}
                    </h3>
                    <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                      {financeiro.porNutricionista.length === 0
                        ? 'Quando houver nutricionistas cadastrados, o financeiro de cada um aparece aqui.'
                        : 'Ajuste a busca ou a situação do plano para ver outros nutricionistas.'}
                    </p>
                  </div>
                )}
              </div>
            </section>

            <section className="panel mb-5 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] p-4 sm:p-5">
                <div>
                  <h2 className="section-title">Cobranças recentes</h2>
                  <p className="section-subtitle">
                    {filtrandoCobrancas
                      ? `Mostrando ${financeiro.cobrancasRecentes.length} de ${financeiro.cobrancasFiltradasTotal} cobranças neste filtro, vencimento mais recente primeiro`
                      : 'Últimas 10 cobranças da plataforma — filtre por situação ou busque por nome ou e-mail'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--muted)]">
                    <Search size={13} />
                    <input
                      aria-label="Buscar cobrança por nome ou e-mail"
                      value={cobrancaBusca}
                      onChange={(event) =>
                        setCobrancaBusca(event.target.value)
                      }
                      placeholder="Buscar por nome ou e-mail"
                      className="w-44 bg-transparent text-[12px] text-[var(--ink)] outline-none"
                    />
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--muted)]">
                    <select
                      aria-label="Filtrar cobranças por situação"
                      value={cobrancaStatus}
                      onChange={(event) =>
                        setCobrancaStatus(
                          event.target.value as StatusCobrancaFiltro
                        )
                      }
                      className="bg-transparent text-[12px] outline-none"
                    >
                      <option value="">Todas as situações</option>
                      {(
                        Object.entries(STATUS_COBRANCA_LABELS) as [
                          Exclude<StatusCobrancaFiltro, ''>,
                          { label: string },
                        ][]
                      ).map(([valor, item]) => (
                        <option key={valor} value={valor}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={13} />
                  </label>
                </div>
              </div>
              {financeiro.cobrancasRecentes.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--panel-soft)] text-[var(--green-text)]">
                    <Search size={20} />
                  </div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                    Nenhuma cobrança registrada
                  </h3>
                  <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                    As cobranças aparecem aqui quando o gateway registra um
                    pagamento — o histórico só existe para cobranças
                    posteriores ao deploy.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left">
                    <thead>
                      <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
                        <th className="px-5 py-3">Nutricionista</th>
                        <th className="px-4 py-3">Vencimento</th>
                        <th className="px-4 py-3">Valor</th>
                        <th className="px-4 py-3">Pagamento</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Pago em</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {financeiro.cobrancasRecentes.map((item) => (
                        <tr
                          key={item.id}
                          className="transition-colors hover:bg-[var(--panel-soft)]"
                        >
                          <td className="px-5 py-3.5">
                            <span className="block text-[12px] font-semibold text-[var(--ink)]">
                              {item.nutricionistaNome}
                            </span>
                            <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                              {item.nutricionistaEmail}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[var(--muted)]">
                            {formatarData(item.vencimento)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-[11px] font-semibold text-[var(--ink)]">
                            {money(item.valor)}
                          </td>
                          <td className="px-4 py-3.5 text-[11px] text-[var(--muted)]">
                            {item.formaPagamento
                              ? (FORMA_PAGAMENTO_LABELS[
                                  item.formaPagamento
                                ] ?? item.formaPagamento)
                              : '—'}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`pill ${STATUS_COBRANCA_LABELS[item.status].className}`}
                            >
                              {STATUS_COBRANCA_LABELS[item.status].label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[var(--muted)]">
                            {item.pagoEm
                              ? formatarData(item.pagoEm.slice(0, 10))
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
