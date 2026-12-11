'use client';

import {
  Copy,
  Eye,
  Filter,
  Flame,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
  Users,
  Utensils,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useModalStore } from '../../../stores/modal-store';
import { useHeaderStore } from '../../../stores/header-store';
import { useAuthStore } from '../../../stores/auth-store';
import { ShortcutLabel } from '../../../components/ui/label';
import { FormsNewPlan } from '../../../components/planos/forms-plan';
import { TablePagination } from '../../../components/ui/table/table-pagination';
import { ModalDelete } from '../../../components/ui/modal';
import { toast } from 'sonner';
import { apiRequest } from '../../../lib/api';
import { usePersonaStore } from '../../../stores/persona-store';
import { confirmarAcaoEmPersona } from '../../../lib/persona';
import { useKeyboardShortcut } from '../../../hooks/use-keyboard-shortcut';
import {
  OBJETIVOS_PLANO_MODELO,
  type PatientPage,
  type PatientRecord,
  type PlanoModeloPage,
  type PlanoModeloRecord,
} from '@salgaapp/shared';

const CATEGORIA_LABELS: Record<string, string> = {
  cafe_da_manha: 'Café da manhã',
  lanche: 'Lanche',
  almoco: 'Almoço',
  jantar: 'Jantar',
  ceia: 'Ceia',
  outro: 'Outro',
};

export default function PlansPage() {
  const [modelos, setModelos] = useState<PlanoModeloRecord[]>([]);
  const [query, setQuery] = useState('');
  const [objetivo, setObjetivo] = useState('Todos os objetivos');
  const [publicado, setPublicado] = useState('Todos os status');
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, totalItems: 0 });

  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'ADMINISTRADOR';

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);

  // Modo persona: os modelos são o catálogo compartilhado, mas a criação
  // e a edição atribuem ao nutricionista-alvo (a API resolve o dono
  // pelos dados do header de persona).
  const persona = usePersonaStore((state) => state.persona);

  /**
   * Editar/apagar: quem criou ou o admin. Duplicar e usar pode qualquer um.
   * Em modo persona o usuário atuante é o nutricionista-alvo, não o admin
   * logado: o privilégio de admin não vale e só vale `criadoPor === alvo`.
   */
  const donoEfetivoId = persona?.nutricionistaId ?? user?.id;
  const podeGerenciar = (modelo: PlanoModeloRecord) =>
    (!persona && isAdmin) ||
    (modelo.criadoPor != null && modelo.criadoPor === donoEfetivoId);

  const loadModelos = useCallback(
    async (page: number) => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pagination.pageSize),
      });
      if (query.trim()) params.set('q', query.trim());
      if (objetivo !== 'Todos os objetivos') params.set('objetivo', objetivo);
      if (publicado === 'Publicado') params.set('publicado', 'true');
      if (publicado === 'Rascunho') params.set('publicado', 'false');
      const response = await apiRequest<{ modelos: PlanoModeloPage }>(
        `/plan-templates?${params.toString()}`
      );
      setModelos(response.modelos.items);
      setPagination({
        page: response.modelos.page,
        pageSize: response.modelos.pageSize,
        totalItems: response.modelos.total,
      });
    },
    [pagination.pageSize, query, objetivo, publicado]
  );

  useEffect(() => {
    setConfig({
      title: 'Planos Alimentares',
      subtitle: 'Modelos compartilhados',
      actions: (
        <button
          className="btn-primary"
          onClick={() =>
            openModal(
              <FormsNewPlan
                onClose={() => {
                  closeModal();
                }}
                onCreated={(modelo) => {
                  setModelos((current) => [modelo, ...current]);
                  setPagination((current) => ({
                    ...current,
                    totalItems: current.totalItems + 1,
                  }));
                }}
              />,
              'default'
            )
          }
        >
          <Plus size={15} />
          Novo modelo
          <ShortcutLabel label="Ctrl N" />
        </button>
      ),
    });

    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

  useEffect(() => {
    setLoading(true);
    loadModelos(1)
      .catch((reason) => {
        toast.error(
          reason instanceof Error ? reason.message : 'Erro ao buscar dados.'
        );
      })
      .finally(() => {
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, objetivo, publicado, persona?.nutricionistaId]);

  const handleOpenShortcuts = useCallback(() => {
    openModal(
      <FormsNewPlan
        onClose={() => {
          closeModal();
        }}
        onCreated={(modelo) => {
          setModelos((current) => [modelo, ...current]);
        }}
      />
    );
  }, [openModal, closeModal]);

  useKeyboardShortcut('n', handleOpenShortcuts);

  const totalUsos = useMemo(
    () => modelos.reduce((sum, modelo) => sum + modelo.usos, 0),
    [modelos]
  );
  const publicados = useMemo(
    () => modelos.filter((modelo) => modelo.publicado).length,
    [modelos]
  );
  const maisUsado = useMemo(
    () => [...modelos].sort((a, b) => b.usos - a.usos)[0],
    [modelos]
  );

  function openEdit(modelo: PlanoModeloRecord) {
    openModal(
      <FormsNewPlan
        data={modelo}
        onClose={() => {
          closeModal();
        }}
        onCreated={(updated) => {
          setModelos((current) =>
            current.map((item) => (item.id === updated.id ? updated : item))
          );
        }}
      />,
      'default'
    );
  }

  async function duplicateModelo(modelo: PlanoModeloRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta cópia altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ modelo: PlanoModeloRecord }>(
        `/plan-templates/${modelo.id}/duplicate`,
        { method: 'POST' }
      );
      setModelos((current) => [response.modelo, ...current]);
      setPagination((current) => ({
        ...current,
        totalItems: current.totalItems + 1,
      }));
      toast.success(`Cópia de "${modelo.nome}" criada como rascunho.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao duplicar modelo.');
    }
  }

  async function removeModelo(modelo: PlanoModeloRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta exclusão altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      await apiRequest<{ status: string }>(`/plan-templates/${modelo.id}`, {
        method: 'DELETE',
      });
      setModelos((current) => current.filter((item) => item.id !== modelo.id));
      closeModal();
      toast.success(`Modelo "${modelo.nome}" removido. Planos de paciente copiados dele não são apagados.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao remover modelo.');
    }
  }

  function openApply(modelo: PlanoModeloRecord) {
    openModal(
      <ModalApplyModel
        modelo={modelo}
        onApplied={(pacienteId) => {
          closeModal();
          toast.success(`Modelo "${modelo.nome}" aplicado.`);
          router.push(`/app/paciente?id=${pacienteId}`);
        }}
        onCancel={() => closeModal()}
      />,
      'default'
    );
  }

  function openDetail(modelo: PlanoModeloRecord) {
    openModal(
      <ModalModelDetail
        modelo={modelo}
        podeGerenciar={podeGerenciar(modelo)}
        onEdit={() => openEdit(modelo)}
        onDuplicate={() => {
          closeModal();
          duplicateModelo(modelo);
        }}
        onApply={() => openApply(modelo)}
        onClose={() => closeModal()}
      />,
      'default'
    );
  }

  return (
    <div className="min-h-screen">
      <main className="main">
        <div className="content">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
                PLANOS ALIMENTARES
              </div>
              <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
                Modelos de plano alimentar
              </h1>
              <p className="mt-1 max-w-[650px] text-[12px] leading-5 text-[var(--muted)]">
                Modelos compartilhados entre todos os nutricionistas. Para
                personalizar um modelo para um paciente, duplique-o ou use-o
                direto na ficha do paciente — o plano do paciente é uma cópia
                e não muda quando o modelo muda.
              </p>
            </div>
          </div>

          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <Utensils size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">Modelos cadastrados</div>
                <div className="mt-1 text-[24px] font-bold">{pagination.totalItems}</div>
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue-text)]">
                <Target size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">Publicados</div>
                <div className="mt-1 text-[24px] font-bold">{publicados}</div>
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)]">
                <Users size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">Planos aplicados</div>
                <div className="mt-1 text-[24px] font-bold">{totalUsos}</div>
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--panel-soft)] text-[var(--green-text)]">
                <Flame size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-[var(--muted)]">Mais usado</div>
                <div
                  className="mt-1 truncate text-[16px] font-bold"
                  title={maisUsado ? maisUsado.nome : undefined}
                >
                  {maisUsado ? maisUsado.nome : '—'}
                </div>
              </div>
            </div>
          </div>

          <section className="panel overflow-hidden">
            <div className="border-b border-[var(--line)] p-4 sm:p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="section-title">Modelos cadastrados</h2>
                  <p className="section-subtitle">
                    {pagination.totalItems} modelos · valores por dia
                  </p>
                </div>
                <label className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[var(--muted)] sm:w-[280px]">
                  <Search size={15} />
                  <input
                    aria-label="Buscar modelo"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar modelo..."
                    className="w-full bg-transparent text-[12px] outline-none placeholder:text-[var(--muted)]"
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                  <Filter size={13} />
                  Filtros:
                </span>
                <select
                  value={objetivo}
                  onChange={(e) => setObjetivo(e.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none"
                >
                  <option>Todos os objetivos</option>
                  {OBJETIVOS_PLANO_MODELO.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
                <select
                  value={publicado}
                  onChange={(e) => setPublicado(e.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none"
                >
                  <option>Todos os status</option>
                  <option>Publicado</option>
                  <option>Rascunho</option>
                </select>
                {(query ||
                  objetivo !== 'Todos os objetivos' ||
                  publicado !== 'Todos os status') && (
                  <button
                    onClick={() => {
                      setQuery('');
                      setObjetivo('Todos os objetivos');
                      setPublicado('Todos os status');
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
                    <th className="px-5 py-3">Modelo</th>
                    <th className="px-4 py-3">Objetivo</th>
                    <th className="px-4 py-3">Energia</th>
                    <th className="px-4 py-3">Refeições</th>
                    <th className="px-4 py-3">Usos</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-[12px] text-[var(--muted)]">
                        Carregando modelos…
                      </td>
                    </tr>
                  ) : (
                    modelos.map((modelo) => (
                      <tr key={modelo.id} className="group hover:bg-[var(--panel-soft)]">
                        <td className="px-5 py-3.5">
                          <button
                            className="text-left"
                            onClick={() => openDetail(modelo)}
                          >
                            <span className="block text-[12px] font-semibold text-[var(--ink)] group-hover:text-[var(--green-text)]">
                              {modelo.nome}
                            </span>
                            <span className="mt-1 block max-w-[280px] truncate text-[10px] text-[var(--muted)]">
                              {modelo.descricao ?? modelo.categoria ?? '—'}
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                          {modelo.objetivo ?? '—'}
                        </td>
                        <td className="px-4 py-3.5 text-[12px] font-semibold text-[var(--ink-soft)]">
                          <div className="flex items-center gap-1.5">
                            <Flame size={14} className="text-[var(--amber-text)]" />
                            {Math.round(modelo.totais.energiaKcal)}
                            <span className="text-[10px] font-normal text-[var(--muted)]">
                              kcal
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                          {modelo.refeicoes.length}
                        </td>
                        <td className="px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                          {modelo.usos}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`pill ${modelo.publicado ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : 'bg-[var(--panel-soft)] text-[var(--muted)]'}`}
                          >
                            {modelo.publicado ? 'Publicado' : 'Rascunho'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex gap-1">
                            <button
                              aria-label={`Ver ${modelo.nome}`}
                              title="Ver detalhes"
                              onClick={() => openDetail(modelo)}
                              className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              aria-label={`Duplicar ${modelo.nome}`}
                              title="Duplicar"
                              onClick={() => duplicateModelo(modelo)}
                              className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                            >
                              <Copy size={14} />
                            </button>
                            {podeGerenciar(modelo) && (
                              <>
                                <button
                                  aria-label={`Editar ${modelo.nome}`}
                                  onClick={() => openEdit(modelo)}
                                  className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--green-text)]"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  aria-label={`Remover ${modelo.nome}`}
                                  onClick={() =>
                                    openModal(
                                      <ModalDelete
                                        title="Remover modelo"
                                        description={`Tem certeza que deseja remover "${modelo.nome}"? Os planos de paciente copiados dele não são apagados.`}
                                        onConfirm={() => removeModelo(modelo)}
                                        onCancel={() => closeModal()}
                                      />
                                    )
                                  }
                                  className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--red-text)]"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              {!loading && modelos.length === 0 && (
                <div className="px-6 py-12 text-center">
                  <Search size={22} className="mx-auto mb-3 text-[var(--muted)]" />
                  <p className="text-[13px] font-semibold text-[var(--ink)]">
                    Nenhum modelo encontrado
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    Ajuste a busca ou crie um novo modelo.
                  </p>
                </div>
              )}
            </div>
            <TablePagination
              pagination={pagination}
              onPageChange={(page) => loadModelos(page)}
            />
          </section>
        </div>
      </main>
    </div>
  );
}

function ModalModelDetail({
  modelo,
  podeGerenciar,
  onEdit,
  onDuplicate,
  onApply,
  onClose,
}: {
  modelo: PlanoModeloRecord;
  podeGerenciar: boolean;
  onEdit: () => void;
  onDuplicate: () => void;
  onApply: () => void;
  onClose: () => void;
}) {
  return (
    <div className="w-full min-w-[400px] max-w-[640px] px-4">
      <div className="flex items-start justify-between">
        <div>
          <span
            className={`pill ${modelo.publicado ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : 'bg-[var(--panel-soft)] text-[var(--muted)]'}`}
          >
            {modelo.publicado ? 'Publicado' : 'Rascunho'}
          </span>
          <h2 className="mt-3 text-[18px] font-bold text-[var(--ink)]">{modelo.nome}</h2>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {modelo.descricao ?? '—'}
          </p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {modelo.objetivo ?? '—'}
            {modelo.categoria ? ` · ${modelo.categoria}` : ''}
            {modelo.restricoes.length > 0
              ? ` · Restrições: ${modelo.restricoes.join(', ')}`
              : ''}
            {` · Usado em ${modelo.usos} ${modelo.usos === 1 ? 'plano' : 'planos'}`}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: 'Energia', value: `${Math.round(modelo.totais.energiaKcal)} kcal` },
          { label: 'Proteínas', value: `${modelo.totais.proteinaG.toFixed(1)} g` },
          { label: 'Carboidratos', value: `${modelo.totais.carboidratoG.toFixed(1)} g` },
          { label: 'Gorduras', value: `${modelo.totais.lipidiosG.toFixed(1)} g` },
        ].map((item) => (
          <div key={item.label} className="rounded-xl bg-[var(--panel-soft)] p-3">
            <div className="text-[10px] text-[var(--muted)]">{item.label}</div>
            <div className="mt-1 text-[13px] font-bold text-[var(--ink)]">{item.value}</div>
          </div>
        ))}
      </div>
      {modelo.metaKcal !== null && (
        <p className="mt-2 text-[11px] text-[var(--ink-soft)]">
          Meta: {modelo.metaKcal} kcal · desvio{' '}
          {Math.round(modelo.totais.energiaKcal - modelo.metaKcal)} kcal
        </p>
      )}

      <div className="mt-4">
        <h3 className="mb-2 text-[11px] font-bold text-[var(--ink)]">Refeições</h3>
        {modelo.refeicoes.map((refeicao) => (
          <div
            key={refeicao.id}
            className="border-b border-[var(--line)] py-3 last:border-0"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12px] font-semibold text-[var(--ink)]">
                {CATEGORIA_LABELS[refeicao.categoria] ?? refeicao.categoria} ·{' '}
                {refeicao.nome}
              </span>
              <span className="text-[11px] text-[var(--ink-soft)]">
                {refeicao.horario ?? ''}
                {refeicao.energiaKcal !== null
                  ? ` · ${Math.round(refeicao.energiaKcal)} kcal`
                  : ''}
              </span>
            </div>
            <ul className="mt-1 space-y-1">
              {refeicao.itens.map((item) => (
                <li
                  key={item.id}
                  className="flex justify-between text-[11px] text-[var(--ink-soft)]"
                >
                  <span>{item.alimentoNome}</span>
                  <span>
                    {item.gramas} g
                    {item.energiaKcal !== null
                      ? ` · ${Math.round(item.energiaKcal)} kcal`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>
          Fechar
        </button>
        <button className="btn-secondary" onClick={onDuplicate}>
          <Copy size={14} />
          Duplicar
        </button>
        {podeGerenciar && (
          <button className="btn-secondary" onClick={onEdit}>
            <Pencil size={14} />
            Editar
          </button>
        )}
        <button className="btn-primary" onClick={onApply}>
          Usar modelo
        </button>
      </div>
    </div>
  );
}

function ModalApplyModel({
  modelo,
  onApplied,
  onCancel,
}: {
  modelo: PlanoModeloRecord;
  onApplied: (pacienteId: string) => void;
  onCancel: () => void;
}) {
  const [busca, setBusca] = useState('');
  const [pacientes, setPacientes] = useState<PatientRecord[]>([]);
  const [selecionado, setSelecionado] = useState<PatientRecord | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (busca.trim().length < 2) {
      setPacientes([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<{ pacientes: PatientPage }>(
        `/patients?q=${encodeURIComponent(busca)}&pageSize=5`
      )
        .then((response) => setPacientes(response.pacientes.items))
        .catch(() => setPacientes([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [busca]);

  async function apply() {
    if (!selecionado) return;
    if (
      !(await confirmarAcaoEmPersona(
        "Esta aplicação altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    setSaving(true);
    try {
      await apiRequest<{ plano: { planoId: string; nome: string } }>(
        `/plan-templates/${modelo.id}/aplicar`,
        { method: 'POST', data: { pacienteId: selecionado.id } }
      );
      onApplied(selecionado.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao aplicar modelo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex w-full min-w-[400px] flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold">Usar modelo</h2>
        <p className="mt-1 text-xs leading-5 text-[var(--ink-soft)]">
          Uma cópia de <strong>“{modelo.nome}”</strong> será criada como plano
          do paciente. O plano do paciente é independente do modelo a partir
          daí.
        </p>
      </div>
      <label className="block">
        <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
          Paciente
        </span>
        <span className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[var(--muted)]">
          <Search size={15} />
          <input
            aria-label="Buscar paciente"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar paciente..."
            className="w-full bg-transparent text-[12px] outline-none placeholder:text-[var(--muted)]"
          />
        </span>
      </label>
      {pacientes.length > 0 && (
        <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
          {pacientes.map((paciente) => (
            <li key={paciente.id}>
              <button
                type="button"
                onClick={() => {
                  setSelecionado(paciente);
                  setBusca(paciente.nome);
                  setPacientes([]);
                }}
                className="w-full px-3 py-2 text-left text-[12px] text-[var(--ink)] hover:bg-[var(--panel-soft)]"
              >
                {paciente.nome}
              </button>
            </li>
          ))}
        </ul>
      )}
      {selecionado && (
        <p className="text-[11px] text-[var(--ink-soft)]">
          Paciente: <strong>{selecionado.nome}</strong>
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button
          className="btn-primary"
          onClick={apply}
          disabled={!selecionado || saving}
        >
          Aplicar modelo
        </button>
      </div>
    </div>
  );
}
