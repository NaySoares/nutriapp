import { Check, Plus, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CATEGORIA_REFEICAO,
  DISTRIBUICAO_MACROS_PADRAO,
  metasMacros,
  nutrientesParaGramas,
  somarNutrientes,
  type DistribuicaoMacros,
  type FoodPage,
  type FoodRecord,
  type MealListData,
  type MealListPage,
  type MeasurementRecord,
  type PlanoModeloPage,
  type PlanoModeloRecord,
  type PlanoPacienteCreateInput,
  type PlanoPacienteRecord,
  type RefeicaoPlanoRecord,
} from "@salgaapp/shared";
import { apiRequest } from "../../lib/api";
import { InputNumber, InputSelect, InputText } from "../ui/input";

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
  /** Macros do snapshot (edição de plano existente). */
  macrosSnapshot?: Macros;
  nome: string;
  descricao: string;
  tipo: "preparada" | "composta";
  categoria: CategoriaRefeicao;
  horario: string;
  ordem: number;
  itens: ItemEditor[];
};

type FormsPlanoPacienteProps = {
  pacienteId: string;
  data?: PlanoPacienteRecord;
  onClose: () => void;
  onCreated?: (plano: PlanoPacienteRecord) => void;
};

let keyCounter = 0;
function nextKey() {
  keyCounter += 1;
  return `key-${Date.now()}-${keyCounter}`;
}

const fmt = (value: number, digits = 0) =>
  value.toLocaleString("pt-BR", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });

const formatarData = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString("pt-BR");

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

/**
 * Converte as refeições de um plano (ou modelo) já salvo para editores do
 * formulário. Refeições de receita usam o snapshot de macros; refeições
 * livres trazem os itens para recalcular ao editar as gramas (os
 * alimentos atuais são buscados depois, por `carregarAlimentos`).
 */
function editorsFromRecord(refeicoes: RefeicaoPlanoRecord[]): RefeicaoEditor[] {
  return refeicoes.map((refeicao, index) => {
    const base = {
      key: nextKey(),
      refeicaoId: refeicao.refeicaoId,
      nome: refeicao.nome,
      descricao: refeicao.descricao ?? "",
      tipo: (refeicao.tipo === "preparada" ? "preparada" : "composta") as
        | "preparada"
        | "composta",
      categoria: (CATEGORIA_REFEICAO as readonly string[]).includes(
        refeicao.categoria,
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
        ordem: item.ordem ?? itemIndex,
      })),
    };
  });
}

/** Busca os alimentos atuais das refeições livres para recalcular ao editar gramas. */
async function carregarAlimentos(
  editors: RefeicaoEditor[],
): Promise<RefeicaoEditor[]> {
  const ids = editors.flatMap((editor) =>
    editor.itens
      .map((item) => item.alimentoId)
      .filter((id): id is string => id !== null),
  );
  if (ids.length === 0) return editors;
  try {
    const alimentos = await apiRequest<FoodRecord[]>(
      `/foods?ids=${[...new Set(ids)].join(",")}`,
    );
    const porId = new Map(alimentos.map((alimento) => [alimento.id, alimento]));
    return editors.map((editor) => ({
      ...editor,
      itens: editor.itens.map((item) => ({
        ...item,
        alimento: item.alimentoId ? porId.get(item.alimentoId) : undefined,
      })),
    }));
  } catch {
    return editors;
  }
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

export function FormsPlanoPaciente({
  pacienteId,
  data,
  onClose,
  onCreated,
}: FormsPlanoPacienteProps) {
  const isEditing = data !== null && data !== undefined;
  const [nome, setNome] = useState(data?.nome ?? "");
  const [descricao, setDescricao] = useState(data?.descricao ?? "");
  const [metaKcal, setMetaKcal] = useState<number | undefined>(
    data?.metaKcal ?? undefined,
  );
  const [distribuicao, setDistribuicao] = useState<DistribuicaoMacros>(
    data?.distribuicaoMacros ?? { ...DISTRIBUICAO_MACROS_PADRAO },
  );
  const [refeicoes, setRefeicoes] = useState<RefeicaoEditor[]>([]);
  const [saving, setSaving] = useState(false);
  // Última medição do paciente: o GET dela é o alvo quando o plano não
  // tem meta própria.
  const [ultimaMedicao, setUltimaMedicao] = useState<MeasurementRecord | null>(
    null,
  );
  // Modelos publicados, para começar um plano novo a partir de um deles.
  const [modelos, setModelos] = useState<PlanoModeloRecord[]>([]);
  const [modeloId, setModeloId] = useState("");
  const [carregandoModelo, setCarregandoModelo] = useState(false);

  // Alvo energético do plano: a meta definida, senão o GET da última medição.
  const alvoKcal = metaKcal ?? ultimaMedicao?.getKcal ?? null;
  const somaDistribuicao =
    distribuicao.carboidratoPct + distribuicao.proteinaPct + distribuicao.gorduraPct;

  useEffect(() => {
    apiRequest<{ medicoes: MeasurementRecord[] }>(
      `/patients/${pacienteId}/measurements`,
    )
      .then((response) => setUltimaMedicao(response.medicoes[0] ?? null))
      .catch(() => setUltimaMedicao(null));
    if (!isEditing) {
      apiRequest<{ modelos: PlanoModeloPage }>(
        "/plan-templates?publicado=true&pageSize=50",
      )
        .then((response) => setModelos(response.modelos.items))
        .catch(() => setModelos([]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pacienteId]);

  useEffect(() => {
    if (!data) {
      setRefeicoes([blankRefeicao(0)]);
      return;
    }
    const editors = editorsFromRecord(data.refeicoes);
    setRefeicoes(editors.length > 0 ? editors : [blankRefeicao(0)]);
    void carregarAlimentos(editors).then(setRefeicoes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  async function carregarModelo(id: string) {
    setModeloId(id);
    if (!id) return;
    setCarregandoModelo(true);
    try {
      const response = await apiRequest<{ modelo: PlanoModeloRecord }>(
        `/plan-templates/${id}`,
      );
      const modelo = response.modelo;
      const editors = editorsFromRecord(modelo.refeicoes);
      const comAlimentos = await carregarAlimentos(editors);
      setRefeicoes(comAlimentos.length > 0 ? comAlimentos : [blankRefeicao(0)]);
      if (!nome.trim()) setNome(modelo.nome);
      if (modelo.metaKcal !== null && metaKcal === undefined) {
        setMetaKcal(modelo.metaKcal);
      }
      toast.success(
        `Modelo "${modelo.nome}" carregado — personalize antes de salvar.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao carregar modelo.",
      );
    } finally {
      setCarregandoModelo(false);
    }
  }

  const totais = useMemo(() => {
    return somarNutrientes(refeicoes.map((refeicao) => macrosOf(refeicao)));
  }, [refeicoes]);

  // Metas de macros em gramas para o alvo, pela distribuição do plano.
  const metas = alvoKcal !== null ? metasMacros(alvoKcal, distribuicao) : null;
  const diferencaKcal =
    alvoKcal !== null ? Math.round(totais.energiaKcal - alvoKcal) : null;
  const percentualAlvo =
    alvoKcal !== null && alvoKcal > 0
      ? Math.round((totais.energiaKcal / alvoKcal) * 100)
      : null;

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
              ordem: refeicao.itens.length,
            },
          ],
        };
      })
    );
  }

  function updateItem(refeicaoKey: string, itemKey: string, gramas: number) {
    setRefeicoes((current) =>
      current.map((refeicao) => {
        if (refeicao.key !== refeicaoKey) return refeicao;
        return {
          ...refeicao,
          itens: refeicao.itens.map((item) =>
            item.key === itemKey ? { ...item, gramas } : item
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
      toast.error("Informe o nome do plano.");
      return;
    }
    if (refeicoes.length === 0) {
      toast.error("O plano precisa de ao menos uma refeição.");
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

    if (somaDistribuicao !== 100) {
      toast.error("A distribuição de macros deve somar 100%.");
      return;
    }

    const payload: PlanoPacienteCreateInput = {
      nome: nome.trim(),
      descricao: descricao.trim() || null,
      metaKcal: metaKcal ?? null,
      distribuicaoMacros: distribuicao,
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
            ordem: itemIndex,
          })),
        };
      }),
    };

    setSaving(true);
    try {
      const response = isEditing
        ? await apiRequest<{ plano: PlanoPacienteRecord }>(
            `/plans/${data!.id}`,
            { method: "PATCH", data: payload }
          )
        : await apiRequest<{ plano: PlanoPacienteRecord }>(
            `/patients/${pacienteId}/plans`,
            { method: "POST", data: payload }
          );
      onCreated?.(response.plano);
      toast.success(
        isEditing ? "Plano atualizado com sucesso." : "Plano criado com sucesso."
      );
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao salvar plano.");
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
            PLANO ALIMENTAR DO PACIENTE
          </div>
          <h2 className="text-[20px] font-bold text-[var(--ink)]">
            {isEditing ? "Editar plano" : "Novo plano alimentar"}
          </h2>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            O plano é privado: só você o vê, na ficha deste paciente. Ao
            salvar, o conteúdo das receitas é copiado para o plano — editar
            ou apagar a receita depois não quebra o plano.
          </p>
        </div>
      </div>

      <form onSubmit={save} className="space-y-4">
        <InputText
          label="Nome do plano"
          required
          autoFocus
          value={nome}
          onChange={setNome}
          placeholder="Ex.: Emagrecimento — semana 1"
        />
        <InputText
          label="Descrição"
          value={descricao}
          onChange={setDescricao}
          placeholder="Observações sobre este plano"
        />
        <InputNumber
          label="Meta de calorias (opcional)"
          value={metaKcal ?? 0}
          onChange={(value) => setMetaKcal(value || undefined)}
          placeholder="1800"
          step={10}
          unit="kcal"
        />

        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
            Distribuição de macros (% das calorias-alvo)
          </span>
          <div className="grid grid-cols-3 gap-3">
            <InputNumber
              label="Carboidrato"
              value={distribuicao.carboidratoPct}
              onChange={(value) =>
                setDistribuicao((current) => ({
                  ...current,
                  carboidratoPct: value,
                }))
              }
              step={1}
              unit="%"
            />
            <InputNumber
              label="Proteína"
              value={distribuicao.proteinaPct}
              onChange={(value) =>
                setDistribuicao((current) => ({ ...current, proteinaPct: value }))
              }
              step={1}
              unit="%"
            />
            <InputNumber
              label="Gordura"
              value={distribuicao.gorduraPct}
              onChange={(value) =>
                setDistribuicao((current) => ({ ...current, gorduraPct: value }))
              }
              step={1}
              unit="%"
            />
          </div>
          <p
            className={`mt-1.5 text-[11px] ${
              somaDistribuicao === 100
                ? "text-[var(--muted)]"
                : "font-semibold text-[var(--red-text)]"
            }`}
          >
            Soma: {somaDistribuicao}%
            {somaDistribuicao !== 100 && " — a soma precisa ser 100%"}
          </p>
        </div>

        {!isEditing && modelos.length > 0 && (
          <div>
            <InputSelect
              label="Começar de um modelo (opcional)"
              value={modeloId}
              onChange={(value) => void carregarModelo(value)}
              options={[
                { value: "", label: "Começar do zero" },
                ...modelos.map((modelo) => ({
                  value: modelo.id,
                  label: `${modelo.nome} (${Math.round(modelo.totais.energiaKcal)} kcal)`,
                })),
              ]}
            />
            {carregandoModelo ? (
              <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                Carregando modelo…
              </p>
            ) : (
              modeloId && (
                <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                  Refeições do modelo carregadas — personalize antes de salvar.
                </p>
              )
            )}
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--ink-soft)]">
              Refeições do plano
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
                  onUpdateItem={(itemKey, gramas) =>
                    updateItem(refeicao.key, itemKey, gramas)
                  }
                  onRemoveItem={(itemKey) => removeItem(refeicao.key, itemKey)}
                />
              );
            })}
          </div>
        </div>

        <div className="rounded-xl bg-[var(--panel-soft)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-semibold text-[var(--ink-soft)]">
              Alvo × planejado
            </div>
            {ultimaMedicao && metaKcal === undefined && (
              <button
                type="button"
                className="text-[11px] font-semibold text-[var(--green-text)]"
                onClick={() => setMetaKcal(Math.round(ultimaMedicao.getKcal))}
              >
                Usar GET ({fmt(ultimaMedicao.getKcal)} kcal) como meta
              </button>
            )}
          </div>
          {alvoKcal !== null && metas !== null ? (
            <>
              <div className="mt-1 text-[12px] leading-5 text-[var(--ink-soft)]">
                Alvo: {fmt(alvoKcal)} kcal (
                {metaKcal !== undefined
                  ? "meta do plano"
                  : `GET da última medição, ${formatarData(ultimaMedicao!.data)} · TMB ${fmt(ultimaMedicao!.tmbKcal)} kcal`}
                ) · Planejado: {Math.round(totais.energiaKcal)} kcal · Diferença:{" "}
                {diferencaKcal !== null && diferencaKcal > 0 ? "+" : ""}
                {diferencaKcal !== null ? fmt(diferencaKcal) : "—"} kcal
                {percentualAlvo !== null && ` (${percentualAlvo}% do alvo)`}
              </div>
              <div className="mt-2 space-y-1 text-[11px] text-[var(--ink-soft)]">
                <div>
                  Proteína: {totais.proteinaG.toFixed(1)} g /{" "}
                  {metas.proteinaG.toFixed(1)} g
                </div>
                <div>
                  Carboidrato: {totais.carboidratoG.toFixed(1)} g /{" "}
                  {metas.carboidratoG.toFixed(1)} g
                </div>
                <div>
                  Gordura: {totais.lipidiosG.toFixed(1)} g /{" "}
                  {metas.lipidiosG.toFixed(1)} g
                </div>
              </div>
            </>
          ) : (
            <p className="mt-1 text-[12px] leading-5 text-[var(--ink-soft)]">
              Sem alvo energético: registre uma medição ou defina a meta do
              plano. Planejado até aqui: {Math.round(totais.energiaKcal)} kcal ·{" "}
              {totais.proteinaG.toFixed(1)} g proteína ·{" "}
              {totais.carboidratoG.toFixed(1)} g carboidrato ·{" "}
              {totais.lipidiosG.toFixed(1)} g gordura.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--line)] pt-4">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            <Check size={14} />
            {isEditing ? "Salvar alterações" : "Criar plano"}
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
  onUpdateItem: (itemKey: string, gramas: number) => void;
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
              })
            }
            onClear={() =>
              onChange({ receita: undefined, refeicaoId: null, nome: "" })
            }
          />
          {refeicao.refeicaoId && (
            <p className="mt-2 text-[11px] text-[var(--muted)]">
              Ao salvar, o conteúdo atual da receita é copiado para o plano.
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
                  <li
                    key={item.key}
                    className="flex items-center gap-2 py-2 text-[12px]"
                  >
                    <span className="flex-1 text-[var(--ink)]">{item.alimentoNome}</span>
                    <input
                      aria-label={`Gramas de ${item.alimentoNome}`}
                      type="number"
                      min={1}
                      step={1}
                      value={item.gramas}
                      onChange={(e) =>
                        onUpdateItem(item.key, Number(e.target.value) || 0)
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
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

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
