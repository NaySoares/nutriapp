'use client';

import {
  Activity,
  CheckCircle2,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useHeaderStore } from '../../../stores/header-store';
import { useAuthStore } from '../../../stores/auth-store';
import { ApiError, apiRequest } from '../../../lib/api';
import { toast } from 'sonner';
import {
  AUDIT_ACTIONS,
  AUDIT_ENTIDADES,
  auditListResponseSchema,
  type AuditListResponse,
  type AuditRecord,
  type AuditSummary,
  type User,
} from '@salgaapp/shared';
import { TablePagination } from '../../../components/ui/table/table-pagination';

type Filters = {
  acao: string;
  sucesso: string;
  nutricionistaId: string;
  de: string;
  ate: string;
};

const EMPTY_FILTERS: Filters = {
  acao: '',
  sucesso: '',
  nutricionistaId: '',
  de: '',
  ate: '',
};

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AuditoriaPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [items, setItems] = useState<AuditRecord[]>([]);
  const [resumo, setResumo] = useState<AuditSummary | null>(null);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [totalItems, setTotalItems] = useState(0);
  const [loading, setLoading] = useState(false);

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const storeUser = useAuthStore((state) => state.user);
  const setStoreUser = useAuthStore((state) => state.setUser);

  const isAdmin = user?.role === 'ADMINISTRADOR';
  const accessDenied = !loadingUser && (!user || !isAdmin || forbidden);

  useEffect(() => {
    setConfig({ title: 'Auditoria' });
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
    // Identidade de quem está logado (não do alvo em persona): a tela
    // só abre para administradores (ver lib/api.ts).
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
            : 'Faça login para acessar a auditoria.'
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
    void loadAuditoria(page, filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, loadingUser, page, filters]);

  async function loadAuditoria(
    currentPage: number,
    currentFilters: Filters
  ) {
    setLoading(true);
    try {
      const response = await apiRequest<AuditListResponse>(
        '/admin/auditoria',
        {
          schema: auditListResponseSchema,
          params: {
            page: currentPage,
            pageSize,
            ...(currentFilters.acao
              ? { acao: currentFilters.acao }
              : {}),
            ...(currentFilters.sucesso
              ? { sucesso: currentFilters.sucesso }
              : {}),
            ...(currentFilters.nutricionistaId
              ? { nutricionistaId: currentFilters.nutricionistaId }
              : {}),
            ...(currentFilters.de ? { de: currentFilters.de } : {}),
            ...(currentFilters.ate ? { ate: currentFilters.ate } : {}),
          },
        }
      );
      setItems(response.auditoria.items);
      setResumo(response.resumo);
      setPage(response.auditoria.page);
      setTotalItems(response.auditoria.total);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 403) {
        setForbidden(true);
        return;
      }
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao buscar dados.'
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
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
                ADMINISTRAÇÃO
              </div>
              <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
                Auditoria
              </h1>
              <p className="mt-1 max-w-[620px] text-[12px] leading-5 text-[var(--muted)]">
                Acompanhe quem fez o quê no sistema.
              </p>
            </div>
          </div>

          <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <Activity size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Eventos no período
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {resumo ? resumo.totalEventos : '—'}
                </div>
              </div>
              <button
                onClick={() =>
                  changeFilters({ ...filters, acao: 'LOGIN_FALHA' })
                }
                className="ml-auto text-[11px] font-semibold text-[var(--green-text)]"
              >
                Ver falhas de login
              </button>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
                <ShieldAlert size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Logins com falha
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {resumo ? resumo.loginsFalha : '—'}
                </div>
              </div>
              <div className="ml-auto text-[10px] text-[var(--muted)]">
                no período
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <CheckCircle2 size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Logins com sucesso
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {resumo ? resumo.loginsSucesso : '—'}
                </div>
              </div>
              <div className="ml-auto text-[10px] text-[var(--muted)]">
                no período
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue-text)]">
                <Users size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Usuários ativos
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {resumo ? resumo.usuariosAtivos : '—'}
                </div>
              </div>
              <div className="ml-auto text-[10px] text-[var(--muted)]">
                no período
              </div>
            </div>
          </section>

          <section className="panel overflow-hidden">
            <div className="border-b border-[var(--line)] p-4 sm:p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="section-title">Eventos registrados</h2>
                  <p className="section-subtitle">
                    {totalItems}{' '}
                    {totalItems === 1 ? 'resultado' : 'resultados'}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                  <SlidersHorizontal size={13} />
                  Filtrar:
                </span>
                <select
                  aria-label="Filtrar por ação"
                  value={filters.acao}
                  onChange={(event) =>
                    changeFilters({ ...filters, acao: event.target.value })
                  }
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="">Todas as ações</option>
                  {Object.entries(AUDIT_ACTIONS).map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por resultado"
                  value={filters.sucesso}
                  onChange={(event) =>
                    changeFilters({ ...filters, sucesso: event.target.value })
                  }
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="">Todos os resultados</option>
                  <option value="true">Sucesso</option>
                  <option value="false">Falha</option>
                </select>
                <select
                  aria-label="Filtrar por usuário"
                  value={filters.nutricionistaId}
                  onChange={(event) =>
                    changeFilters({
                      ...filters,
                      nutricionistaId: event.target.value,
                    })
                  }
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="">Todos os usuários</option>
                  {(resumo?.usuarios ?? []).map((usuario) => (
                    <option key={usuario.id} value={usuario.id}>
                      {usuario.nome}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)]">
                  De
                  <input
                    type="date"
                    aria-label="Filtrar a partir de"
                    value={filters.de}
                    onChange={(event) =>
                      changeFilters({ ...filters, de: event.target.value })
                    }
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                  />
                </label>
                <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)]">
                  Até
                  <input
                    type="date"
                    aria-label="Filtrar até"
                    value={filters.ate}
                    onChange={(event) =>
                      changeFilters({ ...filters, ate: event.target.value })
                    }
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                  />
                </label>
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
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-left">
                <thead>
                  <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
                    <th className="px-5 py-3">Data e hora</th>
                    <th className="px-4 py-3">Usuário</th>
                    <th className="px-4 py-3">Ação</th>
                    <th className="px-4 py-3">Entidade</th>
                    <th className="px-4 py-3">Resultado</th>
                    <th className="px-4 py-3">Detalhes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      className="group transition-colors hover:bg-[var(--panel-soft)]"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 text-[11px] text-[var(--ink-soft)]">
                        {formatDateTime(item.ocorridoEm)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="block text-[12px] font-semibold text-[var(--ink)]">
                          {item.nutricionista?.nome ?? 'Usuário desconhecido'}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                          {item.nutricionista?.email ?? '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="pill bg-[var(--blue-soft)] text-[var(--blue-text)]">
                          {AUDIT_ACTIONS[
                            item.acao as keyof typeof AUDIT_ACTIONS
                          ] ?? item.acao}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[11px] text-[var(--muted)]">
                        {AUDIT_ENTIDADES[
                          item.entidade as keyof typeof AUDIT_ENTIDADES
                        ] ?? item.entidade}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`pill ${
                            item.sucesso
                              ? 'bg-[var(--green-soft)] text-[var(--green-text)]'
                              : 'bg-[var(--red-soft)] text-[var(--red-text)]'
                          }`}
                        >
                          {item.sucesso ? (
                            <CheckCircle2 size={11} />
                          ) : (
                            <ShieldAlert size={11} />
                          )}
                          {item.sucesso ? 'Sucesso' : 'Falha'}
                        </span>
                      </td>
                      <td className="min-w-[220px] break-words px-4 py-3.5 text-[11px] leading-5 text-[var(--ink-soft)]">
                        {item.detalhes ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {items.length === 0 && !loading && (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--green-soft)] text-[var(--green-text)]">
                    <ShieldCheck size={20} />
                  </div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                    Nenhum evento encontrado
                  </h3>
                  <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                    Ajuste os filtros para ampliar o período ou aguarde:
                    novos eventos aparecem aqui conforme o sistema é usado.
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
                    Carregando eventos...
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
