import { Check, Plus, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CATEGORIA_REFEICAO,
  CATEGORIAS_PLANO_MODELO,
  OBJETIVOS_PLANO_MODELO,
  nutrientesParaGramas,
  somarNutrientes,
  type FoodPage,
  type FoodRecord,
  type MealListData,
  type MealListPage,
  type PlanoModeloCreateInput,
  type PlanoModeloRecord,
} from "@salgaapp/shared";
import { apiRequest } from "../../lib/api";
import { confirmarAcaoEmPersona } from "../../lib/persona";
import { InputNumber, InputSelect, InputText } from "../ui/input";
import { SeletorMedidaCaseira } from "../medidas/medidas-caseiras";

type CategoriaRefeicao = (typeof CATEGORIA_REFEICAO)[number];

const CATEGORIA_LABELS: Record<CategoriaRefeicao, string> = {
  cafe_da_manha: "Café da manhã",
  lanche: "Lanche",
  almoco: "Almoço",
  jantar: "Jantar",
  ceia: "Ceia",
  outro: "Outro",
};

type ItemEditor = {
  key: string;
  alimentoId: string | null;
  alimentoNome: string;
  alimento?: FoodRecord;
  gramas: number;
  medidaId: string | null;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  ordem: number;
};

type Macros = {
  energiaKcal: number | null;
  proteinaG: number | null;
  lipidiosG: number | null;
  carboidratoG: number | null;
  fibraG: number | null;
  sodioMg: number | null;
};

type RefeicaoEditor = {
  key: string;
  origem: "receita" | "livre";
  refeicaoId: string | null;
  /** Receita escolhida (macros para exibir). */
  receita?: MealListData;
  /** Macros do snapshot (edição de modelo existente). */
  macrosSnapshot?: Macros;
  nome: string;
  descricao: string;
  tipo: "preparada" | "composta";
  categoria: CategoriaRefeicao;
  horario: string;
  ordem: number;
  itens: ItemEditor[];
};

type FormsNewPlanProps = {
  data?: PlanoModeloRecord;
  onClose: () => void;
  onCreated?: (modelo: PlanoModeloRecord) => void;
};

let keyCounter = 0;
function nextKey() {
  keyCounter += 1;
  return `key-${Date.now()}-${keyCounter}`;
}

function blankRefeicao(ordem: number): RefeicaoEditor {
  return {
    key: nextKey(),
    origem: "livre",
    refeicaoId: null,
    nome: "",
    descricao: "",
    tipo: "composta",
    categoria: "almoco",
    horario: "",
    ordem,
    itens: [],
  };
}

function macrosOf(meal: RefeicaoEditor): Macros {
  if (meal.origem === "receita") {
    if (meal.receita) {
      return {
        energiaKcal: meal.receita.energiaKcal,
        proteinaG: meal.receita.proteinaG,
        lipidiosG: meal.receita.lipidiosG,
        carboidratoG: meal.receita.carboidratoG,
        fibraG: meal.receita.fibraG,
        sodioMg: meal.receita.sodioMg,
      };
    }
    return (
      meal.macrosSnapshot ?? {
        energiaKcal: null,
        proteinaG: null,
        lipidiosG: null,
        carboidratoG: null,
        fibraG: null,
        sodioMg: null,
      }
    );
  }
  const nutrientes = meal.itens.map((item) =>
    item.alimento
      ? nutrientesParaGramas(
          {
            energiaKcal: item.alimento.energiaKcal,
            proteinaG: item.alimento.proteinaG,
            lipidiosG: item.alimento.lipidiosG,
            carboidratoG: item.alimento.carboidratoG,
            fibraG: item.alimento.fibraG,
            sodioMg: item.alimento.sodioMg,
          },
          item.alimento.porcaoReferencia ?? 100,
          item.gramas
        )
      : {
          energiaKcal: null,
          proteinaG: null,
          lipidiosG: null,
          carboidratoG: null,
          fibraG: null,
          sodioMg: null,
        }
  );
  return somarNutrientes(nutrientes);
}

export function FormsNewPlan({ data, onClose, onCreated }: FormsNewPlanProps) {
  const isEditing = data !== null && data !== undefined;
  const [nome, setNome] = useState(data?.nome ?? "");
  const [descricao, setDescricao] = useState(data?.descricao ?? "");
  const [objetivo, setObjetivo] = useState(
    data?.objetivo ?? OBJETIVOS_PLANO_MODELO[0]
  );
  const [categoria, setCategoria] = useState(
    data?.categoria ?? CATEGORIAS_PLANO_MODELO[0]
  );
  const [metaKcal, setMetaKcal] = useState<number | undefined>(
    data?.metaKcal ?? undefined
  );
  const [publicado, setPublicado] = useState(data?.publicado ?? false);
  const [restricoes, setRestricoes] = useState((data?.restricoes ?? []).join(", "));
  const [refeicoes, setRefeicoes] = useState<RefeicaoEditor[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) {
      setRefeicoes([blankRefeicao(0)]);
      return;
    }
    const editors: RefeicaoEditor[] = data.refeicoes.map((refeicao, index) => {
      const base = {
        key: nextKey(),
        refeicaoId: refeicao.refeicaoId,
        nome: refeicao.nome,
        descricao: refeicao.descricao ?? "",
        tipo: (refeicao.tipo === "preparada" ? "preparada" : "composta") as
          | "preparada"
          | "composta",
        categoria: (CATEGORIA_REFEICAO as readonly string[]).includes(
          refeicao.categoria
        )
          ? (refeicao.categoria as CategoriaRefeicao)
          : "outro",
        horario: refeicao.horario ?? "",
        ordem: refeicao.ordem ?? index,
        macrosSnapshot: {
          energiaKcal: refeicao.energiaKcal,
          proteinaG: refeicao.proteinaG,
          lipidiosG: refeicao.lipidiosG,
          carboidratoG: refeicao.carboidratoG,
          fibraG: refeicao.fibraG,
          sodioMg: refeicao.sodioMg,
        },
      };
      if (refeicao.refeicaoId) {
        return { ...base, origem: "receita" as const, itens: [] };
      }
      return {
        ...base,
        origem: "livre" as const,
        itens: refeicao.itens.map((item, itemIndex) => ({
          key: nextKey(),
          alimentoId: item.alimentoId,
          alimentoNome: item.alimentoNome,
          gramas: item.gramas,
          medidaId: item.medidaId,
          medidaDescricao: item.medidaDescricao,
          quantidadeMedida: item.quantidadeMedida,
          ordem: item.ordem ?? itemIndex,
        })),
      };
    });
    setRefeicoes(editors.length > 0 ? editors : [blankRefeicao(0)]);

    // Refeições livres: busca os alimentos atuais para recalcular ao editar gramas.
    const ids = editors.flatMap((editor) =>
      editor.itens
        .map((item) => item.alimentoId)
        .filter((id): id is string => id !== null)
    );
    if (ids.length > 0) {
      apiRequest<FoodRecord[]>(`/foods?ids=${[...new Set(ids)].join(",")}`)
        .then((alimentos) => {
          const porId = new Map(alimentos.map((alimento) => [alimento.id, alimento]));
          setRefeicoes((current) =>
            current.map((editor) => ({
              ...editor,
              itens: editor.itens.map((item) => ({
                ...item,
                alimento: item.alimentoId ? porId.get(item.alimentoId) : undefined,
              })),
            }))
          );
        })
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const totais = useMemo(() => {
    return somarNutrientes(refeicoes.map((refeicao) => macrosOf(refeicao)));
  }, [refeicoes]);

  function updateRefeicao(key: string, patch: Partial<RefeicaoEditor>) {
    setRefeicoes((current) =>
      current.map((refeicao) =>
        refeicao.key === key ? { ...refeicao, ...patch } : refeicao
      )
    );
  }

  function addRefeicao() {
    setRefeicoes((current) => [...current, blankRefeicao(current.length)]);
  }

  function removeRefeicao(key: string) {
    setRefeicoes((current) => current.filter((refeicao) => refeicao.key !== key));
  }

  function addItem(refeicaoKey: string, alimento: FoodRecord) {
    setRefeicoes((current) =>
      current.map((refeicao) => {
        if (refeicao.key !== refeicaoKey) return refeicao;
        return {
          ...refeicao,
          itens: [
            ...refeicao.itens,
            {
              key: nextKey(),
              alimentoId: alimento.id,
              alimentoNome: alimento.nome,
              alimento,
              gramas: 100,
              medidaId: null,
              medidaDescricao: null,
              quantidadeMedida: null,
              ordem: refeicao.itens.length,
            },
          ],
        };
      })
    );
  }

  function updateItem(
    refeicaoKey: string,
    itemKey: string,
    patch: Partial<ItemEditor>
  ) {
    setRefeicoes((current) =>
      current.map((refeicao) => {
        if (refeicao.key !== refeicaoKey) return refeicao;
        return {
          ...refeicao,
          itens: refeicao.itens.map((item) =>
            item.key === itemKey ? { ...item, ...patch } : item
          ),
        };
      })
    );
  }

  function removeItem(refeicaoKey: string, itemKey: string) {
    setRefeicoes((current) =>
      current.map((refeicao) => {
        if (refeicao.key !== refeicaoKey) return refeicao;
        return {
          ...refeicao,
          itens: refeicao.itens.filter((item) => item.key !== itemKey),
        };
      })
    );
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!nome.trim()) {
      toast.error("Informe o nome do modelo.");
      return;
    }
    if (refeicoes.length === 0) {
      toast.error("O modelo precisa de ao menos uma refeição.");
      return;
    }
    for (const refeicao of refeicoes) {
      if (refeicao.origem === "receita" && !refeicao.refeicaoId) {
        toast.error("Escolha uma receita para cada refeição de receita.");
        return;
      }
      if (refeicao.origem === "livre") {
        if (!refeicao.nome.trim()) {
          toast.error("Informe o nome de cada refeição livre.");
          return;
        }
        if (refeicao.itens.length === 0) {
          toast.error(`A refeição "${refeicao.nome}" precisa de ao menos um item.`);
          return;
        }
      }
    }

    const payload: PlanoModeloCreateInput = {
      nome: nome.trim(),
      descricao: descricao.trim() || null,
      objetivo: objetivo || null,
      categoria: categoria || null,
      metaKcal: metaKcal ?? null,
      publicado,
      restricoes: restricoes
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      refeicoes: refeicoes.map((refeicao, index) => {
        const base = {
          nome:
            refeicao.origem === "receita"
              ? (refeicao.receita?.nome ?? refeicao.nome)
              : refeicao.nome.trim(),
          descricao: refeicao.descricao.trim() || null,
          tipo: refeicao.tipo,
          categoria: refeicao.categoria,
          horario: refeicao.horario.trim() || null,
          ordem: index,
        };
        if (refeicao.origem === "receita") {
          return { ...base, refeicaoId: refeicao.refeicaoId };
        }
        return {
          ...base,
          porcaoGramas: refeicao.itens.reduce(
            (total, item) => total + item.gramas,
            0
          ),
          itens: refeicao.itens.map((item, itemIndex) => ({
            alimentoId: item.alimentoId,
            alimentoNome: item.alimentoNome,
            gramas: item.gramas,
            medidaId: item.medidaId,
            medidaDescricao: item.medidaDescricao,
            quantidadeMedida: item.quantidadeMedida,
            ordem: itemIndex,
          })),
        };
      }),
    };

    setSaving(true);
    try {
      if (
        !(await confirmarAcaoEmPersona(
          isEditing
            ? "Esta alteração muda os dados desse nutricionista"
            : "Este modelo altera os dados desse nutricionista",
        ))
      ) {
        return;
      }
      const response = isEditing
        ? await apiRequest<{ modelo: PlanoModeloRecord }>(
            `/plan-templates/${data!.id}`,
            { method: "PATCH", data: payload }
          )
        : await apiRequest<{ modelo: PlanoModeloRecord }>("/plan-templates", {
            method: "POST",
            data: payload,
          });
      onCreated?.(response.modelo);
      toast.success(
        isEditing ? "Modelo atualizado com sucesso." : "Modelo criado com sucesso."
      );
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao salvar modelo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="my-auto w-full max-w-[720px] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
    >
      <div className="mb-5 flex items-start justify-between">
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[var(--muted)]">
            PLANOS ALIMENTARES
          </div>
          <h2 className="text-[20px] font-bold text-[var(--ink)]">
            {isEditing ? "Editar modelo" : "Novo modelo de plano"}
          </h2>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            Modelos são compartilhados entre todos os nutricionistas. Ao
            salvar, o conteúdo das receitas é copiado para o modelo — editar
            ou apagar a receita depois não quebra os planos.
          </p>
        </div>
      </div>

      <form onSubmit={save} className="space-y-4">
        <InputText
          label="Nome do modelo"
          required
          autoFocus
          value={nome}
          onChange={setNome}
          placeholder="Ex.: Emagrecimento — rotina prática"
        />
        <InputText
          label="Descrição"
          value={descricao}
          onChange={setDescricao}
          placeholder="Para quem é este modelo e como usá-lo"
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <InputSelect
            label="Objetivo"
            value={objetivo}
            onChange={setObjetivo}
            options={OBJETIVOS_PLANO_MODELO.map((item) => ({
              value: item,
              label: item,
            }))}
          />
          <InputSelect
            label="Categoria"
            value={categoria}
            onChange={setCategoria}
            options={CATEGORIAS_PLANO_MODELO.map((item) => ({
              value: item,
              label: item,
            }))}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <InputNumber
            label="Meta de calorias (opcional)"
            value={metaKcal ?? 0}
            onChange={(value) => setMetaKcal(value || undefined)}
            placeholder="1800"
            step={10}
            unit="kcal"
          />
          <InputText
            label="Restrições (separadas por vírgula)"
            value={restricoes}
            onChange={setRestricoes}
            placeholder="Ex.: sem lactose, sem glúten"
          />
        </div>
        <label className="flex items-center gap-2 text-[12px] text-[var(--ink-soft)]">
          <input
            type="checkbox"
            checked={publicado}
            onChange={(e) => setPublicado(e.target.checked)}
          />
          Publicado (visível para todos os nutricionistas)
        </label>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--ink-soft)]">
              Refeições do modelo
            </span>
            <button type="button" onClick={addRefeicao} className="btn-secondary">
              <Plus size={14} />
              Adicionar refeição
            </button>
          </div>

          <div className="space-y-3">
            {refeicoes.map((refeicao) => {
              const macros = macrosOf(refeicao);
              return (
                <RefeicaoEditorCard
                  key={refeicao.key}
                  refeicao={refeicao}
                  macros={macros}
                  onChange={(patch) => updateRefeicao(refeicao.key, patch)}
                  onRemove={() => removeRefeicao(refeicao.key)}
                  onAddItem={(alimento) => addItem(refeicao.key, alimento)}
                  onUpdateItem={(itemKey, patch) =>
                    updateItem(refeicao.key, itemKey, patch)
                  }
                  onRemoveItem={(itemKey) => removeItem(refeicao.key, itemKey)}
                />
              );
            })}
          </div>
        </div>

        <div className="rounded-xl bg-[var(--panel-soft)] p-3">
          <div className="text-[11px] font-semibold text-[var(--ink-soft)]">
            Total do modelo
          </div>
          <div className="mt-1 text-[12px] text-[var(--ink-soft)]">
            {Math.round(totais.energiaKcal)} kcal · {totais.proteinaG.toFixed(1)} g
            proteína · {totais.carboidratoG.toFixed(1)} g carboidrato ·{" "}
            {totais.lipidiosG.toFixed(1)} g gordura
            {metaKcal ? ` · meta ${metaKcal} kcal` : ""}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--line)] pt-4">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            <Check size={14} />
            {isEditing ? "Salvar alterações" : "Criar modelo"}
          </button>
        </div>
      </form>
    </div>
  );
}

function RefeicaoEditorCard({
  refeicao,
  macros,
  onChange,
  onRemove,
  onAddItem,
  onUpdateItem,
  onRemoveItem,
}: {
  refeicao: RefeicaoEditor;
  macros: Macros;
  onChange: (patch: Partial<RefeicaoEditor>) => void;
  onRemove: () => void;
  onAddItem: (alimento: FoodRecord) => void;
  onUpdateItem: (itemKey: string, patch: Partial<ItemEditor>) => void;
  onRemoveItem: (itemKey: string) => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              onChange({ origem: "receita", refeicaoId: null, receita: undefined })
            }
            className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold ${refeicao.origem === "receita" ? "bg-[var(--green)] text-[var(--on-green)]" : "bg-[var(--panel-soft)] text-[var(--ink-soft)]"}`}
          >
            Receita existente
          </button>
          <button
            type="button"
            onClick={() => onChange({ origem: "livre", refeicaoId: null })}
            className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold ${refeicao.origem === "livre" ? "bg-[var(--green)] text-[var(--on-green)]" : "bg-[var(--panel-soft)] text-[var(--ink-soft)]"}`}
          >
            Refeição livre
          </button>
        </div>
        <button
          type="button"
          aria-label="Remover refeição"
          onClick={onRemove}
          className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--red-text)]"
        >
          <Trash2 size={14} />
        </button>
      </div>

      {refeicao.origem === "receita" ? (
        <div className="mt-3">
          <RecipePicker
            selected={refeicao.receita}
            selectedName={refeicao.nome}
            onSelect={(receita) =>
              onChange({
                refeicaoId: receita.id,
                receita,
                nome: receita.nome,
                tipo: receita.tipo,
                // Trocar a receita não apaga a observação já digitada:
                // ela continua visível no campo para ajustar o
                // desencontro. Só quando o campo está vazio a descrição
                // da receita entra como anotação inicial.
                descricao: refeicao.descricao.trim()
                  ? refeicao.descricao
                  : (receita.descricao ?? ""),
              })
            }
            onClear={() =>
              onChange({ receita: undefined, refeicaoId: null, nome: "" })
            }
          />
          {refeicao.refeicaoId && (
            <p className="mt-2 text-[11px] text-[var(--muted)]">
              Ao salvar, o conteúdo atual da receita é copiado para o modelo.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <InputText
              label="Nome da refeição"
              value={refeicao.nome}
              onChange={(value) => onChange({ nome: value })}
              placeholder="Ex.: Café da manhã"
            />
            <InputSelect
              label="Categoria"
              value={refeicao.categoria}
              onChange={(value) => onChange({ categoria: value as CategoriaRefeicao })}
              options={CATEGORIA_REFEICAO.map((item) => ({
                value: item,
                label: CATEGORIA_LABELS[item],
              }))}
            />
            <InputText
              label="Horário (opcional)"
              value={refeicao.horario}
              onChange={(value) => onChange({ horario: value })}
              placeholder="07:00"
            />
          </div>
          <FoodPicker onAdd={onAddItem} />
          {refeicao.itens.length > 0 && (
            <ul className="divide-y divide-[var(--line)]">
              {refeicao.itens.map((item) => {
                const kcal = item.alimento
                  ? nutrientesParaGramas(
                      {
                        energiaKcal: item.alimento.energiaKcal,
                        proteinaG: item.alimento.proteinaG,
                        lipidiosG: item.alimento.lipidiosG,
                        carboidratoG: item.alimento.carboidratoG,
                        fibraG: item.alimento.fibraG,
                        sodioMg: item.alimento.sodioMg,
                      },
                      item.alimento.porcaoReferencia ?? 100,
                      item.gramas
                    ).energiaKcal
                  : null;
                return (
                  <li key={item.key} className="py-2 text-[12px]">
                    <div className="flex items-center gap-2">
                    <span className="flex-1 text-[var(--ink)]">{item.alimentoNome}</span>
                    <input
                      aria-label={`Gramas de ${item.alimentoNome}`}
                      type="number"
                      min={1}
                      step={1}
                      value={item.gramas}
                      onChange={(e) =>
                        // Gramas direto: sai do modo medida caseira.
                        onUpdateItem(item.key, {
                          gramas: Number(e.target.value) || 0,
                          medidaId: null,
                          medidaDescricao: null,
                          quantidadeMedida: null,
                        })
                      }
                      className="w-[70px] rounded-lg border border-[var(--line)] px-2 py-1.5 text-[12px] outline-none"
                    />
                    <span className="w-[36px] text-[11px] text-[var(--muted)]">g</span>
                    <span className="w-[70px] text-right text-[11px] text-[var(--ink-soft)]">
                      {kcal === null ? "—" : `${Math.round(kcal)} kcal`}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remover ${item.alimentoNome}`}
                      onClick={() => onRemoveItem(item.key)}
                      className="rounded-lg p-1 text-[var(--muted)] hover:text-[var(--red-text)]"
                    >
                      <X size={13} />
                    </button>
                    </div>
                    <SeletorMedidaCaseira
                      alimentoId={item.alimentoId}
                      alimentoNome={item.alimentoNome}
                      medidaId={item.medidaId}
                      medidaDescricao={item.medidaDescricao}
                      quantidadeMedida={item.quantidadeMedida}
                      gramasAtuais={item.gramas}
                      onChange={(selecao) =>
                        onUpdateItem(item.key, {
                          medidaId: selecao.medidaId,
                          medidaDescricao: selecao.medidaDescricao,
                          quantidadeMedida: selecao.quantidadeMedida,
                          ...(selecao.gramas !== null
                            ? { gramas: selecao.gramas }
                            : {}),
                        })
                      }
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Observação da refeição: campo `descricao` gravado no modelo,
          copiado ao aplicar no paciente e impresso no PDF. Fica fora do
          bloco receita/livre para continuar visível (e editável) ao
          trocar a origem ou a receita da refeição. */}
      <div className="mt-3">
        <InputText
          label="Observação da refeição (opcional, sai no PDF)"
          aria-label={`Observação de ${refeicao.nome || "refeição"}`}
          value={refeicao.descricao}
          onChange={(value) => onChange({ descricao: value })}
          placeholder="Ex.: montar o prato com metade de salada"
          maxLength={255}
        />
      </div>

      <p className="mt-3 text-[11px] text-[var(--ink-soft)]">
        {macros.energiaKcal === null
          ? "Sem valores nutricionais"
          : `${Math.round(macros.energiaKcal)} kcal · ${macros.proteinaG?.toFixed(1) ?? "—"} g proteína · ${macros.carboidratoG?.toFixed(1) ?? "—"} g carboidrato · ${macros.lipidiosG?.toFixed(1) ?? "—"} g gordura`}
      </p>
    </div>
  );
}

function RecipePicker({
  selected,
  selectedName,
  onSelect,
  onClear,
}: {
  selected?: MealListData;
  selectedName: string;
  onSelect: (receita: MealListData) => void;
  onClear: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<MealListData[]>([]);

  useEffect(() => {
    if (busca.trim().length < 2) {
      setResultados([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<{ refeicoes: MealListPage }>(
        `/meals?q=${encodeURIComponent(busca)}&pageSize=5`
      )
        .then((response) => setResultados(response.refeicoes.items))
        .catch(() => setResultados([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [busca]);

  return (
    <div>
      {selected ? (
        <div className="flex items-center justify-between rounded-lg bg-[var(--panel-soft)] px-3 py-2">
          <span className="text-[12px] font-semibold text-[var(--ink)]">
            {selected.nome}
            <span className="ml-2 text-[11px] font-normal text-[var(--muted)]">
              {Math.round(selected.energiaKcal ?? 0)} kcal · {selected.tipo}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setBusca("");
              setResultados([]);
              onClear();
            }}
            className="text-[11px] font-semibold text-[var(--green-text)]"
          >
            Trocar
          </button>
        </div>
      ) : (
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
            Buscar receita
          </span>
          <span className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[var(--muted)]">
            <Search size={15} />
            <input
              aria-label="Buscar receita"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder={selectedName || "Buscar receita..."}
              className="w-full bg-transparent text-[12px] outline-none placeholder:text-[var(--muted)]"
            />
          </span>
        </label>
      )}
      {!selected && resultados.length > 0 && (
        <ul className="mt-2 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
          {resultados.map((receita) => (
            <li key={receita.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(receita);
                  setBusca("");
                  setResultados([]);
                }}
                className="w-full px-3 py-2 text-left text-[12px] text-[var(--ink)] hover:bg-[var(--panel-soft)]"
              >
                {receita.nome}
                <span className="ml-2 text-[10px] text-[var(--muted)]">
                  {Math.round(receita.energiaKcal ?? 0)} kcal · {receita.tipo}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FoodPicker({ onAdd }: { onAdd: (alimento: FoodRecord) => void }) {
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<FoodRecord[]>([]);

  useEffect(() => {
    if (busca.trim().length < 2) {
      setResultados([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<FoodPage>(`/foods?q=${encodeURIComponent(busca)}&pageSize=5`)
        .then((response) => setResultados(response.items))
        .catch(() => setResultados([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [busca]);

  return (
    <div>
      <label className="block">
        <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
          Adicionar alimento
        </span>
        <span className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[var(--muted)]">
          <Search size={15} />
          <input
            aria-label="Buscar alimento"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar alimento..."
            className="w-full bg-transparent text-[12px] outline-none placeholder:text-[var(--muted)]"
          />
        </span>
      </label>
      {resultados.length > 0 && (
        <ul className="mt-2 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
          {resultados.map((alimento) => (
            <li key={alimento.id}>
              <button
                type="button"
                onClick={() => {
                  onAdd(alimento);
                  setBusca("");
                  setResultados([]);
                }}
                className="w-full px-3 py-2 text-left text-[12px] text-[var(--ink)] hover:bg-[var(--panel-soft)]"
              >
                {alimento.nome}
                <span className="ml-2 text-[10px] text-[var(--muted)]">
                  {alimento.energiaKcal} kcal / {alimento.porcaoReferencia} g
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
