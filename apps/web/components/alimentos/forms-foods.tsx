import { AlertTriangle, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  FOOD_CATEGORIES,
  buscarSimilares,
  montarDescricaoMedida,
  normalizeSearchName,
  palavraChave,
  type FoodPage,
  type FoodRecord,
} from "@salgaapp/shared";
import { apiRequest } from "../../lib/api";
import { confirmarAcaoEmPersona } from "../../lib/persona";
import {
  CampoMedidasCaseiras,
  type DadosMedidaCaseira,
} from "../medidas/medidas-caseiras";
import { InputNumber, InputSelect, InputText } from "../ui/input";

const blankFood = {
  nome: "",
  grupo: FOOD_CATEGORIES[0],
  porcaoReferencia: 100,
  energiaKcal: 0,
  proteinaG: 0,
  carboidratoG: 0,
  lipidiosG: 0,
  fibraG: 0,
  sodioMg: 0
};

const labelsInput = [
  {key:"energiaKcal",label:"Energia (kcal)"},
  {key:"proteinaG",label:"Proteínas (g)"},
  {key:"carboidratoG",label:"Carboidratos (g)"},
  {key:"lipidiosG",label:"Gorduras (g)"},
  {key:"fibraG",label:"Fibras (g)"},
  {key:"sodioMg",label:"Sódio (mg)"},
] as const

type FormsNewFoodProps = {
  data?: FoodRecord;
  onClose: () => void;
  onCreated?: (food: FoodRecord) => void;
};


export function FormsNewFood({ data, onClose, onCreated }: FormsNewFoodProps) {
  const [form, setForm] = useState<Partial<FoodRecord>>(blankFood);
  const isEditing = data !== null && data !== undefined;
  const [similares, setSimilares] = useState<FoodRecord[]>([]);
  const [checkingSimilar, setCheckingSimilar] = useState(false);
  /**
   * Medidas informadas na criação: o alimento ainda não tem id, então
   * elas ficam pendentes aqui e são salvas logo depois do POST
   * /foods, com o id novo (ver `salvarMedidasPendentes`). Na edição o
   * campo usa o id existente e salva cada medida na hora. Alimento
   * TACO não abre esta edição para a nutricionista (só o admin
   * gerencia); as medidas pessoais dela num TACO continuam pelo
   * modal da listagem, que não foi removido.
   */
  const [medidasPendentes, setMedidasPendentes] = useState<
    DadosMedidaCaseira[]
  >([]);
  const [salvando, setSalvando] = useState(false);

  /** Aviso de duplicado ao sair do campo nome (não bloqueia a criação). */
  async function checkSimilares(nome: string) {
    if (isEditing) return;
    const palavra = palavraChave(nome);
    if (!palavra) {
      setSimilares([]);
      return;
    }
    setCheckingSimilar(true);
    try {
      const page = await apiRequest<FoodPage>(
        `/foods?q=${encodeURIComponent(palavra)}&pageSize=10`
      );
      setSimilares(buscarSimilares(normalizeSearchName(nome), page.items));
    } catch {
      setSimilares([]);
    } finally {
      setCheckingSimilar(false);
    }
  }

  useEffect(() => {
    if (!data) {
      setForm(blankFood);
      return;
    }

    setForm({
      nome: data.nome,
      grupo: data.grupo ?? FOOD_CATEGORIES[0],
      porcaoReferencia: data.porcaoReferencia,
      energiaKcal: data.energiaKcal,
      proteinaG: data.proteinaG,
      carboidratoG: data.carboidratoG,
      lipidiosG: data.lipidiosG,
      fibraG: data.fibraG,
      sodioMg: data.sodioMg,
    });
  }, [data]);

  /**
   * Salva as medidas pendentes no alimento recém-criado, uma a uma.
   * O alimento já existe nesse ponto: se alguma medida falhar (ex.:
   * duplicada), ela é nomeada no aviso para ser refeita pelo modal
   * da listagem, sem travar nem duplicar o alimento.
   */
  async function salvarMedidasPendentes(alimentoId: string) {
    const falhas: string[] = [];
    for (const medida of medidasPendentes) {
      try {
        await apiRequest(`/foods/${alimentoId}/medidas`, {
          method: "POST",
          data: medida,
        });
      } catch {
        falhas.push(montarDescricaoMedida(medida) ?? "medida");
      }
    }
    return falhas;
  }

  async function saveFood(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (salvando) return;
    if (form.nome === undefined) {
      toast.error("Informe o nome do alimento.");
      return;
    }

    const food: FoodRecord = {
      nome: form.nome.trim(),
      grupo: form.grupo as string,
      porcaoReferencia: Number(form.porcaoReferencia) || 100,
      energiaKcal: Number(form.energiaKcal) || 0,
      proteinaG: Number(form.proteinaG) || 0,
      carboidratoG: Number(form.carboidratoG) || 0,
      lipidiosG: Number(form.lipidiosG) || 0,
      fibraG: Number(form.fibraG) || 0,
      sodioMg: Number(form.sodioMg) || 0,
      idExterno: isEditing ? data?.idExterno! : null,
      fonte: isEditing ? data?.fonte! : "manual",
      criadoEm: isEditing ? data?.criadoEm! : new Date(),
      nomeBusca: form.nome.trim().toLowerCase(),
      id: isEditing ? data?.id! : "",
      outros: isEditing ? data?.outros! : {},
      atualizadoEm: new Date(),
    };

    if (
      !(await confirmarAcaoEmPersona(
        isEditing
          ? "Esta alteração muda os dados desse nutricionista"
          : "Este alimento altera os dados desse nutricionista",
      ))
    ) {
      return;
    }

    setSalvando(true);
    try {
      if (isEditing) {
        try {
          const response = await apiRequest<{ alimento?: FoodRecord }>(`/foods/${food.id}`, { method: "PATCH", data: food });

          onCreated?.(response.alimento!);
          toast.success("Alimento atualizado com sucesso.");
          onClose();
          return;
        } catch (error) {
          // A mensagem vem da API (ex.: sem permissão para editar o
          // alimento de outro nutricionista) — o texto genérico escondia
          // o motivo, como já faz o formulário de refeições.
          toast.error(
            error instanceof Error ? error.message : "Erro ao atualizar alimento."
          );
        }
      }

      if (!isEditing) {
        try {
          const response = await apiRequest<{
            alimento?: FoodRecord;
            similares?: FoodRecord[];
          }>("/foods", { method: "POST", data: food });

          const alimento = response.alimento!;
          onCreated?.(alimento);
          // Alimento criado: agora ele tem id e as medidas pendentes
          // são salvas nele, uma a uma, antes de fechar.
          const falhas =
            medidasPendentes.length > 0
              ? await salvarMedidasPendentes(alimento.id)
              : [];
          const salvas = medidasPendentes.length - falhas.length;
          if (response.similares?.length) {
            toast.warning(
              `Já existe um alimento parecido: ${response.similares.map((item) => item.nome).join(", ")}.`
            );
          } else if (falhas.length === 0) {
            toast.success(
              salvas > 0
                ? `Alimento cadastrado com ${salvas} ${salvas === 1 ? "medida caseira" : "medidas caseiras"}.`
                : "Alimento cadastrado com sucesso."
            );
          }
          if (falhas.length > 0) {
            toast.warning(
              `Alimento criado, mas ${falhas.length === 1 ? "a medida" : "as medidas"} ${falhas.join(", ")} não ${falhas.length === 1 ? "salvou" : "salvaram"}. Adicione pelo botão de medidas na listagem de alimentos.`
            );
          }
          onClose();
          return;
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Erro ao salvar alimento."
          );
        }
      }
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" className="my-auto w-full rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6">
      {/* pr-10: reserva o canto do "X" do ModalHost (único fechar). */}
      <div className="mb-5 flex items-start justify-between pr-10">
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[var(--muted)]">
            BIBLIOTECA NUTRICIONAL
          </div>
          <h2 className="text-[20px] font-bold text-[var(--ink)]">
            {isEditing ? "Editar alimento" : "Adicionar alimento"}
          </h2>
          <p className="mt-1 text-[11px] text-[var(--muted)]">Informe os valores para a porção de referência indicada.</p>
        </div>
      </div>
      <form
        onSubmit={saveFood}
        className="space-y-4"
      >
        <InputText
          label="Nome do alimento"
          required
          autoFocus
          value={form.nome}
          onChange={(value) => setForm({...form, nome:value})}
          onBlur={() => checkSimilares(form.nome ?? "")}
          placeholder="Ex.: Batata-doce cozida"
        />
        {similares.length > 0 && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--amber-soft)] px-3 py-2.5"
          >
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-[var(--amber-text)]" />
            <p className="text-[11px] leading-5 text-[var(--amber-text)]">
              Já existe um alimento parecido no catálogo:{" "}
              <strong>{similares.map((item) => item.nome).join(", ")}</strong>.
              Considere usá-lo em vez de criar outro — o catálogo é
              compartilhado entre todos os nutricionistas.
            </p>
          </div>
        )}
        {checkingSimilar && (
          <p className="text-[11px] text-[var(--muted)]">
            Verificando alimentos parecidos…
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <InputSelect
            label="Categoria"
            value={form.grupo}
            onChange={(value) => setForm({...form, grupo:value})}
            options={FOOD_CATEGORIES.map(c => ({ value: c, label: c }))}
          />
          <InputNumber
            label="Porção de referência"
            value={form.porcaoReferencia ?? 100}
            onChange={(value) => setForm({...form, porcaoReferencia:(value)})}
            placeholder="100"
            step={1}
            unit="g"
          />
        </div>
        <div>
          <div className="mb-2 text-[11px] font-semibold text-[var(--ink-soft)]">
            Informações nutricionais
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(labelsInput).map(item=>
              <label key={item.key} className="block">
                <span className="mb-1.5 block text-[10px] text-[var(--muted)]">
                  {item.label}
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form[item.key]}
                  onChange={e=>setForm({...form,[item.key]:e.target.value})}
                  className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
                />
              </label>
            )}
          </div>
        </div>

        <CampoMedidasCaseiras
          alimentoId={isEditing ? data.id : null}
          pendentes={medidasPendentes}
          onPendentesChange={setMedidasPendentes}
        />

        <div className="flex justify-end gap-2 border-t border-[var(--line)] pt-4">
          <button
            type="button"
            className="btn-secondary"
            onClick={()=> onClose()}>
              Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={salvando}>
            <Check size={14}/>{salvando ? "Salvando…" : isEditing ? "Salvar alterações" : "Salvar alimento"}
          </button>
        </div>
      </form>
    </div>
  )
}