"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, Database, Filter, GitMerge, Pencil, Plus, Scale, Search, Trash2, X } from "lucide-react";
import { useHeaderStore } from "../../../stores/header-store";
import { useAuthStore } from "../../../stores/auth-store";
import { useModalStore } from "../../../stores/modal-store";
import { toast } from "sonner";
import { FormsNewFood } from "../../../components/alimentos/forms-foods";
import { MedidasDoAlimento } from "../../../components/medidas/medidas-caseiras";
import { ApiError, apiRequest } from "../../../lib/api";
import { usePersonaStore } from "../../../stores/persona-store";
import { confirmarAcaoEmPersona } from "../../../lib/persona";
import { FoodRecord, FOOD_CATEGORIES, type FoodPage } from "@salgaapp/shared";
import { convertDateFromApi } from "../../../utils/date";
import { TablePagination } from "../../../components/ui/table/table-pagination";
import { useKeyboardShortcut } from "../../../hooks/use-keyboard-shortcut";
import { ShortcutLabel } from "../../../components/ui/label";
import { ModalDelete, ModalEmUso } from "../../../components/ui/modal";

/** Mesclagem de duplicados (só admin): escolhe o alimento canônico. */
function ModalMergeFood({
  duplicado,
  onMerged,
  onCancel,
}: {
  duplicado: FoodRecord;
  onMerged: () => void;
  onCancel: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [candidatos, setCandidatos] = useState<FoodRecord[]>([]);
  const [canonico, setCanonico] = useState<FoodRecord | null>(null);
  const [saving, setSaving] = useState(false);

  async function buscar(nome: string) {
    setBusca(nome);
    if (nome.trim().length < 2) {
      setCandidatos([]);
      return;
    }
    try {
      const page = await apiRequest<FoodPage>(
        `/foods?q=${encodeURIComponent(nome)}&pageSize=5`
      );
      setCandidatos(page.items.filter((item) => item.id !== duplicado.id));
    } catch {
      setCandidatos([]);
    }
  }

  async function merge() {
    if (!canonico) return;
    setSaving(true);
    try {
      const response = await apiRequest<{ mesclagem: { receitasAtualizadas: number; itensPlanoAtualizados: number; medidasAtualizadas: number } }>(
        `/admin/foods/${duplicado.id}/merge`,
        { method: "POST", data: { paraId: canonico.id } }
      );
      toast.success(
        `"${duplicado.nome}" mesclado em "${canonico.nome}": ${response.mesclagem.receitasAtualizadas} receitas, ${response.mesclagem.itensPlanoAtualizados} itens de plano e ${response.mesclagem.medidasAtualizadas} medidas atualizadas.`
      );
      onMerged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao mesclar alimentos.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex w-full min-w-[400px] flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold">Mesclar duplicado</h2>
        <p className="mt-1 text-xs leading-5 text-[var(--ink-soft)]">
          As referências de <strong>“{duplicado.nome}”</strong> passam para o
          alimento canônico e o duplicado é arquivado. O canônico continua
          igual.
        </p>
      </div>
      <label className="block">
        <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
          Alimento canônico
        </span>
        <input
          aria-label="Buscar alimento canônico"
          value={busca}
          onChange={(e) => buscar(e.target.value)}
          placeholder="Buscar alimento..."
          className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-xs outline-none focus:border-[var(--line-strong)]"
        />
      </label>
      {candidatos.length > 0 && (
        <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
          {candidatos.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  setCanonico(item);
                  setBusca(item.nome);
                  setCandidatos([]);
                }}
                className="w-full px-3 py-2 text-left text-[12px] text-[var(--ink)] hover:bg-[var(--panel-soft)]"
              >
                {item.nome}
                <span className="ml-2 text-[10px] text-[var(--muted)]">
                  {item.grupo ?? "—"} · {item.energiaKcal} kcal
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {canonico && (
        <p className="text-[11px] text-[var(--ink-soft)]">
          Canônico: <strong>{canonico.nome}</strong>
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button className="btn-primary" onClick={merge} disabled={!canonico || saving}>
          <GitMerge size={14} />
          Mesclar
        </button>
      </div>
    </div>
  );
}

export default function FoodsPage() {
  // Modo persona: os alimentos são o catálogo compartilhado, mas a
  // criação e a edição atribuem ao nutricionista-alvo (a API resolve o
  // dono pelos dados do header de persona). A mesclagem de duplicados
  // continua sendo curadoria do admin e não usa persona.
  const persona = usePersonaStore((state) => state.persona);
  const [foods, setFoods] = useState<FoodRecord[]>([]);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [pagination, setPagination] = useState({ page: 1, pageSize: 50, totalItems: 0 });
  const [category, setCategory] = useState("Todas as categorias");
  const [loading, setLoading] = useState(false);
  const [incluirArquivados, setIncluirArquivados] = useState(false);
  /**
   * Grupos reais do catálogo (`GET /foods/grupos`): os valores vêm da TACO
   * ("Frutas e derivados", "Carnes e derivados", ...) e não coincidem com a
   * lista fixa `FOOD_CATEGORIES` — o filtro de categoria só casa com os
   * valores que existem no banco. Enquanto a lista não carrega (ou se a
   * requisição falhar), a lista fixa é usada como fallback.
   */
  const [grupos, setGrupos] = useState<string[]>([]);
  const opcoesCategoria = grupos.length > 0 ? grupos : [...FOOD_CATEGORIES];
  /** Filtros ativos: o total passa a ser o total filtrado, não do catálogo. */
  const filtrosAtivos = debouncedQuery !== "" || category !== "Todas as categorias";

  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === "ADMINISTRADOR";
  /**
   * Editar/apagar/arquivar: quem criou ou o admin. Sem criador (TACO/base), só o admin.
   * Em modo persona o usuário atuante é o nutricionista-alvo, não o admin
   * logado: o privilégio de admin não vale e só vale `criadoPor === alvo`.
   * Sem isso os botões apareciam para alimentos da TACO e de outro
   * nutricionista e o salvar falhava no backend (que já bloqueia com 403).
   */
  const donoEfetivoId = persona?.nutricionistaId ?? user?.id;
  const podeGerenciar = (food: FoodRecord) =>
    (!persona && isAdmin) ||
    (food.criadoPor != null && food.criadoPor === donoEfetivoId);

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);

  useEffect(() => {
    setConfig({
      title: "Alimentos",
      subtitle: 'Biblioteca nutricional',
      actions: (
        <button
          className="btn-primary"
          onClick={() => openModal(
            <FormsNewFood
              onClose={() => { closeModal(); }}
              onCreated={(newFood) => {
                setFoods(current => [newFood, ...current]);
              }}
            />
          )}
        >
          <Plus size={15} />
          Adicionar alimento
          <ShortcutLabel label="Ctrl N" />
        </button>
      )
    });

    return reset;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

  /**
   * Filtros no servidor (`q` e `grupo`): a API já os suportava, mas a página
   * nunca os enviava — busca e categoria eram filtradas em memória sobre a
   * única página carregada (50 itens), então quase todo o catálogo era
   * invisível para os filtros. A ordenação vem da API (`nomeBusca`).
   */
  async function loadFoods(page: number) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pagination.pageSize),
    });
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (category !== "Todas as categorias") params.set("grupo", category);
    if (incluirArquivados) params.set("incluirArquivados", "true");
    const response = await apiRequest<FoodPage>(`/foods?${params.toString()}`);

    setFoods(response.items);

    setPagination({
      page: response.page,
      pageSize: response.pageSize,
      totalItems: response.total,
    });
  }

  // Busca com debounce: evita uma requisição por tecla digitada.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Grupos reais do catálogo para o filtro de categoria.
  useEffect(() => {
    apiRequest<{ grupos: string[] }>("/foods/grupos")
      .then((response) => {
        setGrupos(response.grupos);
        setCategory((atual) =>
          atual !== "Todas as categorias" && !response.grupos.includes(atual)
            ? "Todas as categorias"
            : atual
        );
      })
      .catch(() => {
        // Sem grupos da API, o select usa FOOD_CATEGORIES como fallback.
      });
  }, []);

  useEffect(() => {
    setLoading(true);
    loadFoods(1).catch((reason) => {
      toast.error(reason instanceof Error ? reason.message : "Erro ao buscar dados.");
    }).finally(() => {
      setLoading(false);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, category, incluirArquivados, persona?.nutricionistaId]);

  const handleOpenShortcuts = useCallback(() => {
    openModal(<FormsNewFood onClose={() => { closeModal(); }} />);
  }, [openModal, closeModal]);

  useKeyboardShortcut("n", handleOpenShortcuts);

  async function removeFood(food: FoodRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta exclusão altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      await apiRequest<{ status: string }>(`/foods/${food.id}`, { method: "DELETE" });
    } catch (error) {
      // Exclusão bloqueada: o alimento está em uso — oferece arquivar.
      if (error instanceof ApiError && error.status === 409) {
        closeModal();
        openModal(
          <ModalEmUso
            titulo="Alimento em uso"
            mensagem={error.message}
            onArchive={() => archiveFood(food)}
            onCancel={() => closeModal()}
          />
        );
        return;
      }
      toast.error(error instanceof Error ? error.message : "Erro ao remover alimento.");
      return;
    }

    setFoods(current => current.filter(f => f.id !== food.id));
    closeModal();
    toast.success(`Alimento ${food.nome} removido com sucesso.`);
  }

  async function archiveFood(food: FoodRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Este arquivamento altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ alimento: FoodRecord }>(`/foods/${food.id}/archive`, { method: "POST" });
      setFoods(current => current.map(f => f.id === food.id ? response.alimento : f));
      closeModal();
      toast.success(`Alimento ${food.nome} arquivado. Ele some da busca, mas continua nas receitas e planos que já usam.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao arquivar alimento.");
    }
  }

  async function restoreFood(food: FoodRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta restauração altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ alimento: FoodRecord }>(`/foods/${food.id}/restore`, { method: "POST" });
      setFoods(current => current.map(f => f.id === food.id ? response.alimento : f));
      toast.success(`Alimento ${food.nome} restaurado.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao restaurar alimento.");
    }
  }

  // todo: mover para um componente separado e adicionar animação de loading
  const skeletonRows = Array.from({ length: pagination.pageSize }, (_, i) => (
    <tr key={i} className="group hover:bg-[var(--panel-soft)]">
      <td className="px-5 py-3.5">
        <div className="h-[12px] w-[200px] rounded bg-[var(--panel-soft)]"></div>
        <div className="mt-1 h-[10px] w-[120px] rounded bg-[var(--panel-soft)]"></div>
      </td>
      <td className="px-4 py-3.5">
        <div className="h-[11px] w-[100px] rounded bg-[var(--panel-soft)]"></div>
      </td>
      <td className="px-4 py-3.5">
        <div className="h-[11px] w-[60px] rounded bg-[var(--panel-soft)]"></div>
      </td>
      <td className="px-4 py-3.5">
        <div className="h-[12px] w-[40px] rounded bg-[var(--panel-soft)]"></div>
      </td>
      <td className="px-4 py-3.5">
        <div className="h-[11px] w-[40px] rounded bg-[var(--panel-soft)]"></div>
      </td>
      <td className="px-4 py-3.5">
        <div className="h-[11px] w-[40px] rounded bg-[var(--panel-soft)]"></div>
      </td>
      <td className="px-4 py-3.5">
        <div className="h-[11px] w-[40px] rounded bg-[var(--panel-soft)]"></div>
      </td>
      <td className="px-4 py-3.5">
        <div className="h-[11px] w-[60px] rounded bg-[var(--panel-soft)]"></div>
      </td>
      <td className="px-4 py-3.5">
        <div className="h-[11px] w-[60px] rounded bg-[var(--panel-soft)]"></div>
      </td>
    </tr>
  ));

  return (
  <div className="min-h-screen">
    <main className="main">
    <div className="content">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
            BASE DE DADOS
          </div>
          <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
            Biblioteca de alimentos
          </h1>
          <p className="mt-1 max-w-[650px] text-[12px] leading-5 text-[var(--muted)]">
            Consulte e mantenha os valores nutricionais que serão usados nas refeições e nos planos alimentares.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--ink-soft)]">
            <Database size={15}/>
            Base atualizada
          </div>
          <div className="mt-1 text-[10px] text-[var(--muted)]">
            {pagination.totalItems} {filtrosAtivos ? (pagination.totalItems === 1 ? "resultado" : "resultados") : "alimentos cadastrados"}
          </div>
        </div>
      </div>

    <section className="panel overflow-hidden">
      <div className="border-b border-[var(--line)] p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="section-title">
              Alimentos cadastrados
            </h2>
            <p className="section-subtitle">
              Valores de referência por porção indicada · {pagination.totalItems} resultados listados
            </p>
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[var(--muted)] sm:w-[280px]">
            <Search size={15}/>
            <input
              aria-label="Buscar alimento"
              value={query}
              onChange={e=>setQuery(e.target.value)}
              placeholder="Buscar alimento..."
              className="w-full bg-transparent text-[12px] outline-none placeholder:text-[var(--muted)]"
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
            <Filter size={13}/>
            Filtros:
          </span>
          <select
            value={category}
            onChange={e=>setCategory(e.target.value)}
            className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none"
          >
            <option>Todas as categorias</option>
            {opcoesCategoria.map(c=><option key={c}>{c}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-[11px] text-[var(--ink-soft)]">
            <input
              type="checkbox"
              checked={incluirArquivados}
              onChange={e=>setIncluirArquivados(e.target.checked)}
            />
            Mostrar arquivados
          </label>

          {(query||category!=="Todas as categorias") &&
          <button
            onClick={()=>{setQuery("");setCategory("Todas as categorias")}}
            className="text-[11px] font-semibold text-[var(--green-text)]"
          >
            Limpar filtros
          </button>
          }
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[950px] border-collapse text-left">
          <thead>
            <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
              <th className="px-5 py-3">
                Alimento
              </th>
              <th className="px-4 py-3">
                Categoria
              </th>
              <th className="px-4 py-3">
                Porção
              </th>
              <th className="px-4 py-3">
                Kcal
              </th>
              <th className="px-4 py-3">
                Proteínas
              </th>
              <th className="px-4 py-3">
                Carboidratos
              </th>
              <th className="px-4 py-3">
                Gorduras
              </th>
              <th className="px-4 py-3">
                Origem
              </th>
              <th className="px-4 py-3"> </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {loading ? skeletonRows :
            <>
            {foods.map(f=>
              <tr key={f.id} className="group hover:bg-[var(--panel-soft)]">
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-2 text-[12px] font-semibold text-[var(--ink)]">
                    {f.nome}
                    {f.arquivadoEm && (
                      <span className="pill bg-[var(--panel-soft)] text-[var(--muted)]">Arquivado</span>
                    )}
                  </div>
                  <div className="mt-1 text-[10px] text-[var(--muted)]">
                    Atualizado: {convertDateFromApi(f.atualizadoEm)}
                  </div>
                </td>
                <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                  {f?.grupo ?? "—"}
                </td>
                <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                  {f.porcaoReferencia} g
                </td>
                <td className="px-4 py-3.5 text-[12px] font-semibold text-[var(--ink)]">
                  {f.energiaKcal}
                </td>
                <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                  {f.proteinaG} g
                </td>
                <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                  {f.carboidratoG} g
                </td>
                <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                  {f.lipidiosG} g
                </td>
                <td className="px-4 py-3.5">
                  <span className={`pill ${f.fonte==="API"?"bg-[var(--blue-soft)] text-[var(--blue-text)]":f.fonte==="Manual"?"bg-[var(--green-soft)] text-[var(--green-text)]":"bg-[var(--amber-soft)] text-[var(--amber-text)]"}`}>
                    {f.fonte}
                  </span>
                </td>
                <td className="px-4 py-3.5">
                  <div className="flex gap-1">
                    {/* Medidas caseiras: qualquer nutricionista cadastra
                        as suas para qualquer alimento (inclusive TACO),
                        sem editar o alimento. */}
                    <button
                      aria-label={`Medidas caseiras de ${f.nome}`}
                      title="Medidas caseiras"
                      onClick={() => openModal(
                        <MedidasDoAlimento
                          alimentoId={f.id}
                          alimentoNome={f.nome}
                          onClose={() => { closeModal(); }}
                        />
                      )}
                      className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                    >
                      <Scale size={14}/>
                    </button>
                    {podeGerenciar(f) && (
                      <>
                        <button
                          aria-label={`Editar ${f.nome}`}
                          onClick={() => openModal(
                            <FormsNewFood
                              data={f}
                              onClose={() => { closeModal(); }}
                              onCreated={(updatedFood) => {
                                setFoods(current => current.map(f => f.id === updatedFood.id ? updatedFood : f));
                              }}
                            />
                          )}
                          className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                        >
                          <Pencil size={14}/>
                        </button>
                        {f.arquivadoEm ? (
                          <button
                            aria-label={`Restaurar ${f.nome}`}
                            title="Restaurar"
                            onClick={() => restoreFood(f)}
                            className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                          >
                            <ArchiveRestore size={14}/>
                          </button>
                        ) : (
                          <button
                            aria-label={`Arquivar ${f.nome}`}
                            title="Arquivar"
                            onClick={() => archiveFood(f)}
                            className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                          >
                            <Archive size={14}/>
                          </button>
                        )}
                        <button
                          aria-label={`Remover ${f.nome}`}
                          onClick={() => openModal(
                            <ModalDelete
                              title="Remover Alimento"
                              description={`Tem certeza que deseja remover "${f.nome}"?`}
                              onConfirm={() => removeFood(f)}
                              onCancel={() => closeModal()}
                            />
                          )}
                          className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--red-text)]"
                        >
                          <Trash2 size={14}/>
                        </button>
                      </>
                    )}
                    {isAdmin && !f.arquivadoEm && (
                      <button
                        aria-label={`Mesclar ${f.nome} em outro alimento`}
                        title="Mesclar duplicado"
                        onClick={() => openModal(
                          <ModalMergeFood
                            duplicado={f}
                            onMerged={() => { closeModal(); loadFoods(pagination.page); }}
                            onCancel={() => closeModal()}
                          />
                        )}
                        className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                      >
                        <GitMerge size={14}/>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            )}
            </>
            }
          </tbody>
        </table>
        {/*
          * Antes: `loading && filtered.length === 0` — a mensagem de "nenhum
          * alimento" só aparecia durante o carregamento; com o resultado
          * (filtrado no servidor) vazio e sem loading, a tabela ficava em
          * branco sem nenhuma mensagem.
          */}
        {!loading && foods.length === 0 &&
          <div className="px-6 py-12 text-center">
            <Search size={22} className="mx-auto mb-3 text-[var(--muted)]"/>
            <p className="text-[13px] font-semibold text-[var(--ink)]">
              Nenhum alimento encontrado
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">Altere a busca ou remova algum filtro.</p>
          </div>
        }
      </div>
      <TablePagination pagination={pagination} onPageChange={loadFoods} />
    </section>
    </div>
  </main>
  </div>
  )
}
