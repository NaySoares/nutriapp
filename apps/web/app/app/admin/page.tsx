'use client';

import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useHeaderStore } from '../../../stores/header-store';
import { useAuthStore } from '../../../stores/auth-store';
import { ApiError, apiRequest } from '../../../lib/api';
import { toast } from 'sonner';
import {
  adminMetricasResponseSchema,
  adminUsuariosResponseSchema,
  atualizarPapelResponseSchema,
  type AdminMetricasResponse,
  type AdminUsuario,
  type User,
} from '@salgaapp/shared';
import { TablePagination } from '../../../components/ui/table/table-pagination';

type Filters = {
  busca: string;
  statusPagamento: string;
  papel: string;
};

const EMPTY_FILTERS: Filters = {
  busca: '',
  statusPagamento: '',
  papel: '',
};

/** Rótulo e cor do status de pagamento (mesmo mapa da aba Plano). */
const STATUS_PAGAMENTO_LABELS: Record<
  AdminUsuario['statusPagamento'],
  { label: string; className: string }
> = {
  sem_plano: { label: 'Sem plano ativo', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  ativa: { label: 'Ativa', className: 'bg-[var(--green-soft)] text-[var(--green-text)]' },
  inadimplente: { label: 'Inadimplente', className: 'bg-[var(--red-soft)] text-[var(--red-text)]' },
  cancelada: { label: 'Cancelada', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  teste: { label: 'Em teste', className: 'bg-[var(--blue-soft)] text-[var(--blue-text)]' },
};

const PAPEL_LABELS: Record<AdminUsuario['papel'], string> = {
  ADMINISTRADOR: 'Administrador',
  NUTRICIONISTA: 'Nutricionista',
};

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export default function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [metricas, setMetricas] = useState<AdminMetricasResponse['metricas'] | null>(null);
  const [items, setItems] = useState<AdminUsuario[]>([]);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [totalItems, setTotalItems] = useState(0);
  const [loading, setLoading] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const storeUser = useAuthStore((state) => state.user);
  const setStoreUser = useAuthStore((state) => state.setUser);

  const isAdmin = user?.role === 'ADMINISTRADOR';
  const accessDenied = !loadingUser && (!user || !isAdmin || forbidden);

  useEffect(() => {
    setConfig({ title: 'Administração' });
    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

  // A store é alimentada pelo dashboard; quem entra direto aqui (refresh)
  // precisa do /me antes de decidir se pode ver a tela.
  useEffect(() => {
    if (storeUser) {
      setUser(storeUser);
      setLoadingUser(false);
      return;
    }
    let ignore = false;
    setLoadingUser(true);
    apiRequest<{ nutricionista: User }>('/me')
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

  useEffect(() => {
    if (!isAdmin || loadingUser) return;
    void loadMetricas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, loadingUser]);

  useEffect(() => {
    if (!isAdmin || loadingUser) return;
    void loadUsuarios(page, filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, loadingUser, page, filters]);

  async function loadMetricas() {
    try {
      const response = await apiRequest<AdminMetricasResponse>(
        '/admin/metricas',
        { schema: adminMetricasResponseSchema }
      );
      setMetricas(response.metricas);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 403) {
        setForbidden(true);
        return;
      }
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao buscar métricas.'
      );
    }
  }

  async function loadUsuarios(currentPage: number, currentFilters: Filters) {
    setLoading(true);
    try {
      const response = await apiRequest(
        '/admin/usuarios',
        {
          schema: adminUsuariosResponseSchema,
          params: {
            page: currentPage,
            pageSize,
            ...(currentFilters.busca
              ? { busca: currentFilters.busca }
              : {}),
            ...(currentFilters.statusPagamento
              ? { statusPagamento: currentFilters.statusPagamento }
              : {}),
            ...(currentFilters.papel ? { papel: currentFilters.papel } : {}),
          },
        }
      );
      setItems(response.usuarios.items);
      setPage(response.usuarios.page);
      setTotalItems(response.usuarios.total);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 403) {
        setForbidden(true);
        return;
      }
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao buscar usuários.'
      );
    } finally {
      setLoading(false);
    }
  }

  function changeFilters(next: Filters) {
    setFilters(next);
    setPage(1);
  }

  function resetFilters() {
    changeFilters(EMPTY_FILTERS);
  }

  const hasFilters = Object.values(filters).some((value) => value !== '');

  async function changeRole(item: AdminUsuario) {
    if (confirmingId !== item.id) {
      setConfirmingId(item.id);
      return;
    }
    setConfirmingId(null);
    const novoPapel =
      item.papel === 'ADMINISTRADOR' ? 'NUTRICIONISTA' : 'ADMINISTRADOR';
    try {
      const response = await apiRequest(
        `/admin/usuarios/${item.id}/papel`,
        {
          method: 'PATCH',
          data: { papel: novoPapel },
          schema: atualizarPapelResponseSchema,
        }
      );
      setItems((current) =>
        current.map((currentItem) =>
          currentItem.id === item.id
            ? { ...currentItem, papel: response.usuario.papel }
            : currentItem
        )
      );
      toast.info(
        `${item.nome} agora é ${PAPEL_LABELS[novoPapel].toLowerCase()}.`
      );
      void loadMetricas();
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível alterar o papel.'
      );
    }
  }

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

  const porPlano = (metricas?.porPlano ?? []).map(
    (plano) => `${plano.planoNome}: ${plano.total}`
  );
  const semPlano =
    metricas?.porStatus.find((status) => status.status === 'sem_plano')
      ?.total ?? 0;
  if (semPlano > 0) porPlano.push(`Sem plano: ${semPlano}`);

  return (
    <div className="min-h-screen">
      <main className="main">
        <div className="content">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
                ADMINISTRAÇÃO
              </div>
              <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
                Administração
              </h1>
              <p className="mt-1 max-w-[620px] text-[12px] leading-5 text-[var(--muted)]">
                Gerencie os usuários do sistema, acompanhe o status de
                pagamento de cada um e veja as métricas de assinaturas.
              </p>
            </div>
          </div>

          <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue-text)]">
                <Users size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Total de usuários
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {metricas ? metricas.totalUsuarios : '—'}
                </div>
              </div>
              <div className="ml-auto text-right text-[10px] leading-4 text-[var(--muted)]">
                {porPlano.join(' · ') || '—'}
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <CheckCircle2 size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Usuários ativos
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {metricas ? metricas.usuariosAtivos : '—'}
                </div>
              </div>
              <div className="ml-auto text-[10px] text-[var(--muted)]">
                assinatura ativa ou em teste
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
                <AlertTriangle size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">Inadimplentes</div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {metricas ? metricas.inadimplentes.total : '—'}
                </div>
              </div>
              <button
                onClick={() =>
                  changeFilters({
                    ...filters,
                    statusPagamento: 'inadimplente',
                  })
                }
                className="ml-auto text-[11px] font-semibold text-[var(--green-text)]"
              >
                Ver inadimplentes
              </button>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <UserCog size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Novos neste mês
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {metricas ? metricas.novosNoMes : '—'}
                </div>
              </div>
              <div className="ml-auto text-[10px] text-[var(--muted)]">
                desde o dia 1º
              </div>
            </div>
          </section>

          {metricas && metricas.inadimplentes.total > 0 && (
            <section className="panel mb-5 p-4 sm:p-5">
              <h2 className="section-title">Inadimplentes</h2>
              <p className="section-subtitle">
                Usuários com pagamento em atraso — regularize com eles para
                evitar interrupções.
              </p>
              <ul className="mt-3 divide-y divide-[var(--line)]">
                {metricas.inadimplentes.usuarios.map((inadimplente) => (
                  <li
                    key={inadimplente.id}
                    className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
                  >
                    <span className="font-semibold text-[var(--ink)]">
                      {inadimplente.nome}
                    </span>
                    <span className="text-[var(--muted)]">
                      {inadimplente.email}
                    </span>
                    <span className="text-[var(--muted)]">
                      {inadimplente.planoNome ?? 'Sem plano'}
                    </span>
                    {inadimplente.renovacaoEm && (
                      <span className="ml-auto text-[11px] text-[var(--muted)]">
                        Renovação em {formatDate(inadimplente.renovacaoEm)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {metricas && metricas.canceladosRecentes.length > 0 && (
            <section className="panel mb-5 p-4 sm:p-5">
              <h2 className="section-title">Cancelamentos recentes</h2>
              <p className="section-subtitle">
                Assinaturas canceladas mais recentemente.
              </p>
              <ul className="mt-3 divide-y divide-[var(--line)]">
                {metricas.canceladosRecentes.map((cancelado) => (
                  <li
                    key={cancelado.id}
                    className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
                  >
                    <span className="font-semibold text-[var(--ink)]">
                      {cancelado.nome}
                    </span>
                    <span className="text-[var(--muted)]">
                      {cancelado.email}
                    </span>
                    <span className="text-[var(--muted)]">
                      {cancelado.planoNome ?? 'Sem plano'}
                    </span>
                    <span className="ml-auto text-[11px] text-[var(--muted)]">
                      {formatDate(cancelado.atualizadoEm)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel overflow-hidden">
            <div className="border-b border-[var(--line)] p-4 sm:p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="section-title">Usuários</h2>
                  <p className="section-subtitle">
                    {totalItems}{' '}
                    {totalItems === 1 ? 'usuário' : 'usuários'}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                  <SlidersHorizontal size={13} />
                  Filtrar:
                </span>
                <label className="relative">
                  <Search
                    size={13}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                  />
                  <input
                    type="search"
                    aria-label="Buscar por nome ou e-mail"
                    placeholder="Buscar por nome ou e-mail"
                    value={filters.busca}
                    onChange={(event) =>
                      changeFilters({ ...filters, busca: event.target.value })
                    }
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel)] py-2 pl-8 pr-3 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                  />
                </label>
                <select
                  aria-label="Filtrar por status de pagamento"
                  value={filters.statusPagamento}
                  onChange={(event) =>
                    changeFilters({
                      ...filters,
                      statusPagamento: event.target.value,
                    })
                  }
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="">Todos os status</option>
                  <option value="ativa">Ativa</option>
                  <option value="teste">Em teste</option>
                  <option value="inadimplente">Inadimplente</option>
                  <option value="cancelada">Cancelada</option>
                  <option value="sem_plano">Sem plano ativo</option>
                </select>
                <select
                  aria-label="Filtrar por papel"
                  value={filters.papel}
                  onChange={(event) =>
                    changeFilters({ ...filters, papel: event.target.value })
                  }
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="">Todos os papéis</option>
                  <option value="ADMINISTRADOR">Administrador</option>
                  <option value="NUTRICIONISTA">Nutricionista</option>
                </select>
                {hasFilters && (
                  <button
                    onClick={resetFilters}
                    className="flex items-center gap-1 px-2 py-2 text-[11px] font-semibold text-[var(--green-text)] hover:text-[var(--green-dark)]"
                  >
                    <RotateCcw size={12} />
                    Limpar filtros
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-left">
                <thead>
                  <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
                    <th className="px-5 py-3">Usuário</th>
                    <th className="px-4 py-3">Papel</th>
                    <th className="px-4 py-3">Plano</th>
                    <th className="px-4 py-3">Pagamento</th>
                    <th className="px-4 py-3">Desde</th>
                    <th className="px-4 py-3">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {items.map((item) => {
                    const isSelf = user?.id === item.id;
                    const confirming = confirmingId === item.id;
                    return (
                      <tr
                        key={item.id}
                        className="group transition-colors hover:bg-[var(--panel-soft)]"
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
                            className={`pill ${
                              item.papel === 'ADMINISTRADOR'
                                ? 'bg-[var(--blue-soft)] text-[var(--blue-text)]'
                                : 'bg-[var(--panel-soft)] text-[var(--muted)]'
                            }`}
                          >
                            {PAPEL_LABELS[item.papel]}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-[11px] text-[var(--muted)]">
                          {item.planoNome ?? '—'}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`pill ${STATUS_PAGAMENTO_LABELS[item.statusPagamento].className}`}
                          >
                            <CreditCard size={11} />
                            {
                              STATUS_PAGAMENTO_LABELS[item.statusPagamento]
                                .label
                            }
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                          {formatDate(item.criadoEm)}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            onClick={() => void changeRole(item)}
                            disabled={isSelf}
                            title={
                              isSelf
                                ? 'Você não pode alterar o próprio papel.'
                                : undefined
                            }
                            className="text-[11px] font-semibold text-[var(--green-text)] hover:text-[var(--green-dark)] disabled:cursor-not-allowed disabled:text-[var(--muted)]"
                          >
                            {isSelf
                              ? 'Você'
                              : confirming
                                ? 'Confirmar?'
                                : item.papel === 'ADMINISTRADOR'
                                  ? 'Remover admin'
                                  : 'Tornar admin'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {items.length === 0 && !loading && (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--panel-soft)] text-[var(--green-text)]">
                    <Users size={20} />
                  </div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                    Nenhum usuário encontrado
                  </h3>
                  <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                    Ajuste os filtros para ampliar a busca.
                  </p>
                  {hasFilters && (
                    <button
                      onClick={resetFilters}
                      className="mt-4 text-[12px] font-semibold text-[var(--green-text)]"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              )}
              {items.length === 0 && loading && (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <p className="text-[12px] leading-5 text-[var(--muted)]">
                    Carregando usuários...
                  </p>
                </div>
              )}
            </div>
            <TablePagination
              pagination={{ page, pageSize, totalItems }}
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          </section>
        </div>
      </main>
    </div>
  );
}
