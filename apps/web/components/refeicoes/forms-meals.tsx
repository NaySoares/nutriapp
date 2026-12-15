import { useCallback, useState, useEffect } from "react";
import { toast } from "sonner";
import { apiRequest } from "../../lib/api";
import { confirmarAcaoEmPersona } from "../../lib/persona";
import { Layers3, X, Utensils, Check, Plus, Calculator } from "lucide-react";
import { MealRecord, TypeMeal, TYPE_MEAL, MealUpdate, MealCreate, FoodRecord, ItemsMealListData, calculateMacronutrients, FoodPage, MealListData } from "@salgaapp/shared";
import { InputNumber, InputText, LabelInput } from "../ui/input";
import { useModalStore } from "../../stores/modal-store";
import { Autocomplete } from "../ui/autocomplete";
import { Button } from "../ui/button";
import { SeletorMedidaCaseira } from "../medidas/medidas-caseiras";

const NUTRIENTS_VALUES = [
  { key: 'energiaKcal', label: 'Energia (kcal)' },
  { key: 'proteinaG', label: 'Proteínas (g)' },
  { key: 'carboidratoG', label: 'Carboidratos (g)' },
  { key: 'lipidiosG', label: 'Gorduras (g)' },
  { key: 'fibraG', label: 'Fibras (g)' },
  { key: 'sodioMg', label: 'Sódio (mg)' },
] as const

type FormsNewMealProps = {
  data?: MealListData;
  onClose: () => void;
  onCreated?: (meal: MealRecord) => void;
};

const formBlank: Partial<MealCreate | MealUpdate> = {
  nome: '',
  descricao: '',
  tipo: TYPE_MEAL.COMPOSED,
  porcaoGramas: 100,
  energiaKcal: 0,
  proteinaG: 0,
  lipidiosG: 0,
  carboidratoG: 0,
  fibraG: 0,
  sodioMg: 0,
};

export function FormsNewMeal({data, onClose, onCreated }: FormsNewMealProps) {

  const [form, setForm] = useState<Partial<MealCreate | MealUpdate>>(formBlank);
  const [type, setType] = useState<TypeMeal>(TYPE_MEAL.COMPOSED);
  const [items, setItems] = useState<ItemsMealListData[]>([]);
  const [totals, setTotals] = useState({ kcal: 0, protein: 0, carbs: 0, fat: 0, fibers: 0, sodio: 0});
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);

  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);

  useEffect(() => {
    if (data) {
      setForm({
        nome: data.nome,
        descricao: data.descricao ?? '',
        tipo: data.tipo,
        porcaoGramas: data.porcaoGramas ?? 100,
        energiaKcal: data.energiaKcal ?? 0,
        proteinaG: data.proteinaG ?? 0,
        lipidiosG: data.lipidiosG ?? 0,
        carboidratoG: data.carboidratoG ?? 0,
        fibraG: data.fibraG ?? 0,
        sodioMg: data.sodioMg ?? 0,
      });
      setType(data.tipo);
      if (data.tipo === TYPE_MEAL.COMPOSED && data.itens) {
        setItems(data.itens);
      }
      setEditing(true);
    }
  }, [data]);

  useEffect(() => {
    if (type === TYPE_MEAL.COMPOSED) {
      const totals = calculateMacronutrients(items);

      setTotals({
        kcal: totals.energiaKcal ?? 0,
        protein: totals.proteinaG ?? 0,
        carbs: totals.carboidratoG ?? 0,
        fat: totals.lipidiosG ?? 0,
        fibers: totals.fibraG ?? 0,
        sodio: totals.sodioMg ?? 0,
      });
    }
  }, [items, type]);


  const fetchFoods = useCallback(
    async (query: string, signal: AbortSignal) => {
      const response = await apiRequest<FoodPage>(
        `/foods?q=${encodeURIComponent(query)}&page=1&pageSize=10`,
        { signal }
      );

      return response.items;
    },
    []
  );

  function convertFoodToMealItem(food: FoodRecord): ItemsMealListData {
    return {
      id: food.id,
      alimentoId: food.id,
      nome: food.nome,
      gramas: 100,
      medidaId: null,
      medidaDescricao: null,
      quantidadeMedida: null,
      ordem: items.length + 1,
      alimento: {
        porcaoReferencia: food.porcaoReferencia ?? 100,
        energiaKcal: food.energiaKcal ?? 0,
        proteinaG: food.proteinaG ?? 0,
        carboidratoG: food.carboidratoG ?? 0,
        lipidiosG: food.lipidiosG ?? 0,
        fibraG: food.fibraG ?? 0,
        sodioMg: food.sodioMg ?? 0,
      }
    }
  };

  const FoodSearchModal = ({ onAdd }: { onAdd: (food: FoodRecord) => void }) => {
    const closeModal = useModalStore((state) => state.closeModal);
    const [food, setFood] = useState<string>('');
    const [selectedFood, setSelectedFood] = useState<FoodRecord | null>(null);

    return (
      <div className="flex flex-col gap-2 relative w-full h-full rounded-xl bg-[var(--panel)]">
        <LabelInput label="Buscar alimentos">
          <Autocomplete<FoodRecord>
            value={food}
            onChange={setFood}
            onSelect={setSelectedFood}
            fetchSuggestions={fetchFoods}
            getOptionLabel={(food) => food.nome}
            getOptionValue={(food) => food.id}
            placeholder="Ex.: Abacaxi"
            minChars={3}
            debounce={300}
            required
          />
        </LabelInput>

        <div className="flex justify-end gap-2">
          <Button onClick={closeModal} variant="secondary">
            Cancelar
          </Button>
          <button
            type="button"
            onClick={() => {
              if (!selectedFood) {
                toast.error("Selecione um alimento antes de adicionar.");
                return;
              }

              onAdd(selectedFood);
              closeModal();
            }}
            className="btn-primary"
          >
            Adicionar
          </button>
        </div>
      </div>
    )
  };

  const updateItems = (id: string, data: Partial<ItemsMealListData>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...data } : item)));
  };

  function createItemPayload (alimentos: ItemsMealListData[]) {
    return alimentos.map((alimento, index) => ({
      // alimentoId (não o id do item): ao editar, item.id é o id do
      // ItemRefeicao gravado, não o do alimento.
      alimentoId: alimento.alimentoId,
      gramas: alimento.gramas ?? 0,
      nome: alimento.nome,
      medidaId: alimento.medidaId ?? null,
      medidaDescricao: alimento.medidaDescricao ?? null,
      quantidadeMedida: alimento.quantidadeMedida ?? null,
      ordem: index + 1,
    }))
  };

  const saveMeal = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;

    const payload = {
      ...form,
      tipo: type,
      itens: type === TYPE_MEAL.COMPOSED ? createItemPayload(items) : undefined,
    }

    setLoading(true);
    if (
      !(await confirmarAcaoEmPersona(
        editing
          ? "Esta alteração muda os dados desse nutricionista"
          : "Esta receita altera os dados desse nutricionista",
      ))
    ) {
      setLoading(false);
      return;
    }
    if(editing && data) {
      try {
        const response = await apiRequest<{ refeicoes?: MealRecord }>(`/meals/${data.id}`, { method: 'PATCH', data: payload });

        onCreated?.(response.refeicoes!);
        toast.success('Refeição atualizada com sucesso.');
        onClose();
        return;
      } catch (reason) {
        return toast.error(
          reason instanceof Error ? reason.message : 'Não foi possível atualizar a refeição.'
        );
      } finally {
        setLoading(false);
      }
    }

    try {
      const response = await apiRequest<{ refeicoes?: MealRecord }>('/meals', { method: 'POST', data: payload });

      onCreated?.(response.refeicoes!);
      toast.success('Refeição criada com sucesso.');
      onClose();
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : 'Não foi possível criar a refeição.'
      );
    } finally {
      setLoading(false);
    }
  };

  function FieldsForComposedMeal() {
    return (
      <div className="rounded-xl border border-[var(--line)] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-[12px] font-bold text-[var(--ink)]">
              Alimentos e quantidades
            </h3>
            <p className="mt-1 text-[10px] text-[var(--muted)]">
              Informe a quantidade em gramas ou por medida caseira para cada ingrediente.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openModal(
              <FoodSearchModal
                onAdd={(food) => {
                  if (items.some((item) => item.id === food.id)) {
                    toast.error("Este alimento já foi adicionado.");
                    return;
                  };

                  const item = convertFoodToMealItem(food);
                  setItems((current) => [...current, item]);
                }}
              />,
              'default',
              {
                title: "Busca de alimentos",
                width: "600px",
              }
            )}
            className="btn-secondary"
          >
            <Plus size={13} />
            Adicionar item
          </button>
        </div>
        <div className="space-y-2 border-t border-[var(--line)] pt-2">
          {items.map((item, index) => (
            <div key={index} className="rounded-lg border border-[var(--line)] p-2">
            <div className="grid grid-cols-[minmax(0,1fr)_100px_32px] items-center gap-2">
              <div className="flex flex-col">
                <div className="text-[11px] font-bold text-[var(--ink)]">
                  {item.nome}
                </div>
              </div>
              <label className="flex items-center gap-1 rounded-lg border border-[var(--line)] px-2">
                <input
                  aria-label="Quantidade em gramas"
                  type="number"
                  min="1"
                  step="1"
                  value={item.gramas ?? 0}
                  onChange={(e) =>
                    // Gramas digitados direto: sai do modo medida
                    // caseira para o snapshot não ficar inconsistente.
                    updateItems(item.id, {
                      gramas: parseInt(e.target.value) || 0,
                      medidaId: null,
                      medidaDescricao: null,
                      quantidadeMedida: null,
                    })
                  }
                  className="w-full py-2.5 text-[11px] outline-none"
                />
                <span className="text-[10px] text-[var(--muted)]">g</span>
              </label>
              <button
                type="button"
                aria-label="Remover ingrediente"
                disabled={items.length === 1}
                onClick={() =>
                  setItems((current) =>
                    current.filter((_, i) => i !== index),
                  )
                }
                className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--amber-soft)] hover:text-[var(--red-text)] disabled:opacity-30"
              >
                <X size={14} />
              </button>
            </div>
            <SeletorMedidaCaseira
              alimentoId={item.alimentoId}
              alimentoNome={item.nome}
              medidaId={item.medidaId}
              medidaDescricao={item.medidaDescricao}
              quantidadeMedida={item.quantidadeMedida}
              gramasAtuais={item.gramas}
              onChange={(selecao) =>
                updateItems(item.id, {
                  medidaId: selecao.medidaId,
                  medidaDescricao: selecao.medidaDescricao,
                  quantidadeMedida: selecao.quantidadeMedida,
                  ...(selecao.gramas !== null
                    ? { gramas: selecao.gramas }
                    : {}),
                })
              }
            />
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-xl bg-[var(--panel-soft)] p-3">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold text-[var(--ink-soft)]">
            <Calculator size={14} />
            Total nutricional calculado
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              {
                label: 'Energia',
                value: `${totals.kcal} kcal`,
              },
              {
                label: 'Proteínas',
                value: `${totals.protein} g`,
              },
              {
                label: 'Carboidratos',
                value: `${totals.carbs} g`,
              },
              {
                label: 'Gorduras',
                value: `${totals.fat} g`,
              },
              {
                label: 'Fibras',
                value: `${totals.fibers} g`,
              },
              {
                label: 'Sódio',
                value: `${totals.sodio} g`,
              },
            ].map((n) => (
              <div key={n.label}>
                <div className="text-[10px] text-[var(--muted)]">
                  {n.label}
                </div>
                <div className="mt-1 text-[13px] font-bold text-[var(--ink)]">
                  {n.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  function FieldsForPreparedMeal() {
    return (
      <div className="rounded-xl border border-[var(--line)] p-4">
        <h3 className="mb-1 text-[12px] font-bold text-[var(--ink)]">
          Valores nutricionais por porção
        </h3>
        <p className="mb-3 text-[10px] text-[var(--muted)]">
          Para preparações, informe os valores calculados da receita
          por porção.
        </p>
        <div className="mb-4">
          <label className="mt-3 block">
            <span className="mb-1.5 block text-[10px] text-[var(--muted)]">
              Gramas da porção (porção é a quantidade que será usada para calcular os macros)
            </span>
            <div className="sm:max-w-[130px]">
              <InputNumber
                min="1"
                step={1}
                value={form.porcaoGramas ?? 100}
                onChange={(value) =>
                  setForm({ ...form, porcaoGramas: Number(value) })
                }
                unit="g"
              />
            </div>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(NUTRIENTS_VALUES).map((n) => (
            <label key={n.key}>
              <span className="mb-1.5 block text-[10px] text-[var(--muted)]">
                {n.label}
              </span>
              <InputNumber
                min="0"
                step={0.01}
                value={form[n.key] ?? 0}
                onChange={(value) =>
                  setForm({ ...form, [n.key]: Number(value) })
                }
                unit={n.key === 'energiaKcal' ? 'kcal' : 'g'}
              />
            </label>
          ))}
        </div>
      </div>
    )
  }


  return (
    <div
      role="dialog"
      aria-modal="true"
      className="my-auto w-full max-w-[680px] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
    >
      <div className="mb-5 flex items-start justify-between">
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[var(--muted)]">
            BIBLIOTECA DE REFEIÇÕES
          </div>
          <h2 className="text-[20px] font-bold text-[var(--ink)]">
            {editing ? 'Editar refeição' : 'Nova refeição'}
          </h2>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            Escolha o tipo para definir como os valores nutricionais serão
            calculados.
          </p>
        </div>
      </div>
      <form onSubmit={saveMeal} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setType(TYPE_MEAL.COMPOSED)}
            className={`rounded-xl border p-3 text-left ${type === TYPE_MEAL.COMPOSED ? 'border-[var(--line-strong)] bg-[var(--panel-soft)]' : 'border-[var(--line)]'} ${(type === TYPE_MEAL.PREPARED && editing) ? 'opacity-50 cursor-not-allowed' : ''}`}
            disabled={(type === TYPE_MEAL.PREPARED && editing)}
          >
            <div className="flex items-center gap-2 text-[12px] font-bold text-[var(--ink)]">
              <Layers3 size={16} className="text-[var(--green-text)]" />
              Refeição composta
            </div>
            <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">
              Selecione alimentos. Os macros são somados automaticamente.
            </p>
          </button>
          <button
            type="button"
            onClick={() => setType(TYPE_MEAL.PREPARED)}
            className={`rounded-xl border p-3 text-left ${type === TYPE_MEAL.PREPARED ? 'border-[var(--line-strong)] bg-[var(--panel-soft)]' : 'border-[var(--line)]'} ${(type === TYPE_MEAL.COMPOSED && editing) ? 'opacity-50 cursor-not-allowed' : ''}`}
            disabled={(type === TYPE_MEAL.COMPOSED && editing)}
          >
            <div className="flex items-center gap-2 text-[12px] font-bold text-[var(--ink)]">
              <Utensils size={16} className="text-[var(--green-text)]" />
              Preparação pronta
            </div>
            <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">
              Cadastre receita como bolo, torta ou salada com valores por
              porção.
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <InputText
            label="Nome da refeição"
            required
            value={form.nome}
            onChange={(value) => setForm({ ...form, nome: value })}
            placeholder={type === TYPE_MEAL.COMPOSED ? 'Ex: Salada de frango com grão-de-bico' : 'Ex: Bolo de cenoura'}
            className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
          />
        </div>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
            Descrição / preparo (opcional)
          </span>
          <textarea
            rows={2}
            value={form.descricao ?? ''}
            onChange={(e) =>
              setForm({ ...form, descricao: e.target.value })
            }
            placeholder="Observações para uso futuro nos planos alimentares"
            className="w-full resize-y rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
          />
        </label>

        {type === TYPE_MEAL.COMPOSED ? (
          <FieldsForComposedMeal />
        ) : (
          <FieldsForPreparedMeal />
        )}

        <div className="flex justify-end gap-2 border-t border-[var(--line)] pt-4">
          <button
            type="button"
            className="btn-secondary"
            onClick={closeModal}
          >
            Cancelar
          </button>
          <button type="submit" className="btn-primary">
            <Check size={14} />
            {editing ? 'Salvar alterações' : 'Criar refeição'}
          </button>
        </div>
      </form>
    </div>
  )
}