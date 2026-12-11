'use client';

import {
  Archive,
  ArchiveRestore,
  CircleAlert,
  Flame,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Utensils,
  Layers3,
  Calculator,
  Copy,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useModalStore } from '../../../stores/modal-store';
import { useHeaderStore } from '../../../stores/header-store';
import { useAuthStore } from '../../../stores/auth-store';
import { ShortcutLabel } from '../../../components/ui/label';
import { toast } from 'sonner';
import { ApiError, apiRequest } from '../../../lib/api';
import { usePersonaStore } from '../../../stores/persona-store';
import { confirmarAcaoEmPersona } from '../../../lib/persona';
import { useKeyboardShortcut } from '../../../hooks/use-keyboard-shortcut';
import { FormsNewMeal } from '../../../components/refeicoes/forms-meals';
import { MealListData, MealListPage, MealRecord, TYPE_MEAL, TYPE_MEAL_LABELS } from '@salgaapp/shared';
import { convertDateFromApi } from '../../../utils/date';
import { TablePagination } from '../../../components/ui/table/table-pagination';
import { ModalDelete, ModalEmUso } from '../../../components/ui/modal';


export default function MealsPage() {
  // Modo persona: as receitas são o catálogo compartilhado, mas a
  // criação e a edição atribuem ao nutricionista-alvo (a API resolve o
  // dono pelos dados do header de persona).
  const persona = usePersonaStore((state) => state.persona);
  const [meals, setMeals] = useState<MealListData[]>([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('Todos os tipos');
  const [incluirArquivados, setIncluirArquivados] = useState(false);

  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, totalItems: 0 });

  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === "ADMINISTRADOR";
  /**
   * Editar/apagar/arquivar: quem criou ou o admin. Sem criador (base), só o admin.
   * Em modo persona o usuário atuante é o nutricionista-alvo, não o admin
   * logado: o privilégio de admin não vale e só vale `criadoPor === alvo`.
   */
  const donoEfetivoId = persona?.nutricionistaId ?? user?.id;
  const podeGerenciar = (meal: MealListData) =>
    (!persona && isAdmin) ||
    (meal.criadoPor != null && meal.criadoPor === donoEfetivoId);

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);

  useEffect(() => {
    setConfig({
      title: "Refeições",
      subtitle: "Biblioteca nutricional",
      actions: (
        <button
          className="btn-primary"
          onClick={() => openModal(
            <FormsNewMeal
              onClose={() => { closeModal(); }}
              onCreated={() => {
                return loadMeals(1);
              }}
            />,
            "default",
          )}
        >
          <Plus size={15} />
          Nova Refeição
          <ShortcutLabel label="Ctrl N" />
        </button>
      )
    });

    return reset;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

  const handleOpenShortcuts = useCallback(() => {
      openModal(<FormsNewMeal onClose={() => { closeModal(); }} />);
    }, [openModal, closeModal]);

  useKeyboardShortcut("n", handleOpenShortcuts);

  async function loadMeals(page: number, arquivados = incluirArquivados) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pagination.pageSize),
    });
    if (arquivados) params.set("incluirArquivados", "true");
    const response = await apiRequest<{ refeicoes: MealListPage }>(
      `/meals?${params.toString()}`
    );

    setMeals(response.refeicoes.items);

    setPagination({
      page: response.refeicoes.page,
      pageSize: response.refeicoes.pageSize,
      totalItems: response.refeicoes.total,
    });
  }

  useEffect(() => {
    setLoading(true);
    loadMeals(1).catch((reason) => {
      toast.error(reason instanceof Error ? reason.message : "Erro ao buscar dados.");
    }).finally(() => {
      setLoading(false);
    });
// eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incluirArquivados, persona?.nutricionistaId]);

  const filtered = useMemo(
    () =>
      meals
        .filter((m) =>
          m.nome
            .toLocaleLowerCase('pt-BR')
            .includes(query.toLocaleLowerCase('pt-BR')),
        )
        .filter((m) => typeFilter === 'Todos os tipos' || m.tipo === typeFilter)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [meals, query, typeFilter],
  );


  function openEdit(meal: MealListData) {
    openModal(
      <FormsNewMeal
        data={meal}
        onClose={() => { closeModal(); }}
        onCreated={() => { return loadMeals(1); }}
      />);
    }

  async function removeMeal(meal: MealRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta exclusão altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      await apiRequest<{ status: string }>(`/meals/${meal.id}`, { method: "DELETE" });
    } catch (error) {
      // Exclusão bloqueada: a receita está em uso em plano modelo — oferece arquivar.
      if (error instanceof ApiError && error.status === 409) {
        closeModal();
        openModal(
          <ModalEmUso
            titulo="Receita em uso"
            mensagem={error.message}
            onArchive={() => archiveMeal(meal)}
            onCancel={() => closeModal()}
          />
        );
        return;
      }
      toast.error(error instanceof Error ? error.message : "Erro ao remover refeição.");
      return;
    }

    setMeals((current) => current.filter((m) => m.id !== meal.id));
    closeModal();
    toast.success(`Refeição ${meal.nome} removida com sucesso.`);
  }

  async function archiveMeal(meal: MealRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Este arquivamento altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ refeicoes: MealRecord }>(`/meals/${meal.id}/archive`, { method: "POST" });
      setMeals((current) => current.map((m) => m.id === meal.id ? { ...m, ...response.refeicoes, itens: m.itens, usos: m.usos } : m));
      closeModal();
      toast.success(`Refeição ${meal.nome} arquivada. Ela some da busca, mas os planos modelo mantêm a cópia.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao arquivar refeição.");
    }
  }

  async function restoreMeal(meal: MealRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta restauração altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ refeicoes: MealRecord }>(`/meals/${meal.id}/restore`, { method: "POST" });
      setMeals((current) => current.map((m) => m.id === meal.id ? { ...m, ...response.refeicoes, itens: m.itens, usos: m.usos } : m));
      toast.success(`Refeição ${meal.nome} restaurada.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao restaurar refeição.");
    }
  }

  async function duplicateMeal(meal: MealListData) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta cópia altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ refeicoes: MealRecord }>(`/meals/${meal.id}/duplicate`, { method: "POST" });
      const copy: MealListData = {
        ...meal,
        ...response.refeicoes,
        itens: meal.itens,
        usos: 0,
      };
      setMeals((current) => [copy, ...current]);
      toast.success(`Cópia de "${meal.nome}" criada.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao duplicar refeição.");
    }
  }

  function ModalMealDetail({ meal, podeGerenciar, onClosed }: {meal: MealListData, podeGerenciar: boolean, onClosed: () => void}) {
    return (
      <div className="w-full min-w-[400px] px-4">
        <div className="flex items-start justify-between">
          <div>
            <span
              className={`pill ${meal.tipo === 'composta' ? 'bg-[var(--blue-soft)] text-[var(--blue-text)]' : 'bg-[var(--green-soft)] text-[var(--green-text)]'}`}
            >
              {meal.tipo}
            </span>
            <h2 className="mt-3 text-[18px] font-bold text-[var(--ink)]">
              {meal.nome}
            </h2>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              {meal.descricao}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            {
              label: 'Energia',
              value: `${Math.round(meal.energiaKcal ?? 0)} kcal`,
            },
            {
              label: 'Proteínas',
              value: `${meal.proteinaG?.toFixed(2) || '0.0'} g`,
            },
            {
              label: 'Carboidratos',
              value: `${meal.carboidratoG?.toFixed(2) || '0.0'} g`,
            },
            {
              label: 'Gorduras',
              value: `${meal.lipidiosG?.toFixed(2) || '0.0'} g`
            },
            {
              label: 'Fibras',
              value: `${meal.fibraG?.toFixed(2) || '0.0'} g`
            },
            {
              label: 'Sódio',
              value: `${meal.sodioMg?.toFixed(2) || '0.0'} Mg`
            },
          ].map((n) => (
            <div key={n.label} className="rounded-xl bg-[var(--panel-soft)] p-3">
              <div className="text-[10px] text-[var(--muted)]">{n.label}</div>
              <div className="mt-1 text-[13px] font-bold text-[var(--ink)]">
                {n.value}
              </div>
            </div>
          ))}
        </div>
        {meal.tipo === 'composta' && (
          <div className="mt-4">
            <h3 className="mb-2 text-[11px] font-bold text-[var(--ink)]">
              Ingredientes
            </h3>
            {meal.itens.map((item, i) => (
              <div
                key={i}
                className="flex justify-between border-b border-[var(--line)] py-2 text-[11px] text-[var(--ink-soft)]"
              >
                <span>{item.nome}</span>
                <span>{item.gramas} g</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            className="btn-secondary"
            onClick={onClosed}
          >
            Fechar
          </button>
          {podeGerenciar && (
            <button
              className="btn-primary"
              onClick={() => {
                openEdit(meal);
              }}
            >
              <Pencil size={14} />
              Editar
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <main className="main">
        <div className="content">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
                COMPOSIÇÕES E RECEITAS
              </div>
              <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
                Refeições cadastradas
              </h1>
              <p className="mt-1 max-w-[650px] text-[12px] leading-5 text-[var(--muted)]">
                Monte combinações com alimentos da biblioteca ou registre
                preparações com seus valores por porção.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--ink-soft)]">
                <Calculator size={15} />
                Cálculo nutricional automático
              </div>
              <div className="mt-1 text-[10px] text-[var(--muted)]">
                Refeições compostas somam os ingredientes
              </div>
            </div>
          </div>
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <Utensils size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Refeições cadastradas
                </div>
                <div className="mt-1 text-[24px] font-bold">{meals.length}</div>
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue-text)]">
                <Layers3 size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">Compostas</div>
                <div className="mt-1 text-[24px] font-bold">
                  {meals.filter((m) => m.tipo === TYPE_MEAL.COMPOSED).length}
                </div>
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)]">
                <Flame size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">Preparadas</div>
                <div className="mt-1 text-[24px] font-bold">
                  {meals.filter((m) => m.tipo === TYPE_MEAL.PREPARED).length}
                </div>
              </div>
            </div>
          </div>
          <section className="panel overflow-hidden">
            <div className="border-b border-[var(--line)] p-4 sm:p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="section-title">Sua biblioteca de refeições</h2>
                  <p className="section-subtitle">
                    Valores nutricionais por porção · {filtered.length}{' '}
                    resultados
                  </p>
                </div>
                <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[var(--muted)] sm:w-[280px]">
                  <Search size={15} />
                  <input
                    aria-label="Buscar refeição"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar refeição..."
                    className="w-full bg-transparent text-[12px] outline-none placeholder:text-[var(--muted)]"
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                  <SlidersHorizontal size={13} />
                  Filtrar:
                </span>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)]"
                >
                  <option value="Todos os tipos">Todos os tipos</option>
                  <option value={TYPE_MEAL.PREPARED}>{TYPE_MEAL_LABELS[TYPE_MEAL.PREPARED]}</option>
                  <option value={TYPE_MEAL.COMPOSED}>{TYPE_MEAL_LABELS[TYPE_MEAL.COMPOSED]}</option>
                </select>
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--ink-soft)]">
                  <input
                    type="checkbox"
                    checked={incluirArquivados}
                    onChange={(e) => setIncluirArquivados(e.target.checked)}
                  />
                  Mostrar arquivadas
                </label>
                {(query ||
                  typeFilter !== 'Todos os tipos') && (
                  <button
                    onClick={() => {
                      setQuery('');
                      setTypeFilter('Todos os tipos');
                    }}
                    className="text-[11px] font-semibold text-[var(--green-text)]"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[930px] border-collapse text-left">
                <thead>
                  <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
                    <th className="px-5 py-3">Refeição</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Energia</th>
                    <th className="px-4 py-3">Fibras</th>
                    <th className="px-4 py-3">Proteínas</th>
                    <th className="px-4 py-3">Carboidratos</th>
                    <th className="px-4 py-3">Gorduras</th>
                    <th className="px-4 py-3">Atualizada</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filtered.map((m) => (
                    <tr key={m.id} className="group hover:bg-[var(--panel-soft)]">
                      <td className="px-5 py-3.5">
                        <button
                          className="text-left"
                          onClick={() => openModal(
                            <ModalMealDetail meal={m} podeGerenciar={podeGerenciar(m)} onClosed={() => { closeModal(); }}/>,
                            'default'
                          )}
                        >
                          <span className="block text-[12px] font-semibold text-[var(--ink)] group-hover:text-[var(--green-text)]">
                            {m.nome}
                          </span>
                          <span className="mt-1 block max-w-[250px] truncate text-[10px] text-[var(--muted)]">
                            {m.descricao ||
                              `${m.itens.length} ingredientes`}
                          </span>
                          <span className="mt-1 flex flex-wrap gap-1">
                            {m.arquivadoEm && (
                              <span className="pill bg-[var(--panel-soft)] text-[var(--muted)]">Arquivada</span>
                            )}
                            {m.usos > 0 && (
                              <span className="pill bg-[var(--blue-soft)] text-[var(--blue-text)]">
                                Em uso em {m.usos} {m.usos === 1 ? "modelo" : "modelos"}
                              </span>
                            )}
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`pill ${m.tipo === TYPE_MEAL.COMPOSED ? 'bg-[var(--blue-soft)] text-[var(--blue-text)]' : 'bg-[var(--green-soft)] text-[var(--green-text)]'}`}
                        >
                          {TYPE_MEAL_LABELS[m.tipo]}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[12px] font-semibold text-[var(--ink-soft)]">
                        <div className="flex items-center gap-1.5">
                          <Flame size={14} className="text-[var(--amber-text)]" />
                          {Math.round(m?.energiaKcal || 0)}
                          <span className="text-[10px] font-normal text-[var(--muted)]">
                            kcal
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[11px] font-semibold text-[var(--ink-soft)]">
                        {m?.fibraG?.toFixed(2)} g
                      </td>
                      <td className="px-4 py-3.5 text-[11px] font-semibold text-[var(--ink-soft)]">
                        {m?.proteinaG?.toFixed(2)} g
                      </td>
                      <td className="px-4 py-3.5 text-[11px] font-semibold text-[var(--ink-soft)]">
                        {m?.carboidratoG?.toFixed(2)} g
                      </td>
                      <td className="px-4 py-3.5 text-[11px] font-semibold text-[var(--ink-soft)]">
                        {m?.lipidiosG?.toFixed(2)} g
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[var(--muted)]">
                        {convertDateFromApi(m.atualizadoEm)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex gap-1">
                          <button
                            aria-label={`Duplicar ${m.nome}`}
                            title="Duplicar"
                            onClick={() => duplicateMeal(m)}
                            className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                          >
                            <Copy size={14} />
                          </button>
                          {podeGerenciar(m) && (
                            <>
                              <button
                                aria-label={`Editar ${m.nome}`}
                                onClick={() => openEdit(m)}
                                className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                              >
                                <Pencil size={14} />
                              </button>
                              {m.arquivadoEm ? (
                                <button
                                  aria-label={`Restaurar ${m.nome}`}
                                  title="Restaurar"
                                  onClick={() => restoreMeal(m)}
                                  className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                                >
                                  <ArchiveRestore size={14} />
                                </button>
                              ) : (
                                <button
                                  aria-label={`Arquivar ${m.nome}`}
                                  title="Arquivar"
                                  onClick={() => archiveMeal(m)}
                                  className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                                >
                                  <Archive size={14} />
                                </button>
                              )}
                              <button
                                aria-label={`Remover ${m.nome}`}
                                onClick={() => openModal(
                                  <ModalDelete
                                    title="Remover Refeição"
                                    description={`Tem certeza que deseja remover "${m.nome}"?`}
                                    onConfirm={() => removeMeal(m)}
                                    onCancel={() => closeModal()}
                                  />
                                )}
                                className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--red-text)]"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length === 0 && (
                <div className="px-6 py-12 text-center">
                  <Search size={22} className="mx-auto mb-3 text-[var(--muted)]" />
                  <p className="text-[13px] font-semibold text-[var(--ink)]">
                    Nenhuma refeição encontrada
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    Ajuste a busca ou crie uma nova refeição.
                  </p>
                  <button
                    onClick={() => openModal(
                      <FormsNewMeal
                        onClose={() => { closeModal(); }}
                        onCreated={() => { return loadMeals(1); }}
                      />,
                      "default",
                    )}
                    className="mt-3 text-[11px] font-semibold text-[var(--green-text)]"
                  >
                    Criar refeição
                  </button>
                </div>
              )}
            </div>
            <TablePagination pagination={pagination} onPageChange={loadMeals} />
          </section>

          <div className="mt-4 flex items-start gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4">
            <CircleAlert size={16} className="mt-0.5 shrink-0 text-[var(--muted)]" />
            <div>
              <p className="text-[11px] font-semibold text-[var(--ink-soft)]">
                Receitas preparadas e compostas
              </p>
              <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
                Preparadas: receitas como bolos e tortas, com os valores por
                porção informados no cadastro. Compostas: seleções de alimentos
                em que calorias e macronutrientes são calculados com a soma dos alimentos.
              </p>
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}
