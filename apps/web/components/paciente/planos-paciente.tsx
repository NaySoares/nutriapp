'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Info,
  Mail,
  Plus,
  Printer,
  Search,
  Target,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  CATEGORIA_REFEICAO,
  calculateAge,
  calculateGet,
  calculateTmb,
  DEFAULT_ACTIVITY_FACTORS,
  DISTRIBUICAO_MACROS_PADRAO,
  metasMacros,
  type DistribuicaoMacros,
  type FoodPage,
  type FoodRecord,
  type MeasurementRecord,
  type NutrientesPorcao,
  type PatientRecord,
  type PlanoModeloPage,
  type PlanoPacientePage,
  type PlanoPacienteRecord,
  type PlanoPacienteResumo,
} from "@salgaapp/shared";
import { apiRequest } from "../../lib/api";
import { confirmarAcaoEmPersona } from "../../lib/persona";
import { usePersonaStore } from "../../stores/persona-store";
import { parseDataPaciente } from "../../utils/date";

// ---------------------------------------------------------------------------
// Aba "Plano alimentar" da ficha do paciente: o layout e o comportamento da
// aba antiga (anterior à PR #24), agora com dados reais da API. O construtor
// das PRs #24/#25 foi removido por decisão do usuário: o plano correto é o
// antigo. Cada modelo aplicado copia as refeições e os alimentos de cada
// categoria para as categorias correspondentes do plano do paciente, como
// snapshot (ver `aplicarTemplate` no backend) — editar o modelo depois não
// afeta o plano já criado.
// ---------------------------------------------------------------------------

type CategoriaRefeicao = (typeof CATEGORIA_REFEICAO)[number];

type NivelAtividade = "sedentario" | "leve" | "moderado" | "ativo" | "muito_ativo";

type MetodoEstimativa = "harris_benedict" | "mifflin" | "manual";

const CATEGORIA_LABELS: Record<CategoriaRefeicao, string> = {
  cafe_da_manha: "Café da manhã",
  lanche: "Lanche",
  almoco: "Almoço",
  jantar: "Jantar",
  ceia: "Ceia",
  outro: "Outro",
};

const ATIVIDADE_LABELS: Record<NivelAtividade, string> = {
  sedentario: "Sedentário",
  leve: "Levemente ativo",
  moderado: "Moderadamente ativo",
  ativo: "Muito ativo",
  muito_ativo: "Extremamente ativo",
};

const fmt = (value: number, digits = 0) =>
  value.toLocaleString("pt-BR", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });

const formatarData = (value: string | Date) =>
  new Date(value).toLocaleDateString("pt-BR");

const hojeIso = () => new Date().toISOString().slice(0, 10);

function categoriaPorHorario(horario: string): CategoriaRefeicao {
  const hora = Number(horario.slice(0, 2));
  if (hora >= 5 && hora < 11) return "cafe_da_manha";
  if (hora >= 11 && hora < 15) return "almoco";
  if (hora >= 15 && hora < 18) return "lanche";
  if (hora >= 18 && hora < 22) return "jantar";
  return "ceia";
}

/** Valores nutricionais por 100 g de um alimento do catálogo. */
function por100DoAlimento(food: FoodRecord): NutrientesPorcao {
  const ref = food.porcaoReferencia > 0 ? food.porcaoReferencia : 100;
  const fator = 100 / ref;
  return {
    energiaKcal: food.energiaKcal * fator,
    proteinaG: food.proteinaG * fator,
    lipidiosG: food.lipidiosG * fator,
    carboidratoG: food.carboidratoG * fator,
    fibraG: food.fibraG * fator,
    sodioMg: food.sodioMg * fator,
  };
}

/** Totais de uma porção a partir dos valores por 100 g (null nunca vira zero). */
function valoresDaPorcao(
  por100: NutrientesPorcao | null,
  gramas: number,
): NutrientesPorcao {
  if (!por100) {
    return {
      energiaKcal: null,
      proteinaG: null,
      lipidiosG: null,
      carboidratoG: null,
      fibraG: null,
      sodioMg: null,
    };
  }
  const escala = gramas / 100;
  return {
    energiaKcal: por100.energiaKcal === null ? null : por100.energiaKcal * escala,
    proteinaG: por100.proteinaG === null ? null : por100.proteinaG * escala,
    lipidiosG: por100.lipidiosG === null ? null : por100.lipidiosG * escala,
    carboidratoG:
      por100.carboidratoG === null ? null : por100.carboidratoG * escala,
    fibraG: por100.fibraG === null ? null : por100.fibraG * escala,
    sodioMg: por100.sodioMg === null ? null : por100.sodioMg * escala,
  };
}

function somarValores(
  valores: NutrientesPorcao[],
): { energiaKcal: number; proteinaG: number; carboidratoG: number; lipidiosG: number } {
  return valores.reduce(
    (total, item) => ({
      energiaKcal: total.energiaKcal + (item.energiaKcal ?? 0),
      proteinaG: total.proteinaG + (item.proteinaG ?? 0),
      carboidratoG: total.carboidratoG + (item.carboidratoG ?? 0),
      lipidiosG: total.lipidiosG + (item.lipidiosG ?? 0),
    }),
    { energiaKcal: 0, proteinaG: 0, carboidratoG: 0, lipidiosG: 0 },
  );
}

interface Substitute {
  name: string;
  amount: number;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
}

interface ItemEdit {
  key: string;
  id: string | null;
  alimentoId: string | null;
  alimentoNome: string;
  gramas: number;
  medidaId: string | null;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  ordem: number;
  /** Valores por 100 g, para recalcular a porção localmente. */
  por100: NutrientesPorcao | null;
}

interface MealEdit {
  key: string;
  id: string | null;
  refeicaoId: string | null;
  /** True quando a refeição era de receita e foi editada (desvinculada). */
  desvinculada: boolean;
  nome: string;
  descricao: string | null;
  tipo: "preparada" | "composta";
  categoria: CategoriaRefeicao;
  horario: string | null;
  ordem: number;
  porcaoGramas: number | null;
  itens: ItemEdit[];
}

function itemEditFromRecord(
  item: PlanoPacienteRecord["refeicoes"][number]["itens"][number],
  key: string,
): ItemEdit {
  const por100: NutrientesPorcao | null =
    item.gramas > 0
      ? {
          energiaKcal:
            item.energiaKcal === null ? null : (item.energiaKcal * 100) / item.gramas,
          proteinaG:
            item.proteinaG === null ? null : (item.proteinaG * 100) / item.gramas,
          lipidiosG:
            item.lipidiosG === null ? null : (item.lipidiosG * 100) / item.gramas,
          carboidratoG:
            item.carboidratoG === null
              ? null
              : (item.carboidratoG * 100) / item.gramas,
          fibraG:
            item.fibraG === null ? null : (item.fibraG * 100) / item.gramas,
          sodioMg:
            item.sodioMg === null ? null : (item.sodioMg * 100) / item.gramas,
        }
      : null;
  return {
    key,
    id: item.id,
    alimentoId: item.alimentoId,
    alimentoNome: item.alimentoNome,
    gramas: item.gramas,
    medidaId: item.medidaId,
    medidaDescricao: item.medidaDescricao,
    quantidadeMedida: item.quantidadeMedida,
    ordem: item.ordem,
    por100,
  };
}

function mealEditFromRecord(
  refeicao: PlanoPacienteRecord["refeicoes"][number],
  keyPrefix: string,
): MealEdit {
  return {
    key: `${keyPrefix}-${refeicao.id}`,
    id: refeicao.id,
    refeicaoId: refeicao.refeicaoId,
    desvinculada: false,
    nome: refeicao.nome,
    descricao: refeicao.descricao,
    tipo: refeicao.tipo as "preparada" | "composta",
    categoria: refeicao.categoria as CategoriaRefeicao,
    horario: refeicao.horario,
    ordem: refeicao.ordem,
    porcaoGramas: refeicao.porcaoGramas,
    itens: [...refeicao.itens]
      .sort((a, b) => a.ordem - b.ordem)
      .map((item, index) =>
        itemEditFromRecord(item, `${keyPrefix}-${refeicao.id}-item-${index}`),
      ),
  };
}

export function PlanosPacienteTab({ pacienteId }: { pacienteId: string }) {
  const [planos, setPlanos] = useState<PlanoPacienteRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [planoId, setPlanoId] = useState<string | null>(null);
  const [plano, setPlano] = useState<PlanoPacienteRecord | null>(null);
  const [draft, setDraft] = useState(false);
  const [resumo, setResumo] = useState<PlanoPacienteResumo | null>(null);
  const [paciente, setPaciente] = useState<PatientRecord | null>(null);
  const [ultimaMedicao, setUltimaMedicao] = useState<MeasurementRecord | null>(null);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [excluirArmado, setExcluirArmado] = useState<string | null>(null);
  const [aplicandoModelo, setAplicandoModelo] = useState(false);

  // Estado editável (fonte da verdade da aba; o servidor só confirma).
  const [nome, setNome] = useState("Novo plano");
  const [metaKcal, setMetaKcal] = useState<number | null>(null);
  const [distribuicao, setDistribuicao] = useState<DistribuicaoMacros>({
    ...DISTRIBUICAO_MACROS_PADRAO,
  });
  const [metodo, setMetodo] = useState<MetodoEstimativa>("mifflin");
  const [atividade, setAtividade] = useState<NivelAtividade>("moderado");
  const [meals, setMeals] = useState<MealEdit[]>([]);
  const [substitutos, setSubstitutos] = useState<Record<string, Substitute[]>>({});

  // Modais.
  const [showAddFood, setShowAddFood] = useState<string | null>(null);
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<FoodRecord[]>([]);
  const [foodLoading, setFoodLoading] = useState(false);
  const [selectedFoodId, setSelectedFoodId] = useState("");
  const [selectedAmount, setSelectedAmount] = useState("100");
  const [showNewMeal, setShowNewMeal] = useState(false);
  const [newMealName, setNewMealName] = useState("Nova refeição");
  const [newMealTime, setNewMealTime] = useState("20:30");
  const [newMealCategoria, setNewMealCategoria] =
    useState<CategoriaRefeicao>("jantar");
  const [showSubstitutes, setShowSubstitutes] = useState<{
    mealKey: string;
    itemKey: string;
  } | null>(null);
  const [subQuery, setSubQuery] = useState("");
  const [subResults, setSubResults] = useState<FoodRecord[]>([]);
  const [subSelectedId, setSubSelectedId] = useState("");

  const keyCounter = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const foodSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mealsDirty = useRef(false);
  const planDirty = useRef(false);
  const notifyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Confirmação dupla em persona: o editor salva sozinho (autosave com
  // debounce), então pedir o modal a cada salvamento travaria a edição.
  // Em persona, a confirmação é pedida uma vez por sessão de edição
  // (antes do primeiro salvamento) e vale para os autosaves seguintes;
  // trocar de persona (ou sair dela) zera o aceite. A auditoria na API
  // continua registrando cada alteração individualmente.
  const persona = usePersonaStore((state) => state.persona);
  const personaAceiteRef = useRef(false);
  useEffect(() => {
    personaAceiteRef.current = false;
  }, [persona?.nutricionistaId]);
  // Último plano cujo registro foi copiado para o estado editável. O save
  // atualiza `planos`/`plano` com o eco do servidor, mas não pode reconstruir
  // o estado editável (fecharia modais e perderia o foco durante a edição).
  const syncedPlanoId = useRef<string | null>(null);

  const nextKey = useCallback((prefix: string) => {
    keyCounter.current += 1;
    return `${prefix}-${Date.now()}-${keyCounter.current}`;
  }, []);

  function notify(message: string) {
    setNotice(message);
    if (notifyTimer.current) clearTimeout(notifyTimer.current);
    notifyTimer.current = setTimeout(() => setNotice(""), 3200);
  }

  const carregarResumo = useCallback(async (id: string) => {
    try {
      const response = await apiRequest<{ resumo: PlanoPacienteResumo }>(
        `/plans/${id}/summary`,
      );
      setResumo(response.resumo);
    } catch {
      setResumo(null);
    }
  }, []);

  const carregarPlanos = useCallback(async (): Promise<PlanoPacienteRecord[]> => {
    setLoading(true);
    try {
      const response = await apiRequest<{ planos: PlanoPacientePage }>(
        `/patients/${pacienteId}/plans`,
      );
      setPlanos(response.planos.items);
      return response.planos.items;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao buscar planos.",
      );
      return [];
    } finally {
      setLoading(false);
    }
  }, [pacienteId]);

  // Carrega planos, paciente e última medição (para a estimativa de TMB/GET).
  useEffect(() => {
    void carregarPlanos().then((itens) => {
      if (itens.length > 0) setPlanoId(itens[0]?.id ?? null);
    });
    apiRequest<{ paciente: PatientRecord }>(`/patients/${pacienteId}`)
      .then((response) => setPaciente(response.paciente))
      .catch(() => setPaciente(null));
    apiRequest<{ medicoes: MeasurementRecord[] }>(
      `/patients/${pacienteId}/measurements`,
    )
      .then((response) => setUltimaMedicao(response.medicoes[0] ?? null))
      .catch(() => setUltimaMedicao(null));
  }, [pacienteId, carregarPlanos]);

  // Sincroniza o estado editável quando o plano selecionado muda. Não roda
  // quando só a lista muda (eco do save), para não reconstruir a edição.
  useEffect(() => {
    if (planoId === syncedPlanoId.current) return;
    syncedPlanoId.current = planoId;
    if (!planoId) {
      setPlano(null);
      setResumo(null);
      return;
    }
    const atual = planos.find((item) => item.id === planoId) ?? null;
    setPlano(atual);
    setDraft(false);
    setSubstitutos({});
    setShowSubstitutes(null);
    if (atual) {
      setNome(atual.nome);
      setMetaKcal(atual.metaKcal);
      setDistribuicao(
        atual.distribuicaoMacros ?? { ...DISTRIBUICAO_MACROS_PADRAO },
      );
      setMeals(
        [...atual.refeicoes]
          .sort((a, b) => a.ordem - b.ordem)
          .map((refeicao) => mealEditFromRecord(refeicao, "plano")),
      );
      void carregarResumo(atual.id);
    }
  }, [planoId, planos, carregarResumo]);

  // Método e atividade iniciais: os da última medição, quando houver.
  useEffect(() => {
    if (!ultimaMedicao) return;
    setMetodo(ultimaMedicao.formulaUsada);
    setAtividade(ultimaMedicao.nivelAtividade as NivelAtividade);
  }, [ultimaMedicao]);

  const idade = useMemo(() => {
    const nascimento = parseDataPaciente(paciente?.dataNascimento);
    if (!nascimento || !paciente) return null;
    const iso = `${nascimento.getFullYear()}-${String(nascimento.getMonth() + 1).padStart(2, "0")}-${String(nascimento.getDate()).padStart(2, "0")}`;
    try {
      return calculateAge(iso, hojeIso());
    } catch {
      return null;
    }
  }, [paciente]);

  const estimativa = useMemo(() => {
    if (!ultimaMedicao || idade === null || !paciente || metodo === "manual") {
      return null;
    }
    const base = {
      pesoKg: ultimaMedicao.pesoKg,
      alturaCm: ultimaMedicao.alturaCm,
      idade,
      sexo: paciente.sexo,
    };
    const tmb = calculateTmb(base, metodo);
    const get = calculateGet({
      ...base,
      fatorAtividade: DEFAULT_ACTIVITY_FACTORS[atividade],
      formula: metodo,
    });
    return { tmb, get };
  }, [ultimaMedicao, idade, paciente, metodo, atividade]);

  const totaisLocais = useMemo(
    () =>
      somarValores(
        meals.flatMap((meal) =>
          meal.itens.map((item) => valoresDaPorcao(item.por100, item.gramas)),
        ),
      ),
    [meals],
  );

  const macroSum =
    distribuicao.carboidratoPct + distribuicao.proteinaPct + distribuicao.gorduraPct;
  const alvoKcal = metaKcal ?? resumo?.getKcal ?? null;
  const metas = alvoKcal !== null ? metasMacros(alvoKcal, distribuicao) : null;
  const diferencaKcal = alvoKcal !== null ? totaisLocais.energiaKcal - alvoKcal : null;

  const refeicoesParaApi = useCallback((lista: MealEdit[]) => {
    return lista.map((meal, ordem) => ({
      refeicaoId: meal.refeicaoId ?? undefined,
      nome: meal.nome,
      descricao: meal.descricao ?? undefined,
      tipo: meal.tipo,
      categoria: meal.categoria,
      horario: meal.horario ?? undefined,
      ordem,
      porcaoGramas: meal.porcaoGramas ?? undefined,
      itens: meal.itens.map((item, ordemItem) => ({
        alimentoId: item.alimentoId ?? undefined,
        alimentoNome: item.alimentoNome,
        gramas: item.gramas,
        medidaId: item.medidaId ?? undefined,
        medidaDescricao: item.medidaDescricao ?? undefined,
        quantidadeMedida: item.quantidadeMedida ?? undefined,
        ordem: ordemItem,
      })),
    }));
  }, []);

  /** A API exige ao menos uma refeição, e cada refeição precisa de itens ou
   * receita. Refeições vazias ficam só no estado local até receberem um
   * alimento — e nunca bloqueiam o salvamento do resto do plano. */
  const refeicoesSalvaveis = useCallback(
    (lista: MealEdit[]) =>
      lista.filter(
        (meal) => meal.refeicaoId !== null || meal.itens.length > 0,
      ),
    [],
  );

  const salvar = useCallback(async () => {
    const validas = refeicoesSalvaveis(meals);
    const temVazias = validas.length < meals.length;
    // Em persona, o aceite da confirmação dupla vale para a sessão de
    // edição (ver comentário em personaAceiteRef); fora dela, nada muda.
    if (persona && !personaAceiteRef.current) {
      if (
        !(await confirmarAcaoEmPersona(
          "Estas alterações mudam os dados desse nutricionista",
        ))
      ) {
        setSaving("idle");
        return;
      }
      personaAceiteRef.current = true;
    }
    setSaving("saving");
    try {
      if (draft || !plano) {
        if (validas.length === 0) {
          if (meals.length > 0) {
            notify("Cada refeição precisa de ao menos um alimento.");
          }
          setSaving("idle");
          return;
        }
        const response = await apiRequest<{ plano: PlanoPacienteRecord }>(
          `/patients/${pacienteId}/plans`,
          {
            method: "POST",
            data: {
              nome: nome.trim() || "Novo plano",
              metaKcal,
              distribuicaoMacros: macroSum === 100 ? distribuicao : undefined,
              refeicoes: refeicoesParaApi(validas),
            },
          },
        );
        const criado = response.plano;
        setPlanos((current) => [criado, ...current]);
        setPlano(criado);
        setPlanoId(criado.id);
        setDraft(false);
        mealsDirty.current = false;
        planDirty.current = false;
        toast.success(`Plano "${criado.nome}" criado.`);
        if (temVazias) {
          notify("Refeições sem alimentos não foram salvas.");
        }
        void carregarResumo(criado.id);
      } else {
        if (mealsDirty.current) {
          if (validas.length === 0) {
            if (meals.length > 0) {
              notify("Cada refeição precisa de ao menos um alimento.");
            }
          } else {
            const response = await apiRequest<{ plano: PlanoPacienteRecord }>(
              `/plans/${plano.id}/meals`,
              { method: "PUT", data: { refeicoes: refeicoesParaApi(validas) } },
            );
            setPlano(response.plano);
            setPlanos((current) =>
              current.map((item) =>
                item.id === response.plano.id ? response.plano : item,
              ),
            );
            if (temVazias) {
              notify("Refeições sem alimentos não foram salvas.");
            }
          }
          mealsDirty.current = false;
        }
        if (planDirty.current) {
          const response = await apiRequest<{ plano: PlanoPacienteRecord }>(
            `/plans/${plano.id}`,
            {
              method: "PATCH",
              data: {
                nome: nome.trim() || plano.nome,
                metaKcal,
                distribuicaoMacros:
                  macroSum === 100 ? distribuicao : undefined,
              },
            },
          );
          setPlano(response.plano);
          setPlanos((current) =>
            current.map((item) =>
              item.id === response.plano.id ? response.plano : item,
            ),
          );
          planDirty.current = false;
        }
        void carregarResumo(plano.id);
      }
      setSaving("saved");
    } catch (error) {
      setSaving("error");
      toast.error(
        error instanceof Error ? error.message : "Erro ao salvar o plano.",
      );
    }
  }, [
    meals,
    refeicoesSalvaveis,
    refeicoesParaApi,
    draft,
    plano,
    pacienteId,
    nome,
    metaKcal,
    macroSum,
    distribuicao,
    carregarResumo,
    persona,
  ]);

  // Autosave com debounce: edições locais viram dados reais sem botão de salvar.
  useEffect(() => {
    if (!mealsDirty.current && !planDirty.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void salvar();
    }, 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [salvar]);

  function marcarMealsSujas() {
    mealsDirty.current = true;
  }

  function marcarPlanoSujo() {
    planDirty.current = true;
  }

  function atualizarMeals(updater: (current: MealEdit[]) => MealEdit[]) {
    setMeals((current) => updater(current));
    marcarMealsSujas();
  }

  /** Editar itens de uma refeição de receita a desvincula da receita: o
   * plano guarda a cópia, e o servidor remontaria o snapshot da receita
   * por cima da edição se o vínculo fosse mantido. */
  function desvincularSePreciso(meal: MealEdit): MealEdit {
    if (meal.refeicaoId === null) return meal;
    return { ...meal, refeicaoId: null, desvinculada: true };
  }

  function updateFoodAmount(mealKey: string, itemKey: string, amount: number) {
    const gramas = Number.isNaN(amount) ? 0 : Math.max(0, amount);
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.map((item) =>
                item.key === itemKey ? { ...item, gramas } : item,
              ),
            }),
      ),
    );
  }

  function removeFood(mealKey: string, itemKey: string) {
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.filter((item) => item.key !== itemKey),
            }),
      ),
    );
  }

  function removeMeal(mealKey: string) {
    atualizarMeals((current) => current.filter((meal) => meal.key !== mealKey));
    notify("Refeição removida.");
  }

  function addFood(mealKey: string) {
    const food = foodResults.find((item) => item.id === selectedFoodId);
    if (!food) return;
    const gramas = Math.max(1, Number(selectedAmount) || 100);
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: [
                ...meal.itens,
                {
                  key: nextKey("item"),
                  id: null,
                  alimentoId: food.id,
                  alimentoNome: food.nome,
                  gramas,
                  medidaId: null,
                  medidaDescricao: null,
                  quantidadeMedida: null,
                  ordem: meal.itens.length,
                  por100: por100DoAlimento(food),
                },
              ],
            }),
      ),
    );
    setShowAddFood(null);
    setFoodQuery("");
    setSelectedAmount("100");
    notify(`${food.nome} adicionado à refeição.`);
  }

  function addSubstitute(mealKey: string, itemKey: string) {
    const food = subResults.find((item) => item.id === subSelectedId);
    if (!food) return;
    const alvo = meals
      .find((meal) => meal.key === mealKey)
      ?.itens.find((item) => item.key === itemKey);
    if (!alvo) return;
    const por100 = por100DoAlimento(food);
    setSubstitutos((current) => ({
      ...current,
      [itemKey]: [
        ...(current[itemKey] ?? []),
        {
          name: food.nome,
          amount: alvo.gramas,
          kcal100: por100.energiaKcal ?? 0,
          protein100: por100.proteinaG ?? 0,
          carbs100: por100.carboidratoG ?? 0,
          fat100: por100.lipidiosG ?? 0,
        },
      ],
    }));
    setShowSubstitutes(null);
    notify("Substituto adicionado para comparação nutricional.");
  }

  function createMeal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nomeRefeicao = newMealName.trim() || CATEGORIA_LABELS[newMealCategoria];
    setMeals((current) =>
      [
        ...current,
        {
          key: nextKey("meal"),
          id: null,
          refeicaoId: null,
          desvinculada: false,
          nome: nomeRefeicao,
          descricao: null,
          tipo: "composta" as const,
          categoria: newMealCategoria,
          horario: newMealTime,
          ordem: current.length,
          porcaoGramas: null,
          itens: [],
        },
      ].sort((a, b) => (a.horario ?? "").localeCompare(b.horario ?? "")),
    );
    marcarMealsSujas();
    setShowNewMeal(false);
    setNewMealName("Nova refeição");
    notify("Refeição criada. Adicione os alimentos para calcular os valores nutricionais.");
  }

  function novoPlano() {
    setPlano(null);
    setPlanoId(null);
    setDraft(true);
    setResumo(null);
    setNome("Novo plano");
    setMetaKcal(null);
    setDistribuicao({ ...DISTRIBUICAO_MACROS_PADRAO });
    setMeals([]);
    setSubstitutos({});
    mealsDirty.current = false;
    planDirty.current = false;
  }

  async function duplicar(planoAlvo: PlanoPacienteRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta cópia altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ plano: PlanoPacienteRecord }>(
        `/plans/${planoAlvo.id}/duplicate`,
        { method: "POST" },
      );
      setPlanos((current) => [response.plano, ...current]);
      setPlanoId(response.plano.id);
      toast.success(`Cópia de "${planoAlvo.nome}" criada.`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao duplicar plano.",
      );
    }
  }

  async function excluir(planoAlvo: PlanoPacienteRecord) {
    if (excluirArmado !== planoAlvo.id) {
      setExcluirArmado(planoAlvo.id);
      return;
    }
    if (
      !(await confirmarAcaoEmPersona(
        "Esta exclusão altera os dados desse nutricionista",
      ))
    ) {
      setExcluirArmado(null);
      return;
    }
    try {
      await apiRequest<{ status: string }>(`/plans/${planoAlvo.id}`, {
        method: "DELETE",
      });
      setPlanos((current) => current.filter((item) => item.id !== planoAlvo.id));
      setExcluirArmado(null);
      const restantes = planos.filter((item) => item.id !== planoAlvo.id);
      setPlanoId(restantes[0]?.id ?? null);
      if (restantes.length === 0) setDraft(false);
      toast.success(`Plano "${planoAlvo.nome}" removido.`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao remover plano.",
      );
    }
  }

  function buscarAlimentos(query: string) {
    setFoodQuery(query);
    if (foodSearchTimer.current) clearTimeout(foodSearchTimer.current);
    if (!query.trim()) {
      setFoodResults([]);
      return;
    }
    foodSearchTimer.current = setTimeout(() => {
      setFoodLoading(true);
      apiRequest<FoodPage>(
        `/foods?q=${encodeURIComponent(query)}&pageSize=20`,
      )
        .then((response) => {
          setFoodResults(response.items);
          if (response.items[0]) setSelectedFoodId(response.items[0].id);
        })
        .catch(() => setFoodResults([]))
        .finally(() => setFoodLoading(false));
    }, 300);
  }

  function buscarSubstitutos(query: string) {
    setSubQuery(query);
    if (!query.trim()) {
      setSubResults([]);
      return;
    }
    apiRequest<FoodPage>(
      `/foods?q=${encodeURIComponent(query)}&pageSize=20`,
    )
      .then((response) => {
        setSubResults(response.items);
        if (response.items[0]) setSubSelectedId(response.items[0].id);
      })
      .catch(() => setSubResults([]));
  }

  function printPlan() {
    window.print();
  }

  function emailPlan() {
    notify(
      "Prévia de envio: conecte o serviço de e-mail para enviar o plano ao paciente.",
    );
  }

  const mealTotals = useMemo(
    () =>
      meals.map((meal) => ({
        ...meal,
        total: somarValores(
          meal.itens.map((item) => valoresDaPorcao(item.por100, item.gramas)),
        ),
      })),
    [meals],
  );

  if (aplicandoModelo) {
    return (
      <AplicarModeloPanel
        pacienteId={pacienteId}
        onCancel={() => setAplicandoModelo(false)}
        onApplied={(planoIdAplicado) => {
          setAplicandoModelo(false);
          void carregarPlanos().then((atualizados) => {
            const aplicado = atualizados.find(
              (item) => item.id === planoIdAplicado,
            );
            if (aplicado) setPlanoId(aplicado.id);
          });
        }}
      />
    );
  }

  if (loading && planos.length === 0 && !draft) {
    return <p className="text-[12px] text-[var(--muted)]">Carregando plano…</p>;
  }

  if (!draft && planos.length === 0) {
    return (
      <div className="space-y-5">
        <section className="panel p-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Utensils size={17} className="text-[var(--green-text)]" />
                <h2 className="text-[15px] font-bold">
                  Plano alimentar individual
                </h2>
              </div>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                Planos deste paciente, privados para você. Crie um plano do
                zero ou aplique um modelo da biblioteca — a cópia é
                independente do modelo.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-secondary"
                onClick={() => setAplicandoModelo(true)}
              >
                <Copy size={14} />
                Usar modelo
              </button>
              <button className="btn-primary" onClick={novoPlano}>
                <Plus size={14} />
                Novo plano
              </button>
            </div>
          </div>
        </section>
        <section className="panel p-4">
          <p className="text-[12px] text-[var(--ink-soft)]">
            Nenhum plano alimentar ainda. Crie um plano ou aplique um modelo
            da biblioteca para começar.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {planos.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <select
            aria-label="Plano alimentar"
            value={plano?.id ?? ""}
            onChange={(e) => setPlanoId(e.target.value || null)}
            className="form-control min-w-0 flex-1 md:max-w-sm"
          >
            {draft && <option value="">Novo plano (não salvo)</option>}
            {planos.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nome}
              </option>
            ))}
          </select>
          <button className="btn-secondary" onClick={novoPlano}>
            <Plus size={14} />
            Novo plano
          </button>
          {plano && (
            <>
              <button
                className="btn-secondary"
                onClick={() => void duplicar(plano)}
              >
                <Copy size={14} />
                Duplicar
              </button>
              <button
                className={`btn-secondary ${excluirArmado === plano.id ? "bg-[var(--red-soft)] font-semibold text-[var(--red-text)]" : ""}`}
                onClick={() => void excluir(plano)}
              >
                <Trash2 size={14} />
                {excluirArmado === plano.id ? "Confirmar exclusão" : "Excluir"}
              </button>
            </>
          )}
          <span className="ml-auto text-[11px] text-[var(--muted)]">
            {saving === "saving"
              ? "Salvando…"
              : saving === "saved"
                ? "Salvo"
                : saving === "error"
                  ? "Erro ao salvar — tente editar novamente"
                  : ""}
          </span>
        </div>
      )}

      <section className="panel p-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Utensils size={17} className="text-[var(--green-text)]" />
              <input
                aria-label="Nome do plano"
                value={nome}
                onChange={(e) => {
                  setNome(e.target.value);
                  marcarPlanoSujo();
                }}
                className="min-w-0 flex-1 bg-transparent text-[15px] font-bold outline-none"
              />
              <span className="rounded-full bg-[var(--green-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--green-text)]">
                Rascunho editável
              </span>
              {plano?.versaoDe && (
                <span className="rounded-full bg-[var(--green-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--green-text)]">
                  Aplicado de modelo
                </span>
              )}
              {draft && (
                <span className="rounded-full bg-[var(--amber-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--amber-text)]">
                  Novo plano — não salvo
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Personalizado para {paciente?.nome ?? "o paciente"}
              {plano
                ? ` · criado em ${formatarData(plano.criadoEm)}`
                : " · adicione a primeira refeição para criar o plano"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              className="btn-secondary"
              onClick={() => setAplicandoModelo(true)}
            >
              <Copy size={14} />
              Usar modelo
            </button>
            <button className="btn-secondary" onClick={emailPlan}>
              <Mail size={14} />
              Enviar por e-mail
            </button>
            <button className="btn-primary" onClick={printPlan}>
              <Printer size={14} />
              Imprimir / PDF
            </button>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-xl bg-[var(--panel-soft)] p-3">
            <div className="text-[10px] text-[var(--muted)]">
              Meta energética
            </div>
            <div className="mt-1 text-[18px] font-bold">
              {alvoKcal !== null ? (
                <>
                  {fmt(alvoKcal)}{" "}
                  <span className="text-[10px] font-medium">kcal</span>
                </>
              ) : (
                "—"
              )}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--panel-soft)] p-3">
            <div className="text-[10px] text-[var(--muted)]">
              Energia distribuída
            </div>
            <div className="mt-1 text-[18px] font-bold">
              {fmt(totaisLocais.energiaKcal)}{" "}
              <span className="text-[10px] font-medium">kcal</span>
            </div>
          </div>
          <div className="rounded-xl bg-[var(--panel-soft)] p-3">
            <div className="text-[10px] text-[var(--muted)]">Refeições</div>
            <div className="mt-1 text-[18px] font-bold">{meals.length}</div>
          </div>
          <div className="rounded-xl bg-[var(--amber-soft)] p-3">
            <div className="text-[10px] text-[var(--amber-text)]">
              Diferença energética
            </div>
            <div
              className={`mt-1 text-[18px] font-bold ${diferencaKcal !== null && alvoKcal !== null && Math.abs(diferencaKcal) / alvoKcal <= 0.1 ? "text-[var(--green-text)]" : "text-[var(--amber-text)]"}`}
            >
              {diferencaKcal !== null ? (
                <>
                  {diferencaKcal > 0 ? "+" : ""}
                  {fmt(diferencaKcal)}{" "}
                  <span className="text-[10px] font-medium">kcal</span>
                </>
              ) : (
                "—"
              )}
            </div>
          </div>
        </div>
        {metas && (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <Progress
              label={`Carboidratos · ${distribuicao.carboidratoPct}%`}
              value={totaisLocais.carboidratoG}
              target={metas.carboidratoG}
              unit="g"
            />
            <Progress
              label={`Proteínas · ${distribuicao.proteinaPct}%`}
              value={totaisLocais.proteinaG}
              target={metas.proteinaG}
              unit="g"
            />
            <Progress
              label={`Lipídios · ${distribuicao.gorduraPct}%`}
              value={totaisLocais.lipidiosG}
              target={metas.lipidiosG}
              unit="g"
            />
          </div>
        )}
        {resumo && resumo.diferencaKcal !== null && (
          <p className="mt-3 text-[11px] leading-5 text-[var(--ink-soft)]">
            Alvo energético: {fmt(resumo.alvoKcal ?? 0)} kcal/dia (
            {resumo.metaKcal !== null
              ? "meta do plano"
              : `GET da última medição${resumo.ultimaMedicaoEm ? `, ${formatarData(resumo.ultimaMedicaoEm)}` : ""}`}
            ; TMB{" "}
            {resumo.tmbKcal !== null ? `${fmt(resumo.tmbKcal)} kcal` : "—"}).
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[.8fr_1.2fr]">
        <section className="panel p-4 h-fit">
          <SectionHeading
            icon={Target}
            title="Necessidade energética e macros"
            description="Defina a meta diária e a distribuição dos macronutrientes"
          />
          <div className="mb-4">
            <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
              Método de estimativa energética
            </label>
            <select
              value={metodo}
              onChange={(e) => setMetodo(e.target.value as MetodoEstimativa)}
              className="form-control"
            >
              <option value="harris_benedict">Harris-Benedict</option>
              <option value="mifflin">Mifflin-St Jeor</option>
              <option value="manual">Meta definida pelo profissional</option>
            </select>
          </div>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <NumberField
              label="Meta energética"
              unit="kcal/dia"
              value={metaKcal ?? ""}
              onChange={(value) => {
                setMetaKcal(Number.isNaN(value) ? null : value);
                marcarPlanoSujo();
              }}
            />
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                Nível de atividade
              </label>
              <select
                value={atividade}
                onChange={(e) => setAtividade(e.target.value as NivelAtividade)}
                className="form-control"
              >
                {(Object.keys(ATIVIDADE_LABELS) as NivelAtividade[]).map(
                  (nivel) => (
                    <option key={nivel} value={nivel}>
                      {ATIVIDADE_LABELS[nivel]}
                    </option>
                  ),
                )}
              </select>
            </div>
          </div>
          <div className="mb-4 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
            {estimativa ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] text-[var(--muted)]">
                    Estimativa pela fórmula selecionada · fator{" "}
                    {fmt(DEFAULT_ACTIVITY_FACTORS[atividade], 3)}
                  </div>
                  <div className="mt-1 text-[12px] font-semibold">
                    Metabolismo basal: {fmt(estimativa.tmb)} kcal/dia
                  </div>
                  <div className="mt-1 text-[12px] font-bold text-[var(--green-text)]">
                    Gasto diário estimado: {fmt(estimativa.get)} kcal
                  </div>
                </div>
                <button
                  onClick={() => {
                    setMetaKcal(Math.round(estimativa.get));
                    marcarPlanoSujo();
                  }}
                  className="btn-secondary"
                >
                  Aplicar estimativa
                </button>
              </div>
            ) : (
              <p className="text-[11px] leading-5 text-[var(--muted)]">
                {metodo === "manual"
                  ? "Meta definida pelo profissional: informe a meta energética acima."
                  : "Registre uma medição (peso e altura) para estimar TMB e GET."}
              </p>
            )}
          </div>
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-bold">
              Distribuição de energia
            </span>
            <span
              className={`text-[11px] font-bold ${macroSum === 100 ? "text-[var(--green-text)]" : "text-[var(--amber-text)]"}`}
            >
              {macroSum}%{" "}
              {macroSum === 100 ? "· equilibrado" : "· deve totalizar 100%"}
            </span>
          </div>
          <div className="mb-4 flex h-3 overflow-hidden rounded-full bg-[var(--panel-soft)]">
            <div
              className="bg-[var(--green)]"
              style={{
                width: `${(distribuicao.carboidratoPct / Math.max(macroSum, 1)) * 100}%`,
              }}
            />
            <div
              className="bg-[var(--amber)]"
              style={{
                width: `${(distribuicao.proteinaPct / Math.max(macroSum, 1)) * 100}%`,
              }}
            />
            <div
              className="bg-[var(--blue)]"
              style={{
                width: `${(distribuicao.gorduraPct / Math.max(macroSum, 1)) * 100}%`,
              }}
            />
          </div>
          <div className="space-y-4">
            <MacroSlider
              label="Carboidratos"
              value={distribuicao.carboidratoPct}
              color="text-[var(--green-text)]"
              onChange={(value) => {
                setDistribuicao((current) => ({
                  ...current,
                  carboidratoPct: value,
                }));
                marcarPlanoSujo();
              }}
            />
            <MacroSlider
              label="Proteínas"
              value={distribuicao.proteinaPct}
              color="text-[var(--amber-text)]"
              onChange={(value) => {
                setDistribuicao((current) => ({
                  ...current,
                  proteinaPct: value,
                }));
                marcarPlanoSujo();
              }}
            />
            <MacroSlider
              label="Lipídios"
              value={distribuicao.gorduraPct}
              color="text-[var(--blue-text)]"
              onChange={(value) => {
                setDistribuicao((current) => ({
                  ...current,
                  gorduraPct: value,
                }));
                marcarPlanoSujo();
              }}
            />
          </div>
          {metas && (
            <div className="mt-5 space-y-2">
              <MacroResult
                label="Carboidratos"
                percent={distribuicao.carboidratoPct}
                grams={metas.carboidratoG}
                kcal={(alvoKcal ?? 0) * (distribuicao.carboidratoPct / 100)}
                color="bg-[var(--green)]"
              />
              <MacroResult
                label="Proteínas"
                percent={distribuicao.proteinaPct}
                grams={metas.proteinaG}
                kcal={(alvoKcal ?? 0) * (distribuicao.proteinaPct / 100)}
                color="bg-[var(--amber)]"
              />
              <MacroResult
                label="Lipídios"
                percent={distribuicao.gorduraPct}
                grams={metas.lipidiosG}
                kcal={(alvoKcal ?? 0) * (distribuicao.gorduraPct / 100)}
                color="bg-[var(--blue)]"
              />
            </div>
          )}
          <p className="mt-4 rounded-lg bg-[var(--panel-soft)] p-3 text-[10px] leading-5 text-[var(--muted)]">
            A estimativa depende de idade, sexo, peso, altura e fator de
            atividade. Confirme a fórmula, o fator aplicado e a meta
            energética antes de finalizar a prescrição.
          </p>
        </section>

        <section className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="text-[15px] font-bold">Refeições do dia</h2>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                Adicione refeições em qualquer horário e ajuste os alimentos
                por porção. As alterações são salvas automaticamente.
              </p>
            </div>
            <button
              className="btn-primary print:hidden"
              onClick={() => setShowNewMeal(true)}
            >
              <Plus size={14} />
              Nova refeição
            </button>
          </div>
          {mealTotals.map((meal) => (
            <div key={meal.key} className="panel p-4 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green-text)]">
                    <Utensils size={16} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[12px] font-bold">
                      {meal.nome}
                      <span className="rounded-full bg-[var(--panel)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                        {CATEGORIA_LABELS[meal.categoria]}
                      </span>
                      {meal.refeicaoId && (
                        <span className="rounded-full bg-[var(--panel)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                          Receita
                        </span>
                      )}
                      {meal.desvinculada && (
                        <span className="rounded-full bg-[var(--amber-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--amber-text)]">
                          Personalizada
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--muted)]">
                      <Clock3 size={11} />
                      {meal.horario ?? "sem horário"} · {meal.itens.length}{" "}
                      {meal.itens.length === 1 ? "alimento" : "alimentos"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[13px] font-bold">
                      {fmt(meal.total.energiaKcal)} kcal
                    </div>
                    <div className="text-[10px] text-[var(--muted)]">
                      P {fmt(meal.total.proteinaG, 1)}g · C{" "}
                      {fmt(meal.total.carboidratoG, 1)}g · L{" "}
                      {fmt(meal.total.lipidiosG, 1)}g
                    </div>
                  </div>
                  <button
                    aria-label="Remover refeição"
                    onClick={() => removeMeal(meal.key)}
                    className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)] print:hidden"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="p-4">
                <div className="space-y-2">
                  {meal.itens.map((food) => {
                    const valores = valoresDaPorcao(food.por100, food.gramas);
                    const subs = substitutos[food.key] ?? [];
                    return (
                      <div
                        key={food.key}
                        className="rounded-lg border border-[var(--line)] p-3"
                      >
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-semibold">
                              {food.alimentoNome}
                            </div>
                            <div className="mt-1 text-[10px] text-[var(--muted)]">
                              {valores.energiaKcal === null
                                ? "—"
                                : `${fmt(valores.energiaKcal)} kcal`}{" "}
                              · P{" "}
                              {valores.proteinaG === null
                                ? "—"
                                : `${fmt(valores.proteinaG, 1)}g`}{" "}
                              · C{" "}
                              {valores.carboidratoG === null
                                ? "—"
                                : `${fmt(valores.carboidratoG, 1)}g`}{" "}
                              · L{" "}
                              {valores.lipidiosG === null
                                ? "—"
                                : `${fmt(valores.lipidiosG, 1)}g`}
                            </div>
                          </div>
                          <label className="flex items-center gap-1 text-[10px] text-[var(--muted)]">
                            Porção{" "}
                            <input
                              aria-label={`Porção de ${food.alimentoNome} em gramas`}
                              type="number"
                              min="0"
                              value={food.gramas}
                              onChange={(e) =>
                                updateFoodAmount(
                                  meal.key,
                                  food.key,
                                  Number(e.target.value),
                                )
                              }
                              className="w-16 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-[11px] text-[var(--ink)] print:hidden"
                            />
                            <span className="hidden print:inline">
                              {food.gramas} g
                            </span>
                            <span>g</span>
                          </label>
                          <button
                            className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--green-soft)] hover:text-[var(--green-text)] print:hidden"
                            onClick={() =>
                              setShowSubstitutes(
                                showSubstitutes?.itemKey === food.key
                                  ? null
                                  : { mealKey: meal.key, itemKey: food.key },
                              )
                            }
                            title="Adicionar substituto"
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)] print:hidden"
                            onClick={() => removeFood(meal.key, food.key)}
                            title="Remover alimento"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        {subs.length > 0 && (
                          <div className="mt-2 space-y-1 border-t border-dashed border-[var(--line)] pt-2">
                            {subs.map((sub, i) => {
                              const por100 = food.por100;
                              const diff = (a: number, b: number) =>
                                Math.abs(a - b) / Math.max(b, 1);
                              const compatible =
                                por100 !== null &&
                                [
                                  diff(sub.kcal100, por100.energiaKcal ?? 0),
                                  diff(sub.protein100, por100.proteinaG ?? 0),
                                  diff(sub.carbs100, por100.carboidratoG ?? 0),
                                  diff(sub.fat100, por100.lipidiosG ?? 0),
                                ].every((d) => d <= 0.2);
                              return (
                                <div
                                  key={`${sub.name}-${i}`}
                                  className="flex flex-wrap items-center justify-between gap-2 text-[10px]"
                                >
                                  <span className="text-[var(--ink-soft)]">
                                    ↳ Substituto: {sub.name} ({fmt(sub.amount)}{" "}
                                    g)
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-1 font-semibold ${compatible ? "bg-[var(--green-soft)] text-[var(--green-text)]" : "bg-[var(--amber-soft)] text-[var(--amber-text)]"}`}
                                  >
                                    {compatible
                                      ? "✓ Alimento compatível"
                                      : "Comparar porções"}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {showSubstitutes?.mealKey === meal.key &&
                          showSubstitutes.itemKey === food.key && (
                            <div className="mt-3 rounded-lg bg-[var(--panel-soft)] p-3 print:hidden">
                              <div className="mb-2 text-[10px] font-bold">
                                Adicionar alimento substituto
                              </div>
                              <div className="mb-2">
                                <input
                                  value={subQuery}
                                  onChange={(e) =>
                                    buscarSubstitutos(e.target.value)
                                  }
                                  placeholder="Buscar alimento substituto..."
                                  className="form-control"
                                />
                              </div>
                              <div className="max-h-40 space-y-1 overflow-y-auto">
                                {subResults.map((item) => (
                                  <button
                                    key={item.id}
                                    onClick={() => setSubSelectedId(item.id)}
                                    className={`flex w-full items-center justify-between rounded-lg border p-2 text-left ${subSelectedId === item.id ? "border-[var(--line-strong)] bg-[var(--green-soft)]" : "border-[var(--line)] hover:bg-[var(--panel-soft)]"}`}
                                  >
                                    <span className="text-[11px] font-semibold">
                                      {item.nome}
                                    </span>
                                    {subSelectedId === item.id && (
                                      <Check
                                        size={14}
                                        className="text-[var(--green-text)]"
                                      />
                                    )}
                                  </button>
                                ))}
                              </div>
                              <button
                                onClick={() =>
                                  addSubstitute(meal.key, food.key)
                                }
                                className="btn-secondary mt-2"
                                disabled={!subSelectedId}
                              >
                                <Plus size={12} />
                                Comparar
                              </button>
                              <p className="mt-2 text-[10px] text-[var(--muted)]">
                                A compatibilidade usa uma tolerância de ±20% em
                                energia e macronutrientes por 100 g. A porção
                                equivalente deve ser revisada pelo
                                nutricionista. Substitutos não são salvos no
                                plano — servem só para comparação.
                              </p>
                            </div>
                          )}
                      </div>
                    );
                  })}
                </div>
                <button
                  onClick={() => {
                    setShowAddFood(meal.key);
                    setFoodQuery("");
                    setFoodResults([]);
                    setSelectedFoodId("");
                  }}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--line-strong)] py-2.5 text-[11px] font-semibold text-[var(--green-text)] hover:bg-[var(--panel-soft)] print:hidden"
                >
                  <Plus size={13} />
                  Adicionar alimento
                </button>
              </div>
            </div>
          ))}
          {meals.length === 0 && (
            <section className="panel p-4">
              <p className="text-[12px] text-[var(--ink-soft)]">
                Nenhuma refeição ainda. Crie a primeira refeição para começar
                o plano.
              </p>
            </section>
          )}
          <section className="panel p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-[12px] font-bold">
                Total diário do plano
              </div>
              <div className="text-[17px] font-bold text-[var(--green-text)]">
                {fmt(totaisLocais.energiaKcal)} kcal
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Derived
                label="Proteínas"
                value={`${fmt(totaisLocais.proteinaG, 1)} g`}
              />
              <Derived
                label="Carboidratos"
                value={`${fmt(totaisLocais.carboidratoG, 1)} g`}
              />
              <Derived
                label="Lipídios"
                value={`${fmt(totaisLocais.lipidiosG, 1)} g`}
              />
            </div>
            {resumo && resumo.dadosAusentes.length > 0 && (
              <div className="mt-3 flex items-start gap-2 text-[10px] leading-5 text-[var(--muted)]">
                <Info size={13} className="mt-0.5 shrink-0" />
                Dados nutricionais ausentes (não somados como zero):{" "}
                {resumo.dadosAusentes
                  .map((item) => `${item.alimento} — ${item.nutriente}`)
                  .join("; ")}
                .
              </div>
            )}
          </section>
        </section>
      </div>

      {showAddFood !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251c]/35 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAddFood(null);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-[var(--panel)] p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-[16px] font-bold">Adicionar alimento</h3>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Busque no catálogo e informe a porção em gramas.
                </p>
              </div>
              <button
                onClick={() => setShowAddFood(null)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
              >
                <X size={17} />
              </button>
            </div>
            <div className="relative mb-3">
              <Search
                size={14}
                className="absolute left-3 top-3 text-[var(--muted)]"
              />
              <input
                value={foodQuery}
                onChange={(e) => buscarAlimentos(e.target.value)}
                placeholder="Buscar alimento..."
                className="form-control pl-9"
              />
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {foodLoading && (
                <p className="p-2 text-[11px] text-[var(--muted)]">
                  Buscando…
                </p>
              )}
              {!foodLoading && foodQuery.trim() !== "" && foodResults.length === 0 && (
                <p className="p-2 text-[11px] text-[var(--muted)]">
                  Nenhum alimento encontrado.
                </p>
              )}
              {foodResults.map((food) => (
                <button
                  key={food.id}
                  onClick={() => setSelectedFoodId(food.id)}
                  className={`flex w-full items-center justify-between rounded-lg border p-3 text-left ${selectedFoodId === food.id ? "border-[var(--line-strong)] bg-[var(--green-soft)]" : "border-[var(--line)] hover:bg-[var(--panel-soft)]"}`}
                >
                  <div>
                    <div className="text-[11px] font-semibold">{food.nome}</div>
                    <div className="mt-1 text-[10px] text-[var(--muted)]">
                      {food.energiaKcal} kcal/100 g · P {food.proteinaG} g ·{" "}
                      {food.grupo}
                    </div>
                  </div>
                  {selectedFoodId === food.id && (
                    <Check size={15} className="text-[var(--green-text)]" />
                  )}
                </button>
              ))}
            </div>
            <div className="mt-4 flex items-end gap-3">
              <div className="flex-1">
                <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                  Porção (g)
                </label>
                <input
                  type="number"
                  min="1"
                  value={selectedAmount}
                  onChange={(e) => setSelectedAmount(e.target.value)}
                  className="form-control"
                />
              </div>
              <button
                onClick={() => addFood(showAddFood)}
                className="btn-primary"
                disabled={!selectedFoodId}
              >
                <Plus size={14} />
                Adicionar à refeição
              </button>
            </div>
          </div>
        </div>
      )}
      {showNewMeal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251c]/35 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowNewMeal(false);
          }}
        >
          <form
            onSubmit={createMeal}
            className="w-full max-w-md rounded-2xl bg-[var(--panel)] p-5 shadow-xl"
          >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-[16px] font-bold">Nova refeição</h3>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Você poderá adicionar alimentos após criar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewMeal(false)}
                className="rounded-lg p-1.5 text-[var(--muted)]"
              >
                <X size={17} />
              </button>
            </div>
            <label htmlFor="nova-refeicao-nome" className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
              Nome da refeição
            </label>
            <input
              id="nova-refeicao-nome"
              required
              value={newMealName}
              onChange={(e) => setNewMealName(e.target.value)}
              className="form-control mb-4"
            />
            <label htmlFor="nova-refeicao-categoria" className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
              Categoria
            </label>
            <select
              id="nova-refeicao-categoria"
              value={newMealCategoria}
              onChange={(e) => {
                const categoria = e.target.value as CategoriaRefeicao;
                setNewMealCategoria(categoria);
                if (
                  newMealName.trim() === "" ||
                  newMealName.trim() === "Nova refeição" ||
                  Object.values(CATEGORIA_LABELS).includes(newMealName.trim())
                ) {
                  setNewMealName(CATEGORIA_LABELS[categoria]);
                }
              }}
              className="form-control mb-4"
            >
              {(Object.keys(CATEGORIA_LABELS) as CategoriaRefeicao[]).map(
                (categoria) => (
                  <option key={categoria} value={categoria}>
                    {CATEGORIA_LABELS[categoria]}
                  </option>
                ),
              )}
            </select>
            <label htmlFor="nova-refeicao-horario" className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
              Horário
            </label>
            <input
              id="nova-refeicao-horario"
              required
              type="time"
              value={newMealTime}
              onChange={(e) => {
                setNewMealTime(e.target.value);
                setNewMealCategoria(categoriaPorHorario(e.target.value));
              }}
              className="form-control mb-5"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewMeal(false)}
                className="btn-secondary"
              >
                Cancelar
              </button>
              <button type="submit" className="btn-primary">
                <Plus size={14} />
                Criar refeição
              </button>
            </div>
          </form>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-[60] flex max-w-sm items-start gap-2 rounded-xl bg-[#243b2c] px-4 py-3 text-[12px] text-white shadow-lg"
        >
          <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#9ed3a9]" />
          {notice}
          <button onClick={() => setNotice("")} className="ml-2 text-white/70">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

function AplicarModeloPanel({
  pacienteId,
  onCancel,
  onApplied,
}: {
  pacienteId: string;
  onCancel: () => void;
  onApplied: (planoId: string) => void;
}) {
  const [modelos, setModelos] = useState<PlanoModeloPage["items"]>([]);
  const [loading, setLoading] = useState(false);
  const [aplicandoId, setAplicandoId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ modelos: PlanoModeloPage }>(
      "/plan-templates?publicado=true&pageSize=50",
    )
      .then((response) => setModelos(response.modelos.items))
      .catch((error) =>
        toast.error(
          error instanceof Error ? error.message : "Erro ao buscar modelos.",
        ),
      )
      .finally(() => setLoading(false));
  }, []);

  async function aplicar(modeloId: string, nome: string) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta aplicação altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    setAplicandoId(modeloId);
    try {
      const response = await apiRequest<{
        plano: { planoId: string; nome: string };
      }>(`/plan-templates/${modeloId}/aplicar`, {
        method: "POST",
        data: { pacienteId },
      });
      toast.success(`Modelo "${nome}" aplicado ao paciente.`);
      onApplied(response.plano.planoId);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao aplicar modelo.",
      );
    } finally {
      setAplicandoId(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="panel p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold">Usar modelo</h2>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Escolha um modelo publicado da biblioteca. O plano do paciente é
              criado como cópia — cada refeição e alimento vai para a
              categoria correspondente do plano, e mudar o modelo depois não
              altera este plano.
            </p>
          </div>
          <button className="btn-secondary" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </section>

      {loading && (
        <p className="text-[12px] text-[var(--muted)]">Carregando modelos…</p>
      )}

      {!loading && modelos.length === 0 && (
        <section className="panel p-4">
          <p className="text-[12px] text-[var(--ink-soft)]">
            Nenhum modelo publicado na biblioteca.
          </p>
        </section>
      )}

      <div className="space-y-3">
        {modelos.map((modelo) => (
          <article key={modelo.id} className="panel p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[13px] font-bold text-[var(--ink)]">
                  {modelo.nome}
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {modelo.refeicoes.length}{" "}
                  {modelo.refeicoes.length === 1 ? "refeição" : "refeições"} ·{" "}
                  {fmt(modelo.totais.energiaKcal)} kcal/dia
                  {modelo.metaKcal ? ` · meta ${fmt(modelo.metaKcal)} kcal` : ""}
                </p>
                {modelo.descricao && (
                  <p className="mt-1 text-[11px] text-[var(--ink-soft)]">
                    {modelo.descricao}
                  </p>
                )}
              </div>
              <button
                className="btn-primary"
                disabled={aplicandoId === modelo.id}
                onClick={() => void aplicar(modelo.id, modelo.nome)}
              >
                <Copy size={14} />
                Aplicar ao paciente
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function Progress({
  label,
  value,
  target,
  unit,
}: {
  label: string;
  value: number;
  target: number;
  unit: string;
}) {
  const percent = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium text-[var(--ink-soft)]">
          {label}
        </span>
        <span className="text-[10px] font-semibold text-[var(--ink-soft)]">
          {fmt(value, 1)} / {fmt(target, 1)} {unit}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--panel-soft)]">
        <div
          className="h-full rounded-full bg-[#65a579] transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

function SectionHeading({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green-text)]">
        <Icon size={17} />
      </span>
      <div>
        <h2 className="text-[14px] font-bold">{title}</h2>
        <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">
          {description}
        </p>
      </div>
    </div>
  );
}

function NumberField({
  label,
  unit,
  value,
  onChange,
  step = "1",
}: {
  label: string;
  unit: string;
  value: number | "";
  onChange: (value: number) => void;
  step?: string;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
        {label}
      </label>
      <div className="relative">
        <input
          type="number"
          min="0"
          step={step}
          value={value}
          onChange={(e) =>
            onChange(e.target.value === "" ? NaN : Number(e.target.value))
          }
          className="form-control pr-12"
        />
        <span className="pointer-events-none absolute right-3 top-2.5 text-[10px] text-[var(--muted)]">
          {unit}
        </span>
      </div>
    </div>
  );
}

function Derived({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
      <div className="text-[10px] text-[var(--muted)]">{label}</div>
      <div className="mt-1 text-[13px] font-bold">{value}</div>
    </div>
  );
}

function MacroSlider({
  label,
  value,
  color,
  onChange,
}: {
  label: string;
  value: number;
  color: string;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label className="text-[11px] font-semibold text-[var(--muted)]">
          {label}
        </label>
        <span className={`text-[12px] font-bold ${color}`}>{value}%</span>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--green)]"
      />
    </div>
  );
}

function MacroResult({
  label,
  percent,
  grams,
  kcal,
  color,
}: {
  label: string;
  percent: number;
  grams: number;
  kcal: number;
  color: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[var(--line)] p-3">
      <span className={`h-8 w-1.5 rounded-full ${color}`} />
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold">
          {label}{" "}
          <span className="font-normal text-[var(--muted)]">({percent}%)</span>
        </div>
        <div className="mt-1 text-[10px] text-[var(--muted)]">
          {fmt(kcal)} kcal da meta diária
        </div>
      </div>
      <div className="text-right">
        <div className="text-[14px] font-bold">{fmt(grams, 1)} g</div>
        <div className="text-[9px] text-[var(--muted)]">por dia</div>
      </div>
    </div>
  );
}
