'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  ArrowLeftRight,
  Apple,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Copy,
  Info,
  Mail,
  Plus,
  Printer,
  Search,
  StickyNote,
  Target,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  ajustarDistribuicaoMacros,
  CATEGORIA_REFEICAO,
  calculateAge,
  calculateGet,
  calculateTmb,
  compararSubstituto,
  DEFAULT_ACTIVITY_FACTORS,
  DISTRIBUICAO_MACROS_PADRAO,
  metasMacros,
  TYPE_MEAL_LABELS,
  type CampoDistribuicaoMacros,
  type ComparacaoSubstituto,
  type DistribuicaoMacros,
  type FoodPage,
  type FoodRecord,
  type ItemsMealListData,
  type MealListData,
  type MealListPage,
  type MeasurementRecord,
  type NutrientesPorcao,
  type PatientRecord,
  type PlanoModeloPage,
  type PlanoPacientePage,
  type PlanoPacienteRecord,
  type PlanoPacienteResumo,
  type RefeicaoEspecialPlano,
  type SubstitutoPlano,
} from "@salgaapp/shared";
import { apiRequest } from "../../lib/api";
import {
  baixarPlanoAlimentarPdf,
  gerarPlanoAlimentarPdfBlob,
  type TipoPdfPlanoAlimentar,
} from "../../lib/baixar-plano-alimentar-pdf";
import {
  SeletorMedidaCaseira,
  type SelecaoMedida,
} from "../medidas/medidas-caseiras";
import { ModalMedidasCaseirasPdf } from "../medidas/perguntar-medidas-pdf";
import type { DadosPlanoAlimentarPdf } from "../../lib/pdf/plano-alimentar";
import { confirmarAcaoEmPersona } from "../../lib/persona";
import {
  AvisoPacienteSemEmail,
  useEnviarPlanoEmail,
} from "./enviar-plano-email";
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

/** Valores nutricionais por 100 g de um item de receita cadastrada. */
function por100DoItemRefeicao(
  alimento: ItemsMealListData["alimento"],
): NutrientesPorcao {
  const ref = alimento.porcaoReferencia > 0 ? alimento.porcaoReferencia : 100;
  const fator = 100 / ref;
  const por100 = (valor: number | null) =>
    valor === null ? null : valor * fator;
  return {
    energiaKcal: por100(alimento.energiaKcal),
    proteinaG: por100(alimento.proteinaG),
    lipidiosG: por100(alimento.lipidiosG),
    carboidratoG: por100(alimento.carboidratoG),
    fibraG: por100(alimento.fibraG),
    sodioMg: por100(alimento.sodioMg),
  };
}

/** Valores por 100 g a partir dos nutrientes de uma porção (snapshot). */
function por100DaPorcao(
  gramas: number,
  valores: { [K in keyof NutrientesPorcao]?: number | null },
): NutrientesPorcao | null {
  if (gramas <= 0) return null;
  const por100 = (valor: number | null | undefined) =>
    valor === null || valor === undefined ? null : (valor * 100) / gramas;
  return {
    energiaKcal: por100(valores.energiaKcal),
    proteinaG: por100(valores.proteinaG),
    lipidiosG: por100(valores.lipidiosG),
    carboidratoG: por100(valores.carboidratoG),
    fibraG: por100(valores.fibraG),
    sodioMg: por100(valores.sodioMg),
  };
}

/** Alimento de uma receita dentro de um "alimento especial" (snapshot). */
function itemEditFromSnapshot(
  alimento: SubstitutoPlano,
  key: string,
  ordem: number,
): ItemEdit {
  return {
    key,
    id: null,
    alimentoId: alimento.alimentoId ?? null,
    alimentoNome: alimento.alimentoNome,
    gramas: alimento.gramas,
    medidaId: alimento.medidaId ?? null,
    medidaDescricao: alimento.medidaDescricao ?? null,
    quantidadeMedida: alimento.quantidadeMedida ?? null,
    ordem,
    por100: por100DaPorcao(alimento.gramas, alimento),
    substitutos: [],
    refeicaoEspecial: null,
  };
}

function refeicaoEspecialEditFromRecord(
  especial: RefeicaoEspecialPlano,
  keyPrefix: string,
): RefeicaoEspecialEdit {
  return {
    refeicaoId: especial.refeicaoId,
    nome: especial.nome,
    descricao: especial.descricao ?? null,
    tipo: especial.tipo,
    itens: especial.itens.map((alimento, index) =>
      itemEditFromSnapshot(alimento, `${keyPrefix}-esp-${index}`, index),
    ),
    expandida: true,
  };
}

/** Totais dos nutrientes de um "alimento especial" (soma dos alimentos). */
function totaisEspecial(especial: RefeicaoEspecialEdit): NutrientesPorcao {
  const porcoes = especial.itens.map((item) =>
    valoresDaPorcao(item.por100, item.gramas),
  );
  const soma = (campo: keyof NutrientesPorcao) =>
    porcoes.reduce((total, porcao) => total + (porcao[campo] ?? 0), 0);
  const algumNulo = (campo: keyof NutrientesPorcao) =>
    porcoes.some((porcao) => porcao[campo] === null);
  const total = (campo: keyof NutrientesPorcao): number | null =>
    algumNulo(campo) ? null : soma(campo);
  return {
    energiaKcal: total("energiaKcal"),
    proteinaG: total("proteinaG"),
    lipidiosG: total("lipidiosG"),
    carboidratoG: total("carboidratoG"),
    fibraG: total("fibraG"),
    sodioMg: total("sodioMg"),
  };
}

/**
 * Recalcula um "alimento especial" depois de mudar a quantidade de um
 * alimento dele: a porção do item vira a soma das porções, e os valores
 * por 100 g acompanham a soma dos nutrientes. Receita preparada (sem
 * alimentos dentro) mantém a porção e os valores da receita.
 */
function recalcularEspecial(item: ItemEdit): ItemEdit {
  const especial = item.refeicaoEspecial;
  if (!especial || especial.itens.length === 0) return item;
  const gramas = especial.itens.reduce((total, sub) => total + sub.gramas, 0);
  const totais = totaisEspecial(especial);
  return {
    ...item,
    gramas,
    por100: por100DaPorcao(gramas, totais),
  };
}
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

/** Alimento substituto de um item, editável como um alimento normal. */
interface SubstituteEdit {
  key: string;
  alimentoId: string | null;
  alimentoNome: string;
  gramas: number;
  /** Medida caseira da porção (snapshot), como no item normal. */
  medidaId: string | null;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
  /** Valores por 100 g, para recalcular a porção localmente. */
  por100: NutrientesPorcao | null;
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
  /**
   * Substitutos do item, salvos no plano. Agem como alimentos normais
   * (quantidade, macros), mas NÃO somam nos macros do prontuário.
   */
  substitutos: SubstituteEdit[];
  /**
   * Refeição cadastrada (receita) que entrou como UM item desta refeição
   * do dia — o "alimento especial": os alimentos da receita vivem dentro
   * dele, com quantidade ajustável, e ele NÃO cria uma nova refeição do
   * dia. Null nos itens normais.
   */
  refeicaoEspecial: RefeicaoEspecialEdit | null;
}

/**
 * "Alimento especial" da ficha: uma receita dentro de um item da
 * refeição do dia. Os alimentos da receita são itens editáveis (porção
 * ajustável); os macros do item são a soma deles na porção. Receita
 * preparada não tem alimentos — `itens` vem vazio e os macros do item
 * são os gravados na receita.
 */
interface RefeicaoEspecialEdit {
  refeicaoId: string;
  nome: string;
  descricao: string | null;
  tipo: "preparada" | "composta";
  itens: ItemEdit[];
  /** Exibição: mostra os alimentos da receita dentro do item. */
  expandida: boolean;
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

function substituteEditFromRecord(
  substituto: PlanoPacienteRecord["refeicoes"][number]["itens"][number]["substitutos"][number],
  key: string,
): SubstituteEdit {
  // Valor por 100 g a partir do snapshot da porção (null nunca vira zero).
  const por100De = (valor: number | null | undefined): number | null =>
    valor === null || valor === undefined
      ? null
      : (valor * 100) / substituto.gramas;
  const por100: NutrientesPorcao | null =
    substituto.gramas > 0
      ? {
          energiaKcal: por100De(substituto.energiaKcal),
          proteinaG: por100De(substituto.proteinaG),
          lipidiosG: por100De(substituto.lipidiosG),
          carboidratoG: por100De(substituto.carboidratoG),
          fibraG: por100De(substituto.fibraG),
          sodioMg: por100De(substituto.sodioMg),
        }
      : null;
  return {
    key,
    alimentoId: substituto.alimentoId ?? null,
    alimentoNome: substituto.alimentoNome,
    gramas: substituto.gramas,
    medidaId: substituto.medidaId ?? null,
    medidaDescricao: substituto.medidaDescricao ?? null,
    quantidadeMedida: substituto.quantidadeMedida ?? null,
    por100,
  };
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
    substitutos: (item.substitutos ?? []).map((substituto, index) =>
      substituteEditFromRecord(substituto, `${key}-sub-${index}`),
    ),
    refeicaoEspecial: item.refeicaoEspecial
      ? refeicaoEspecialEditFromRecord(item.refeicaoEspecial, key)
      : null,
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

export function PlanosPacienteTab({
  pacienteId,
  onPlanosChange,
}: {
  pacienteId: string;
  /**
   * Chamado com a lista atualizada sempre que os planos mudam nesta aba
   * (criação, autosave, duplicação, exclusão ou modelo aplicado) — a
   * ficha (Resumo e header) usa a mesma lista, em vez de uma cópia
   * própria que só carrega ao abrir a página. Sem ele, o plano vigente
   * do Resumo só mudava com recarregamento da página. Mesmo padrão do
   * `onMedicoesChange` da aba Antropometria.
   */
  onPlanosChange?: (planos: PlanoPacienteRecord[]) => void;
}) {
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
  // Indicador discreto de salvamento automático: hora do último save
  // confirmado. Some sozinho alguns segundos depois (ver efeito abaixo).
  const [ultimoSalvoEm, setUltimoSalvoEm] = useState<Date | null>(null);
  const [mostrarSalvo, setMostrarSalvo] = useState(false);
  const [excluirArmado, setExcluirArmado] = useState<string | null>(null);
  const [aplicandoModelo, setAplicandoModelo] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  // PDF aguardando a resposta da pergunta de medidas caseiras.
  const [pdfPendente, setPdfPendente] =
    useState<TipoPdfPlanoAlimentar | null>(null);

  // Estado editável (fonte da verdade da aba; o servidor só confirma).
  const [nome, setNome] = useState("Novo plano");
  const [metaKcal, setMetaKcal] = useState<number | null>(null);
  const [distribuicao, setDistribuicao] = useState<DistribuicaoMacros>({
    ...DISTRIBUICAO_MACROS_PADRAO,
  });
  const [metodo, setMetodo] = useState<MetodoEstimativa>("mifflin");
  const [atividade, setAtividade] = useState<NivelAtividade>("moderado");
  const [meals, setMeals] = useState<MealEdit[]>([]);

  // Modais.
  const [showAddFood, setShowAddFood] = useState<string | null>(null);
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<FoodRecord[]>([]);
  const [foodLoading, setFoodLoading] = useState(false);
  const [selectedFoodId, setSelectedFoodId] = useState("");
  const [selectedAmount, setSelectedAmount] = useState("100");
  // Medida caseira escolhida no modal de adicionar alimento (null =
  // porção direta em gramas).
  const [selectedMedida, setSelectedMedida] = useState<SelecaoMedida | null>(
    null,
  );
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
  const [subSelectedAmount, setSubSelectedAmount] = useState("100");
  // Medida caseira escolhida ao adicionar um substituto (null = gramas).
  const [subSelectedMedida, setSubSelectedMedida] =
    useState<SelecaoMedida | null>(null);
  // Substituto com a comparação de porções aberta (botão "comparar").
  const [comparandoSubKey, setComparandoSubKey] = useState<string | null>(
    null,
  );
  // Modal "Adicionar refeição": busca no catálogo de refeições
  // cadastradas e adiciona a escolhida como "alimento especial" dentro
  // da refeição do dia de onde o botão foi clicado (não cria uma nova
  // refeição do dia). Guarda a chave da refeição-alvo.
  const [showAddMeal, setShowAddMeal] = useState<string | null>(null);
  const [mealQuery, setMealQuery] = useState("");
  const [mealResults, setMealResults] = useState<MealListData[]>([]);
  const [mealLoading, setMealLoading] = useState(false);
  const [selectedMealId, setSelectedMealId] = useState("");
  // Modal da anotação do alimento especial (a descrição da receita que
  // sai no PDF): guarda a refeição e o item em edição. O texto em si
  // vive no estado editável (`refeicaoEspecial.descricao`) e só muda ao
  // salvar no modal — ESC/cancelar descarta o rascunho.
  const [anotacaoEspecial, setAnotacaoEspecial] = useState<{
    mealKey: string;
    itemKey: string;
  } | null>(null);

  const keyCounter = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const foodSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mealSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  // A lista de planos é a mesma da ficha: cada mudança aqui (o save
  // atualiza a lista com o eco do servidor, o carregamento inicial e o
  // modelo aplicado recarregam do servidor) chega ao Resumo e ao header
  // sem recarregar a página.
  useEffect(() => {
    onPlanosChange?.(planos);
  }, [planos, onPlanosChange]);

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
    // Corrida no carregamento: `setPlanoId` pode chegar antes de
    // `setPlanos` — sem a lista, o plano não seria encontrado e o
    // `syncedPlanoId` já marcado faria a sincronização nunca acontecer.
    // Espera a lista chegar; plano removido da lista continua caindo no
    // `atual = null` abaixo, como antes.
    if (planoId && planos.length === 0) return;
    syncedPlanoId.current = planoId;
    if (!planoId) {
      setPlano(null);
      setResumo(null);
      return;
    }
    const atual = planos.find((item) => item.id === planoId) ?? null;
    setPlano(atual);
    setDraft(false);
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

  // Totais do plano: somam só os itens normais. Os substitutos vivem
  // dentro de cada item e NUNCA entram aqui (nem no resumo do servidor).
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
      // Observação da refeição (o texto que sai no PDF): vai sempre
      // explícita — `null` limpa a anotação no servidor, inclusive em
      // refeição vinculada a receita (omitir manteria a da receita).
      descricao: meal.descricao?.trim() ? meal.descricao.trim() : null,
      tipo: meal.tipo,
      categoria: meal.categoria,
      horario: meal.horario ?? undefined,
      ordem,
      porcaoGramas: meal.porcaoGramas ?? undefined,
      itens: meal.itens.map((item, ordemItem) => {
        if (item.refeicaoEspecial) {
          // "Alimento especial": um item só, com a receita dentro. Os
          // nutrientes do item são a soma dos alimentos da receita na
          // porção — o servidor guarda os valores enviados (sem
          // alimentoId, não há o que recalcular do catálogo).
          const especial = item.refeicaoEspecial;
          return {
            alimentoId: undefined,
            alimentoNome: especial.nome,
            gramas: item.gramas,
            medidaId: undefined,
            medidaDescricao: undefined,
            quantidadeMedida: undefined,
            ordem: ordemItem,
            substitutos: [],
            refeicaoEspecial: {
              refeicaoId: especial.refeicaoId,
              nome: especial.nome,
              // Anotação do especial (o texto que sai no PDF): vai
              // sempre explícita — `null` remove a anotação gravada,
              // como na observação da refeição. Omitir deixaria a
              // remoção dependente de o campo sumir do JSON.
              descricao: especial.descricao?.trim()
                ? especial.descricao.trim()
                : null,
              tipo: especial.tipo,
              itens: especial.itens.map((sub) => ({
                alimentoId: sub.alimentoId ?? undefined,
                alimentoNome: sub.alimentoNome,
                gramas: sub.gramas,
                medidaId: sub.medidaId ?? undefined,
                medidaDescricao: sub.medidaDescricao ?? undefined,
                quantidadeMedida: sub.quantidadeMedida ?? undefined,
                ...valoresDaPorcao(sub.por100, sub.gramas),
              })),
            },
            ...valoresDaPorcao(item.por100, item.gramas),
          };
        }
        return {
          alimentoId: item.alimentoId ?? undefined,
          alimentoNome: item.alimentoNome,
          gramas: item.gramas,
          medidaId: item.medidaId ?? undefined,
          medidaDescricao: item.medidaDescricao ?? undefined,
          quantidadeMedida: item.quantidadeMedida ?? undefined,
          ordem: ordemItem,
          // Substitutos viajam junto com o item e são salvos no plano; os
          // totais do plano somam só os itens normais (ver `totaisLocais`).
          substitutos: item.substitutos.map((sub) => ({
            alimentoId: sub.alimentoId ?? undefined,
            alimentoNome: sub.alimentoNome,
            gramas: sub.gramas,
            medidaId: sub.medidaId ?? undefined,
            medidaDescricao: sub.medidaDescricao ?? undefined,
            quantidadeMedida: sub.quantidadeMedida ?? undefined,
            ...valoresDaPorcao(sub.por100, sub.gramas),
          })),
        };
      }),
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
              distribuicaoMacros: distribuicao,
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
            // O plano salvo é o mais recente: vai para o começo da lista,
            // que a API ordena por atualização desc — é ele o plano vigente
            // do Resumo e do header.
            setPlanos((current) => [
              response.plano,
              ...current.filter((item) => item.id !== response.plano.id),
            ]);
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
                distribuicaoMacros: distribuicao,
              },
            },
          );
          setPlano(response.plano);
          // O plano salvo é o mais recente: vai para o começo da lista,
          // que a API ordena por atualização desc — é ele o plano vigente
          // do Resumo e do header.
          setPlanos((current) => [
            response.plano,
            ...current.filter((item) => item.id !== response.plano.id),
          ]);
          planDirty.current = false;
        }
        void carregarResumo(plano.id);
      }
      setSaving("saved");
      setUltimoSalvoEm(new Date());
      setMostrarSalvo(true);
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
    distribuicao,
    carregarResumo,
    persona,
  ]);

  // O indicador de "Salvo" some sozinho: é só um aviso discreto de que
  // o autosave confirmou, não um estado permanente da tela.
  useEffect(() => {
    if (!mostrarSalvo) return;
    const timer = setTimeout(() => setMostrarSalvo(false), 4000);
    return () => clearTimeout(timer);
  }, [mostrarSalvo, ultimoSalvoEm]);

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

  // ESC fecha os modais da aba (adicionar alimento, adicionar refeição e
  // nova refeição). O modal de envio por e-mail tem o próprio ESC no
  // fluxo compartilhado (`useEnviarPlanoEmail`).
  useEffect(() => {
    if (showAddFood === null && !showNewMeal && showAddMeal === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowAddFood(null);
        setShowNewMeal(false);
        setShowAddMeal(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showAddFood, showNewMeal, showAddMeal]);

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
                // Gramas digitados direto: sai do modo medida caseira
                // para o snapshot ("2 × colher (30 g)") não ficar
                // inconsistente com a porção.
                item.key === itemKey
                  ? {
                      ...item,
                      gramas,
                      medidaId: null,
                      medidaDescricao: null,
                      quantidadeMedida: null,
                    }
                  : item,
              ),
            }),
      ),
    );
  }

  /** Escolher medida + quantidade converte para gramas (macros pelas gramas). */
  function updateFoodMedida(
    mealKey: string,
    itemKey: string,
    selecao: SelecaoMedida,
  ) {
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.map((item) =>
                item.key === itemKey
                  ? {
                      ...item,
                      medidaId: selecao.medidaId,
                      medidaDescricao: selecao.medidaDescricao,
                      quantidadeMedida: selecao.quantidadeMedida,
                      ...(selecao.gramas !== null
                        ? { gramas: selecao.gramas }
                        : {}),
                    }
                  : item,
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

  /**
   * Observação/anotação da refeição: é o campo `descricao` gravado no
   * plano e impresso no PDF logo abaixo do nome da refeição. Editar a
   * anotação NÃO desvincula a refeição da receita — o servidor guarda o
   * texto enviado mesmo com o vínculo (ver mealSnapshotResolver).
   */
  function updateMealDescricao(mealKey: string, descricao: string) {
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey ? meal : { ...meal, descricao },
      ),
    );
  }

  function removeMeal(mealKey: string) {
    atualizarMeals((current) => current.filter((meal) => meal.key !== mealKey));
    notify("Refeição removida.");
  }

  /** Muda a porção de um alimento dentro de um "alimento especial". */
  function updateEspecialAmount(
    mealKey: string,
    itemKey: string,
    subKey: string,
    amount: number,
  ) {
    const gramas = Number.isNaN(amount) ? 0 : Math.max(0, amount);
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.map((item) => {
                if (item.key !== itemKey || !item.refeicaoEspecial) return item;
                return recalcularEspecial({
                  ...item,
                  refeicaoEspecial: {
                    ...item.refeicaoEspecial,
                    itens: item.refeicaoEspecial.itens.map((sub) =>
                      // Gramas direto: sai do modo medida caseira, como
                      // no item normal (snapshot não fica inconsistente).
                      sub.key === subKey
                        ? {
                            ...sub,
                            gramas,
                            medidaId: null,
                            medidaDescricao: null,
                            quantidadeMedida: null,
                          }
                        : sub,
                    ),
                  },
                });
              }),
            }),
      ),
    );
  }

  /** Escolher medida + quantidade num alimento do especial converte para gramas. */
  function updateEspecialMedida(
    mealKey: string,
    itemKey: string,
    subKey: string,
    selecao: SelecaoMedida,
  ) {
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.map((item) => {
                if (item.key !== itemKey || !item.refeicaoEspecial) return item;
                return recalcularEspecial({
                  ...item,
                  refeicaoEspecial: {
                    ...item.refeicaoEspecial,
                    itens: item.refeicaoEspecial.itens.map((sub) =>
                      sub.key === subKey
                        ? {
                            ...sub,
                            medidaId: selecao.medidaId,
                            medidaDescricao: selecao.medidaDescricao,
                            quantidadeMedida: selecao.quantidadeMedida,
                            ...(selecao.gramas !== null
                              ? { gramas: selecao.gramas }
                              : {}),
                          }
                        : sub,
                    ),
                  },
                });
              }),
            }),
      ),
    );
  }

  /**
   * Remove um alimento de dentro de um "alimento especial". Quando o
   * último alimento de uma receita composta sai, o especial sai junto:
   * sem alimentos ele ficaria com a porção em 0 g, e o servidor recusa
   * gramas zero (o schema exige positivo). Receita preparada não tem
   * alimentos dentro por desenho, então nunca cai aqui por falta deles.
   */
  function removeEspecialFood(mealKey: string, itemKey: string, subKey: string) {
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.flatMap((item) => {
                if (item.key !== itemKey || !item.refeicaoEspecial)
                  return [item];
                const restantes = item.refeicaoEspecial.itens.filter(
                  (sub) => sub.key !== subKey,
                );
                if (
                  item.refeicaoEspecial.tipo === "composta" &&
                  restantes.length === 0
                ) {
                  return [];
                }
                return [
                  recalcularEspecial({
                    ...item,
                    refeicaoEspecial: {
                      ...item.refeicaoEspecial,
                      itens: restantes,
                    },
                  }),
                ];
              }),
            }),
      ),
    );
  }

  /** Mostra/oculta os alimentos dentro de um "alimento especial". */
  function toggleEspecial(mealKey: string, itemKey: string) {
    setMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : {
              ...meal,
              itens: meal.itens.map((item) =>
                item.key !== itemKey || !item.refeicaoEspecial
                  ? item
                  : {
                      ...item,
                      refeicaoEspecial: {
                        ...item.refeicaoEspecial,
                        expandida: !item.refeicaoEspecial.expandida,
                      },
                    },
              ),
            },
      ),
    );
  }

  /**
   * Anotação do alimento especial: é o campo `descricao` do snapshot da
   * receita, impresso no PDF logo abaixo do item. Nasce da descrição da
   * receita ao adicionar o especial, mas é do plano — editar ou remover
   * aqui não muda a receita cadastrada, e `null` apaga a anotação (o
   * PDF para de imprimi-la). Como os outros ajustes do especial,
   * desvincula a refeição da receita se preciso: com o vínculo, o
   * servidor remontaria o snapshot da receita por cima da edição.
   * Salva pelo autosave, como o resto da aba.
   */
  function updateEspecialDescricao(
    mealKey: string,
    itemKey: string,
    descricao: string | null,
  ) {
    const anotacao = descricao?.trim() ? descricao.trim() : null;
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.map((item) =>
                item.key !== itemKey || !item.refeicaoEspecial
                  ? item
                  : {
                      ...item,
                      refeicaoEspecial: {
                        ...item.refeicaoEspecial,
                        descricao: anotacao,
                      },
                    },
              ),
            }),
      ),
    );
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
                  medidaId: selectedMedida?.medidaId ?? null,
                  medidaDescricao: selectedMedida?.medidaDescricao ?? null,
                  quantidadeMedida: selectedMedida?.quantidadeMedida ?? null,
                  ordem: meal.itens.length,
                  por100: por100DoAlimento(food),
                  substitutos: [],
                  refeicaoEspecial: null,
                },
              ],
            }),
      ),
    );
    setShowAddFood(null);
    setFoodQuery("");
    setSelectedAmount("100");
    setSelectedMedida(null);
    notify(`${food.nome} adicionado à refeição.`);
  }

  function addSubstitute(mealKey: string, itemKey: string) {
    const food = subResults.find((item) => item.id === subSelectedId);
    if (!food) return;
    const gramas = Math.max(1, Number(subSelectedAmount) || 100);
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.map((item) =>
                item.key !== itemKey
                  ? item
                  : {
                      ...item,
                      substitutos: [
                        ...item.substitutos,
                        {
                          key: nextKey("sub"),
                          alimentoId: food.id,
                          alimentoNome: food.nome,
                          gramas,
                          medidaId: subSelectedMedida?.medidaId ?? null,
                          medidaDescricao:
                            subSelectedMedida?.medidaDescricao ?? null,
                          quantidadeMedida:
                            subSelectedMedida?.quantidadeMedida ?? null,
                          por100: por100DoAlimento(food),
                        },
                      ],
                    },
              ),
            }),
      ),
    );
    setShowSubstitutes(null);
    setSubSelectedMedida(null);
    notify("Substituto adicionado. Ele fica salvo no plano, sem somar nos macros.");
  }

  function updateSubstituteAmount(
    mealKey: string,
    itemKey: string,
    subKey: string,
    amount: number,
  ) {
    const gramas = Number.isNaN(amount) ? 0 : Math.max(0, amount);
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.map((item) =>
                item.key !== itemKey
                  ? item
                  : {
                      ...item,
                      substitutos: item.substitutos.map((sub) =>
                        // Gramas direto: sai do modo medida caseira.
                        sub.key === subKey
                          ? {
                              ...sub,
                              gramas,
                              medidaId: null,
                              medidaDescricao: null,
                              quantidadeMedida: null,
                            }
                          : sub,
                      ),
                    },
              ),
            }),
      ),
    );
  }

  /** Escolher medida + quantidade no substituto converte para gramas. */
  function updateSubstituteMedida(
    mealKey: string,
    itemKey: string,
    subKey: string,
    selecao: SelecaoMedida,
  ) {
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.map((item) =>
                item.key !== itemKey
                  ? item
                  : {
                      ...item,
                      substitutos: item.substitutos.map((sub) =>
                        sub.key === subKey
                          ? {
                              ...sub,
                              medidaId: selecao.medidaId,
                              medidaDescricao: selecao.medidaDescricao,
                              quantidadeMedida: selecao.quantidadeMedida,
                              ...(selecao.gramas !== null
                                ? { gramas: selecao.gramas }
                                : {}),
                            }
                          : sub,
                      ),
                    },
              ),
            }),
      ),
    );
  }

  function removeSubstitute(mealKey: string, itemKey: string, subKey: string) {
    atualizarMeals((current) =>
      current.map((meal) =>
        meal.key !== mealKey
          ? meal
          : desvincularSePreciso({
              ...meal,
              itens: meal.itens.map((item) =>
                item.key !== itemKey
                  ? item
                  : {
                      ...item,
                      substitutos: item.substitutos.filter(
                        (sub) => sub.key !== subKey,
                      ),
                    },
              ),
            }),
      ),
    );
  }

  /**
   * Sliders de macros: o valor informado é fixado e os outros dois só
   * compensam quando a soma passaria de 100% (regra em `shared`). Abaixo
   * de 100% nada se move — a distribuição parcial é válida e é salva.
   */
  function atualizarDistribuicao(campo: CampoDistribuicaoMacros, valor: number) {
    setDistribuicao((current) => ajustarDistribuicaoMacros(current, campo, valor));
    marcarPlanoSujo();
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

  /** Busca no catálogo de refeições cadastradas (mesmo fluxo da busca de
   * alimentos, mas em `/meals`). */
  function buscarRefeicoes(query: string) {
    setMealQuery(query);
    if (mealSearchTimer.current) clearTimeout(mealSearchTimer.current);
    if (!query.trim()) {
      setMealResults([]);
      return;
    }
    mealSearchTimer.current = setTimeout(() => {
      setMealLoading(true);
      apiRequest<{ refeicoes: MealListPage }>(
        `/meals?q=${encodeURIComponent(query)}&pageSize=20`,
      )
        .then((response) => {
          setMealResults(response.refeicoes.items);
          if (response.refeicoes.items[0])
            setSelectedMealId(response.refeicoes.items[0].id);
        })
        .catch(() => setMealResults([]))
        .finally(() => setMealLoading(false));
    }, 300);
  }

  /**
   * Adiciona uma refeição cadastrada ao plano como "alimento especial"
   * dentro da refeição do dia de onde o botão foi clicado: ela entra como
   * UM item na lista de alimentos, com os alimentos dela dentro e a
   * quantidade ajustável — e NÃO cria uma nova refeição do dia. O plano
   * guarda uma cópia (snapshot) dos alimentos, então editar ou apagar a
   * receita depois nunca quebra o plano. Receita preparada não tem
   * alimentos: entra com os macros gravados na receita.
   */
  function addMeal(mealKey: string) {
    const receita = mealResults.find((item) => item.id === selectedMealId);
    if (!receita) return;
    const itens: ItemEdit[] = [...receita.itens]
      .sort((a, b) => a.ordem - b.ordem)
      .map((item, index) => ({
        key: nextKey("item"),
        id: null,
        alimentoId: item.alimentoId,
        alimentoNome: item.nome,
        gramas: item.gramas,
        medidaId: item.medidaId,
        // Snapshot da receita: a medida do alimento na receita entra
        // junto no especial (antes a descrição era descartada aqui).
        medidaDescricao: item.medidaDescricao,
        quantidadeMedida: item.quantidadeMedida,
        ordem: index,
        por100: por100DoItemRefeicao(item.alimento),
        substitutos: [],
        refeicaoEspecial: null,
      }));
    const porcao =
      receita.tipo === "composta"
        ? itens.reduce((total, item) => total + item.gramas, 0)
        : (receita.porcaoGramas ?? 0);
    if (porcao <= 0) {
      notify("A receita não tem uma porção definida para entrar no plano.");
      return;
    }
    const por100Especial =
      receita.tipo === "composta"
        ? por100DaPorcao(
            porcao,
            totaisEspecial({
              refeicaoId: receita.id,
              nome: receita.nome,
              descricao: receita.descricao,
              tipo: receita.tipo,
              itens,
              expandida: true,
            }),
          )
        : por100DaPorcao(porcao, {
            energiaKcal: receita.energiaKcal,
            proteinaG: receita.proteinaG,
            lipidiosG: receita.lipidiosG,
            carboidratoG: receita.carboidratoG,
            fibraG: receita.fibraG,
            sodioMg: receita.sodioMg,
          });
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
                  alimentoId: null,
                  alimentoNome: receita.nome,
                  gramas: porcao,
                  medidaId: null,
                  medidaDescricao: null,
                  quantidadeMedida: null,
                  ordem: meal.itens.length,
                  por100: por100Especial,
                  substitutos: [],
                  refeicaoEspecial: {
                    refeicaoId: receita.id,
                    nome: receita.nome,
                    descricao: receita.descricao,
                    tipo: receita.tipo,
                    itens,
                    expandida: true,
                  },
                },
              ],
            }),
      ),
    );
    setShowAddMeal(null);
    setMealQuery("");
    setMealResults([]);
    setSelectedMealId("");
    notify(`${receita.nome} adicionada como alimento especial na refeição.`);
  }

  /**
   * Dados do PDF do plano a partir do estado editável: o documento
   * reflete o que está na tela (inclusive edição ainda não confirmada
   * pelo autosave e plano novo não salvo), não uma cópia velha do
   * servidor. Descrição/objetivo/data vêm do registro salvo, porque a
   * tela não os edita; refeição sem itens (receita preparada) busca os
   * valores gravados no registro, que o estado editável não guarda.
   */
  function dadosPdfDoEditor(): DadosPlanoAlimentarPdf {
    return {
      nome,
      pacienteNome: paciente?.nome ?? "",
      criadoEm: plano ? formatarData(plano.criadoEm) : null,
      metaKcal,
      objetivo: plano?.objetivo ?? null,
      descricao: plano?.descricao ?? null,
      refeicoes: meals.map((meal) => {
        const registrada =
          meal.itens.length === 0 && meal.id
            ? plano?.refeicoes.find((refeicao) => refeicao.id === meal.id)
            : undefined;
        return {
          nome: meal.nome,
          horario: meal.horario,
          categoria: CATEGORIA_LABELS[meal.categoria],
          descricao: meal.descricao,
          porcaoGramas: meal.porcaoGramas,
          nutrientesSemItens: registrada
            ? {
                energiaKcal: registrada.energiaKcal,
                proteinaG: registrada.proteinaG,
                lipidiosG: registrada.lipidiosG,
                carboidratoG: registrada.carboidratoG,
                fibraG: registrada.fibraG,
                sodioMg: registrada.sodioMg,
              }
            : null,
          itens: meal.itens.map((item) => ({
            nome: item.refeicaoEspecial?.nome ?? item.alimentoNome,
            alimentoId: item.alimentoId,
            gramas: item.gramas,
            medidaDescricao: item.medidaDescricao,
            quantidadeMedida: item.quantidadeMedida,
            nutrientes: valoresDaPorcao(item.por100, item.gramas),
            substitutos: item.substitutos.map((sub) => ({
              nome: sub.alimentoNome,
              alimentoId: sub.alimentoId,
              gramas: sub.gramas,
              medidaDescricao: sub.medidaDescricao,
              quantidadeMedida: sub.quantidadeMedida,
              nutrientes: valoresDaPorcao(sub.por100, sub.gramas),
            })),
            composicao: item.refeicaoEspecial
              ? item.refeicaoEspecial.itens.map((sub) => ({
                  nome: sub.alimentoNome,
                  alimentoId: sub.alimentoId,
                  gramas: sub.gramas,
                  medidaDescricao: sub.medidaDescricao,
                  quantidadeMedida: sub.quantidadeMedida,
                }))
              : null,
            descricaoEspecial: item.refeicaoEspecial?.descricao ?? null,
          })),
        };
      }),
    };
  }

  /**
   * Exportação do plano em dois documentos (decisão do usuário,
   * 2026-12-15): PDF do nutricionista (completo, com macros) e PDF do
   * paciente (simplificado, sem macros) — em vez de imprimir a tela
   * de edição. Gerar pergunta antes se inclui medidas caseiras (com
   * o aviso de leve alteração de valores); a resposta vai em
   * `incluirMedidasCaseiras`.
   */
  async function baixarPdfPlano(
    tipo: TipoPdfPlanoAlimentar,
    incluirMedidasCaseiras: boolean,
  ) {
    if (gerandoPdf) return;
    setGerandoPdf(true);
    try {
      await baixarPlanoAlimentarPdf(dadosPdfDoEditor(), tipo, {
        incluirMedidasCaseiras,
      });
    } catch {
      toast.error("Não foi possível gerar o PDF do plano. Tente novamente.");
    } finally {
      setGerandoPdf(false);
    }
  }

  // "Enviar por e-mail": fluxo compartilhado com o resumo da ficha
  // (confirmação com destinatário e plano, progresso até a API
  // confirmar, ESC fecha). Aqui o PDF sai dos dados do editor, para
  // incluir edições ainda não salvas pelo autosave.
  const {
    emailPaciente,
    podeClicar: podeClicarEmail,
    enviando: enviandoEmail,
    abrirConfirmacao: abrirConfirmacaoEmail,
    modal: modalEnviarEmail,
  } = useEnviarPlanoEmail({
    pacienteNome: paciente?.nome ?? null,
    pacienteEmail: paciente?.email,
    planoId: plano?.id ?? null,
    planoNome: nome,
    // E-mail ao paciente leva o PDF do paciente (simplificado, sem
    // macros), não o documento completo do nutricionista.
    gerarPdf: (incluirMedidasCaseiras) =>
      gerarPlanoAlimentarPdfBlob(dadosPdfDoEditor(), "paciente", {
        incluirMedidasCaseiras,
      }),
    onEnviado: (destinatario) =>
      notify(`Plano enviado para ${destinatario}.`),
  });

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

  // Item especial com o modal de anotação aberto (nome e texto atuais
  // vêm do estado editável; o modal guarda só o rascunho).
  const especialAnotacao = anotacaoEspecial
    ? (meals
        .find((meal) => meal.key === anotacaoEspecial.mealKey)
        ?.itens.find((item) => item.key === anotacaoEspecial.itemKey)
        ?.refeicaoEspecial ?? null)
    : null;

  return (
    <div className="space-y-5">
      {planos.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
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
              : saving === "saved" && ultimoSalvoEm
                ? `Salvo às ${ultimoSalvoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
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
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Utensils size={17} className="shrink-0 text-[var(--green-text)]" />
              <input
                aria-label="Nome do plano"
                value={nome}
                onChange={(e) => {
                  setNome(e.target.value);
                  marcarPlanoSujo();
                }}
                className="min-w-0 flex-1 bg-transparent text-[15px] font-bold outline-none"
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="whitespace-nowrap rounded-full bg-[var(--green-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--green-text)]">
                Rascunho editável
              </span>
              {plano?.versaoDe && (
                <span className="whitespace-nowrap rounded-full bg-[var(--green-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--green-text)]">
                  Aplicado de modelo
                </span>
              )}
              {draft && (
                <span className="whitespace-nowrap rounded-full bg-[var(--amber-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--amber-text)]">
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
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-secondary"
              onClick={() => setAplicandoModelo(true)}
            >
              <Copy size={14} />
              Usar modelo
            </button>
            <button
              className="btn-secondary"
              onClick={() => void abrirConfirmacaoEmail()}
              disabled={!podeClicarEmail || enviandoEmail}
              title={
                !plano
                  ? "Salve o plano para enviar por e-mail"
                  : !emailPaciente
                    ? "Cadastre um e-mail do paciente para enviar o plano"
                    : undefined
              }
            >
              <Mail size={14} />
              Enviar por e-mail
            </button>
            <button
              className="btn-secondary"
              onClick={() => setPdfPendente("paciente")}
              disabled={gerandoPdf}
              title="Documento simplificado para o paciente: alimentos, medidas e observações, sem macros"
            >
              <Printer size={14} />
              PDF do paciente
            </button>
            <button
              className="btn-primary"
              onClick={() => setPdfPendente("nutricionista")}
              disabled={gerandoPdf}
              title="Documento completo, com macros e medida caseira + gramas em todo item"
            >
              <Printer size={14} />
              {gerandoPdf ? "Gerando PDF…" : "PDF do nutricionista"}
            </button>
          </div>
        </div>
        {plano && !emailPaciente && <AvisoPacienteSemEmail />}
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
              className={`text-[11px] font-bold ${macroSum === 100 ? "text-[var(--green-text)]" : "text-[var(--muted)]"}`}
            >
              {macroSum}%{" "}
              {macroSum === 100 ? "· equilibrado" : "· parcial"}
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
              fill="var(--green)"
              onChange={(value) => atualizarDistribuicao("carboidratoPct", value)}
            />
            <MacroSlider
              label="Proteínas"
              value={distribuicao.proteinaPct}
              color="text-[var(--amber-text)]"
              fill="var(--amber)"
              onChange={(value) => atualizarDistribuicao("proteinaPct", value)}
            />
            <MacroSlider
              label="Lipídios"
              value={distribuicao.gorduraPct}
              color="text-[var(--blue-text)]"
              fill="var(--blue)"
              onChange={(value) => atualizarDistribuicao("gorduraPct", value)}
            />
          </div>
          <p className="mt-3 text-[10px] leading-5 text-[var(--muted)]">
            A soma pode ficar abaixo de 100% — os sliders só se ajustam
            sozinhos quando ela passaria de 100%.
          </p>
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
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-primary"
                onClick={() => setShowNewMeal(true)}
              >
                <Plus size={14} />
                Nova refeição
              </button>
            </div>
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
                      C {fmt(meal.total.carboidratoG, 1)}g · P{" "}
                      {fmt(meal.total.proteinaG, 1)}g · L{" "}
                      {fmt(meal.total.lipidiosG, 1)}g
                    </div>
                  </div>
                  <button
                    aria-label="Remover refeição"
                    onClick={() => removeMeal(meal.key)}
                    className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)]"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="p-4">
                <div className="mb-3">
                  <label
                    htmlFor={`observacao-${meal.key}`}
                    className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]"
                  >
                    Observação da refeição (sai no PDF)
                  </label>
                  <input
                    id={`observacao-${meal.key}`}
                    aria-label={`Observação de ${meal.nome}`}
                    type="text"
                    maxLength={255}
                    value={meal.descricao ?? ""}
                    onChange={(e) =>
                      updateMealDescricao(meal.key, e.target.value)
                    }
                    placeholder="Ex.: montar o prato com metade de salada"
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
                  />
                </div>
                <div className="space-y-2">
                  {meal.itens.map((food) => {
                    if (food.refeicaoEspecial) {
                      return (
                        <EspecialItemRow
                          key={food.key}
                          food={food}
                          onToggle={() => toggleEspecial(meal.key, food.key)}
                          onUpdateAmount={(subKey, amount) =>
                            updateEspecialAmount(
                              meal.key,
                              food.key,
                              subKey,
                              amount,
                            )
                          }
                          onUpdateMedida={(subKey, selecao) =>
                            updateEspecialMedida(
                              meal.key,
                              food.key,
                              subKey,
                              selecao,
                            )
                          }
                          onRemoveFood={(subKey) =>
                            removeEspecialFood(meal.key, food.key, subKey)
                          }
                          onEditarAnotacao={() =>
                            setAnotacaoEspecial({
                              mealKey: meal.key,
                              itemKey: food.key,
                            })
                          }
                          onRemove={() => removeFood(meal.key, food.key)}
                        />
                      );
                    }
                    const valores = valoresDaPorcao(food.por100, food.gramas);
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
                              · C{" "}
                              {valores.carboidratoG === null
                                ? "—"
                                : `${fmt(valores.carboidratoG, 1)}g`}{" "}
                              · P{" "}
                              {valores.proteinaG === null
                                ? "—"
                                : `${fmt(valores.proteinaG, 1)}g`}{" "}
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
                              className="w-16 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-[11px] text-[var(--ink)]"
                            />
                            <span>g</span>
                          </label>
                          <button
                            className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--green-soft)] hover:text-[var(--green-text)]"
                            onClick={() => {
                              if (showSubstitutes?.itemKey === food.key) {
                                setShowSubstitutes(null);
                              } else {
                                setShowSubstitutes({
                                  mealKey: meal.key,
                                  itemKey: food.key,
                                });
                                setSubQuery("");
                                setSubResults([]);
                                setSubSelectedId("");
                                setSubSelectedMedida(null);
                                setSubSelectedAmount(String(food.gramas));
                              }
                            }}
                            title="Adicionar substituto"
                          >
                            <ArrowLeftRight size={13} />
                          </button>
                          <button
                            className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)]"
                            onClick={() => removeFood(meal.key, food.key)}
                            title="Remover alimento"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <SeletorMedidaCaseira
                          alimentoId={food.alimentoId}
                          alimentoNome={food.alimentoNome}
                          medidaId={food.medidaId}
                          medidaDescricao={food.medidaDescricao}
                          quantidadeMedida={food.quantidadeMedida}
                          gramasAtuais={food.gramas}
                          onChange={(selecao) =>
                            updateFoodMedida(meal.key, food.key, selecao)
                          }
                        />
                        {food.substitutos.length > 0 && (
                          <div className="mt-2 space-y-2 border-t border-dashed border-[var(--line)] pt-2">
                            {food.substitutos.map((sub) => {
                              const valoresSub = valoresDaPorcao(
                                sub.por100,
                                sub.gramas,
                              );
                              // Comparação nas porções prescritas de
                              // cada um (critério no shared): diferença
                              // relativa por macro, compatível se todos
                              // ficarem em até 20%.
                              const comparacao = compararSubstituto(
                                valores,
                                valoresSub,
                              );
                              const comparando =
                                comparandoSubKey === sub.key;
                              return (
                                <div
                                  key={sub.key}
                                  className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-2"
                                >
                                  <div className="flex flex-wrap items-center gap-3">
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[11px] font-semibold">
                                        ↳ Substituto: {sub.alimentoNome}
                                      </div>
                                      <div className="mt-1 text-[10px] text-[var(--muted)]">
                                        {valoresSub.energiaKcal === null
                                          ? "—"
                                          : `${fmt(valoresSub.energiaKcal)} kcal`}{" "}
                                        · C{" "}
                                        {valoresSub.carboidratoG === null
                                          ? "—"
                                          : `${fmt(valoresSub.carboidratoG, 1)}g`}{" "}
                                        · P{" "}
                                        {valoresSub.proteinaG === null
                                          ? "—"
                                          : `${fmt(valoresSub.proteinaG, 1)}g`}{" "}
                                        · L{" "}
                                        {valoresSub.lipidiosG === null
                                          ? "—"
                                          : `${fmt(valoresSub.lipidiosG, 1)}g`}
                                      </div>
                                    </div>
                                    <label className="flex items-center gap-1 text-[10px] text-[var(--muted)]">
                                      Porção{" "}
                                      <input
                                        aria-label={`Porção do substituto ${sub.alimentoNome} em gramas`}
                                        type="number"
                                        min="0"
                                        value={sub.gramas}
                                        onChange={(e) =>
                                          updateSubstituteAmount(
                                            meal.key,
                                            food.key,
                                            sub.key,
                                            Number(e.target.value),
                                          )
                                        }
                                        className="w-16 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-[11px] text-[var(--ink)]"
                                      />
                                      <span>g</span>
                                    </label>
                                    {comparacao.compativel && (
                                      <span className="rounded-full bg-[var(--green-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--green-text)]">
                                        ✓ Alimento compatível
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      aria-expanded={comparando}
                                      aria-label={`Comparar porções de ${sub.alimentoNome} com ${food.alimentoNome}`}
                                      onClick={() =>
                                        setComparandoSubKey(
                                          comparando ? null : sub.key,
                                        )
                                      }
                                      className="btn-secondary"
                                    >
                                      comparar
                                    </button>
                                    <button
                                      className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)]"
                                      onClick={() =>
                                        removeSubstitute(
                                          meal.key,
                                          food.key,
                                          sub.key,
                                        )
                                      }
                                      title="Remover substituto"
                                      aria-label={`Remover substituto ${sub.alimentoNome}`}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                  <SeletorMedidaCaseira
                                    alimentoId={sub.alimentoId}
                                    alimentoNome={sub.alimentoNome}
                                    medidaId={sub.medidaId}
                                    medidaDescricao={sub.medidaDescricao}
                                    quantidadeMedida={sub.quantidadeMedida}
                                    gramasAtuais={sub.gramas}
                                    onChange={(selecao) =>
                                      updateSubstituteMedida(
                                        meal.key,
                                        food.key,
                                        sub.key,
                                        selecao,
                                      )
                                    }
                                  />
                                  {comparando && (
                                    <ComparacaoSubstitutoPanel
                                      principalNome={food.alimentoNome}
                                      principalGramas={food.gramas}
                                      substitutoNome={sub.alimentoNome}
                                      substitutoGramas={sub.gramas}
                                      comparacao={comparacao}
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {showSubstitutes?.mealKey === meal.key &&
                          showSubstitutes.itemKey === food.key && (
                            <div className="mt-3 rounded-lg bg-[var(--panel-soft)] p-3">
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
                                    onClick={() => {
                                      setSubSelectedId(item.id);
                                      setSubSelectedMedida(null);
                                    }}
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
                              {subSelectedId && (
                                <SeletorMedidaCaseira
                                  alimentoId={subSelectedId}
                                  alimentoNome={
                                    subResults.find(
                                      (item) => item.id === subSelectedId,
                                    )?.nome ?? "alimento"
                                  }
                                  medidaId={subSelectedMedida?.medidaId ?? null}
                                  medidaDescricao={
                                    subSelectedMedida?.medidaDescricao ?? null
                                  }
                                  quantidadeMedida={
                                    subSelectedMedida?.quantidadeMedida ?? null
                                  }
                                  gramasAtuais={
                                    Number(subSelectedAmount) || null
                                  }
                                  onChange={(selecao) => {
                                    setSubSelectedMedida(
                                      selecao.medidaId ? selecao : null,
                                    );
                                    if (selecao.gramas !== null) {
                                      setSubSelectedAmount(
                                        String(selecao.gramas),
                                      );
                                    }
                                  }}
                                />
                              )}
                              <div className="mt-4 flex items-end gap-3">
                                <div className="flex-1">
                                  <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                                    Porção (g)
                                  </label>
                                  <input
                                    type="number"
                                    min="1"
                                    aria-label="Porção do substituto em gramas"
                                    value={subSelectedAmount}
                                    onChange={(e) => {
                                      setSubSelectedAmount(e.target.value);
                                      // Gramas direto: sai do modo medida.
                                      setSubSelectedMedida(null);
                                    }}
                                    className="form-control"
                                  />
                                </div>
                                <button
                                  onClick={() =>
                                    addSubstitute(meal.key, food.key)
                                  }
                                  className="btn-secondary"
                                  disabled={!subSelectedId}
                                >
                                  <Plus size={12} />
                                  Adicionar substituto
                                </button>
                              </div>
                              <p className="mt-2 text-[10px] text-[var(--muted)]">
                                No botão “comparar”, a comparação é nas
                                porções prescritas de cada alimento: se
                                energia, proteína, carboidrato e lipídios
                                ficarem todos em até 20% de diferença, o
                                substituto ganha a tag “Alimento compatível”.
                                Substitutos ficam salvos no plano e aparecem
                                no prontuário, mas não somam nos macros do
                                plano.
                              </p>
                            </div>
                          )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    onClick={() => {
                      setShowAddFood(meal.key);
                      setFoodQuery("");
                      setFoodResults([]);
                      setSelectedFoodId("");
                      setSelectedMedida(null);
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--line-strong)] py-2.5 text-[11px] font-semibold text-[var(--green-text)] hover:bg-[var(--panel-soft)]"
                  >
                    <Apple size={13} />
                    Adicionar alimento
                  </button>
                  <button
                    onClick={() => {
                      setShowAddMeal(meal.key);
                      setMealQuery("");
                      setMealResults([]);
                      setSelectedMealId("");
                    }}
                    aria-label={`Adicionar refeição em ${meal.nome}`}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--blue-text)] py-2.5 text-[11px] font-semibold text-[var(--blue-text)] hover:bg-[var(--blue-soft)]"
                  >
                    <Utensils size={13} />
                    Adicionar refeição
                  </button>
                </div>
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
                label="Carboidratos"
                value={`${fmt(totaisLocais.carboidratoG, 1)} g`}
              />
              <Derived
                label="Proteínas"
                value={`${fmt(totaisLocais.proteinaG, 1)} g`}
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
                  Busque no catálogo e informe a porção em gramas ou por medida caseira.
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
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                value={foodQuery}
                onChange={(e) => buscarAlimentos(e.target.value)}
                placeholder="Buscar alimento..."
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] py-2 pl-9 pr-3 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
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
                  onClick={() => {
                    setSelectedFoodId(food.id);
                    setSelectedMedida(null);
                  }}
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
            {selectedFoodId && (
              <SeletorMedidaCaseira
                alimentoId={selectedFoodId}
                alimentoNome={
                  foodResults.find((food) => food.id === selectedFoodId)
                    ?.nome ?? "alimento"
                }
                medidaId={selectedMedida?.medidaId ?? null}
                medidaDescricao={selectedMedida?.medidaDescricao ?? null}
                quantidadeMedida={selectedMedida?.quantidadeMedida ?? null}
                gramasAtuais={Number(selectedAmount) || null}
                onChange={(selecao) => {
                  setSelectedMedida(
                    selecao.medidaId ? selecao : null,
                  );
                  if (selecao.gramas !== null) {
                    setSelectedAmount(String(selecao.gramas));
                  }
                }}
              />
            )}
            <div className="mt-4 flex items-end gap-3">
              <div className="flex-1">
                <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                  Porção (g)
                </label>
                <input
                  type="number"
                  min="1"
                  value={selectedAmount}
                  onChange={(e) => {
                    setSelectedAmount(e.target.value);
                    // Gramas direto: sai do modo medida caseira.
                    setSelectedMedida(null);
                  }}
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
      {showAddMeal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251c]/35 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAddMeal(null);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-[var(--panel)] p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-[16px] font-bold">Adicionar refeição</h3>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Busque uma refeição cadastrada. Ela entra como um alimento
                  especial dentro desta refeição do dia, com os alimentos
                  dela e a quantidade ajustável.
                </p>
              </div>
              <button
                onClick={() => setShowAddMeal(null)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
              >
                <X size={17} />
              </button>
            </div>
            <div className="relative mb-3">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                value={mealQuery}
                onChange={(e) => buscarRefeicoes(e.target.value)}
                placeholder="Buscar refeição..."
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] py-2 pl-9 pr-3 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
              />
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {mealLoading && (
                <p className="p-2 text-[11px] text-[var(--muted)]">
                  Buscando…
                </p>
              )}
              {!mealLoading && mealQuery.trim() !== "" && mealResults.length === 0 && (
                <p className="p-2 text-[11px] text-[var(--muted)]">
                  Nenhuma refeição encontrada.
                </p>
              )}
              {mealResults.map((receita) => (
                <button
                  key={receita.id}
                  onClick={() => setSelectedMealId(receita.id)}
                  className={`flex w-full items-center justify-between rounded-lg border p-3 text-left ${selectedMealId === receita.id ? "border-[var(--line-strong)] bg-[var(--green-soft)]" : "border-[var(--line)] hover:bg-[var(--panel-soft)]"}`}
                >
                  <div>
                    <div className="text-[11px] font-semibold">{receita.nome}</div>
                    <div className="mt-1 text-[10px] text-[var(--muted)]">
                      {TYPE_MEAL_LABELS[receita.tipo]}
                      {receita.energiaKcal !== null &&
                        ` · ${fmt(receita.energiaKcal)} kcal`}
                      {receita.itens.length > 0 &&
                        ` · ${receita.itens.length} ${receita.itens.length === 1 ? "alimento" : "alimentos"}`}
                    </div>
                  </div>
                  {selectedMealId === receita.id && (
                    <Check size={15} className="text-[var(--green-text)]" />
                  )}
                </button>
              ))}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                onClick={() => showAddMeal && addMeal(showAddMeal)}
                className="btn-primary"
                disabled={!selectedMealId}
              >
                <Plus size={14} />
                Adicionar ao plano
              </button>
            </div>
            <p className="mt-2 text-[10px] text-[var(--muted)]">
              A refeição entra como um alimento especial dentro da refeição
              do dia: o plano guarda uma cópia dos alimentos, e mudar a
              receita depois não altera este plano.
            </p>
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
      {modalEnviarEmail}
      {pdfPendente && (
        <ModalMedidasCaseirasPdf
          tipo={pdfPendente}
          onCancelar={() => setPdfPendente(null)}
          onConfirmar={(incluirMedidasCaseiras) => {
            const tipo = pdfPendente;
            setPdfPendente(null);
            void baixarPdfPlano(tipo, incluirMedidasCaseiras);
          }}
        />
      )}
      {anotacaoEspecial && especialAnotacao && (
        <ModalAnotacaoEspecial
          key={anotacaoEspecial.itemKey}
          nome={especialAnotacao.nome}
          descricao={especialAnotacao.descricao}
          onFechar={() => setAnotacaoEspecial(null)}
          onSalvar={(texto) => {
            updateEspecialDescricao(
              anotacaoEspecial.mealKey,
              anotacaoEspecial.itemKey,
              texto,
            );
            setAnotacaoEspecial(null);
            notify(
              texto?.trim()
                ? "Anotação salva. Ela sai no PDF do plano."
                : "Anotação removida. Ela não sai mais no PDF.",
            );
          }}
        />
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
      {mostrarSalvo && ultimoSalvoEm && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-[11px] text-[var(--muted)] shadow-lg"
        >
          <Check size={13} className="shrink-0 text-[var(--green-text)]" />
          Salvo às{" "}
          {ultimoSalvoEm.toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
          })}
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
  // Refeições expandidas por modelo (para selecionar) e refeições
  // selecionadas por modelo: todas começam selecionadas.
  const [expandidoId, setExpandidoId] = useState<string | null>(null);
  const [selecionadas, setSelecionadas] = useState<Record<string, string[]>>(
    {},
  );

  useEffect(() => {
    setLoading(true);
    apiRequest<{ modelos: PlanoModeloPage }>(
      "/plan-templates?publicado=true&pageSize=50",
    )
      .then((response) => {
        setModelos(response.modelos.items);
        setSelecionadas(
          Object.fromEntries(
            response.modelos.items.map((modelo) => [
              modelo.id,
              modelo.refeicoes.map((refeicao) => refeicao.id),
            ]),
          ),
        );
      })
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
      const modelo = modelos.find((item) => item.id === modeloId);
      const escolhidas = selecionadas[modeloId] ?? [];
      const parcial =
        modelo !== undefined && escolhidas.length < modelo.refeicoes.length;
      const response = await apiRequest<{
        plano: { planoId: string; nome: string };
      }>(`/plan-templates/${modeloId}/aplicar`, {
        method: "POST",
        // Sem a lista, aplicam-se todas as refeições do modelo; com a
        // lista, só as selecionadas.
        data: parcial ? { pacienteId, refeicaoIds: escolhidas } : { pacienteId },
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
        {modelos.map((modelo) => {
          const escolhidas = selecionadas[modelo.id] ?? [];
          const expandido = expandidoId === modelo.id;
          return (
            <article key={modelo.id} className="panel p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-[13px] font-bold text-[var(--ink)]">
                    {modelo.nome}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                    {modelo.refeicoes.length}{" "}
                    {modelo.refeicoes.length === 1 ? "refeição" : "refeições"}{" "}
                    · {fmt(modelo.totais.energiaKcal)} kcal/dia
                    {modelo.metaKcal
                      ? ` · meta ${fmt(modelo.metaKcal)} kcal`
                      : ""}
                  </p>
                  {modelo.descricao && (
                    <p className="mt-1 text-[11px] text-[var(--ink-soft)]">
                      {modelo.descricao}
                    </p>
                  )}
                </div>
                <button
                  className="btn-primary"
                  disabled={
                    aplicandoId === modelo.id || escolhidas.length === 0
                  }
                  onClick={() => void aplicar(modelo.id, modelo.nome)}
                >
                  <Copy size={14} />
                  Aplicar ao paciente
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  setExpandidoId(expandido ? null : modelo.id)
                }
                aria-expanded={expandido}
                className="mt-3 text-[11px] font-semibold text-[var(--green-text)]"
              >
                {expandido ? "Ocultar refeições" : "Selecionar refeições"} (
                {escolhidas.length} de {modelo.refeicoes.length} selecionadas)
              </button>
              {expandido && (
                <ul className="mt-3 divide-y divide-[var(--line)] border-t border-[var(--line)]">
                  {modelo.refeicoes.map((refeicao) => {
                    const marcada = escolhidas.includes(refeicao.id);
                    return (
                      <li key={refeicao.id} className="py-2">
                        <label className="flex cursor-pointer flex-wrap items-center gap-2 text-[12px]">
                          <input
                            type="checkbox"
                            checked={marcada}
                            onChange={() =>
                              setSelecionadas((current) => ({
                                ...current,
                                [modelo.id]: marcada
                                  ? escolhidas.filter(
                                      (id) => id !== refeicao.id,
                                    )
                                  : [...escolhidas, refeicao.id],
                              }))
                            }
                            className="h-4 w-4 accent-[var(--green)]"
                          />
                          <span className="font-semibold text-[var(--ink)]">
                            {refeicao.nome}
                          </span>
                          <span className="text-[var(--muted)]">
                            {CATEGORIA_LABELS[
                              refeicao.categoria as CategoriaRefeicao
                            ] ?? refeicao.categoria}
                          </span>
                          <span className="ml-auto text-[11px] text-[var(--muted)]">
                            {refeicao.itens.length}{" "}
                            {refeicao.itens.length === 1
                              ? "alimento"
                              : "alimentos"}{" "}
                            · {fmt(refeicao.energiaKcal ?? 0)} kcal
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

const COMPARACAO_LABELS: Record<
  ComparacaoSubstituto["macros"][number]["campo"],
  { rotulo: string; unidade: string; casas: number }
> = {
  energiaKcal: { rotulo: "Energia", unidade: "kcal", casas: 0 },
  proteinaG: { rotulo: "Proteína", unidade: "g", casas: 1 },
  carboidratoG: { rotulo: "Carboidrato", unidade: "g", casas: 1 },
  lipidiosG: { rotulo: "Lipídios", unidade: "g", casas: 1 },
};

/**
 * Comparação substituto × alimento principal (botão "comparar"):
 * macros lado a lado nas porções prescritas de cada um, com a
 * diferença percentual relativa ao principal. Tag "Alimento
 * compatível" quando os quatro macros ficam em até 20% (critério no
 * shared `compararSubstituto`); macro ausente aparece como "—" e
 * bloqueia a tag. Padrão visual do site: escala 11/12px, cores do
 * tema, leitura rápida com a diferença em destaque à direita.
 */
function ComparacaoSubstitutoPanel({
  principalNome,
  principalGramas,
  substitutoNome,
  substitutoGramas,
  comparacao,
}: {
  principalNome: string;
  principalGramas: number;
  substitutoNome: string;
  substitutoGramas: number;
  comparacao: ComparacaoSubstituto;
}) {
  const fmtValor = (valor: number | null, casas: number, unidade: string) =>
    valor === null ? "—" : `${fmt(valor, casas)} ${unidade}`;
  const fmtDiferenca = (diferencaPct: number | null) =>
    diferencaPct === null
      ? "—"
      : `${diferencaPct > 0 ? "+" : ""}${fmt(diferencaPct, 1)}%`;
  return (
    <div className="mt-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-[12px] font-bold">
          {substitutoNome} ({fmt(substitutoGramas)} g) × {principalNome} (
          {fmt(principalGramas)} g)
        </div>
        {comparacao.compativel && (
          <span className="rounded-full bg-[var(--green-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--green-text)]">
            ✓ Alimento compatível
          </span>
        )}
      </div>
      <table className="w-full text-[11px]">
        <thead>
          <tr className="text-left text-[var(--muted)]">
            <th className="py-1 pr-2 font-semibold">Macro</th>
            <th className="py-1 pr-2 text-right font-semibold">
              {principalNome}
            </th>
            <th className="py-1 pr-2 text-right font-semibold">
              {substitutoNome}
            </th>
            <th className="py-1 text-right font-semibold">Diferença</th>
          </tr>
        </thead>
        <tbody>
          {comparacao.macros.map((macro) => {
            const { rotulo, unidade, casas } = COMPARACAO_LABELS[macro.campo];
            const dentro =
              macro.diferencaPct !== null &&
              Math.abs(macro.diferencaPct) <= 20;
            return (
              <tr key={macro.campo} className="border-t border-[var(--line)]">
                <td className="py-1 pr-2 font-semibold">{rotulo}</td>
                <td className="py-1 pr-2 text-right">
                  {fmtValor(macro.principal, casas, unidade)}
                </td>
                <td className="py-1 pr-2 text-right">
                  {fmtValor(macro.substituto, casas, unidade)}
                </td>
                <td
                  className={`py-1 text-right font-semibold ${macro.diferencaPct === null ? "text-[var(--muted)]" : dentro ? "text-[var(--green-text)]" : "text-[var(--amber-text)]"}`}
                >
                  {fmtDiferenca(macro.diferencaPct)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-[var(--muted)]">
        Diferença percentual em relação ao alimento principal, nas porções
        prescritas. Compatível quando energia, proteína, carboidrato e
        lipídios ficam todos em até 20%; macro sem dado aparece como “—” e
        impede a tag.
      </p>
    </div>
  );
}

/**
 * Um "alimento especial" dentro de uma refeição do dia: uma receita que
 * entrou como UM item, com os alimentos dela dentro e a quantidade de
 * cada um ajustável. Os macros do item são a soma dos alimentos na
 * porção — os totais da refeição e do plano não mudam por ele ser um
 * grupo. Remover o item remove a receita inteira do plano.
 */
function EspecialItemRow({
  food,
  onToggle,
  onUpdateAmount,
  onUpdateMedida,
  onRemoveFood,
  onEditarAnotacao,
  onRemove,
}: {
  food: ItemEdit;
  onToggle: () => void;
  onUpdateAmount: (subKey: string, amount: number) => void;
  onUpdateMedida: (subKey: string, selecao: SelecaoMedida) => void;
  onRemoveFood: (subKey: string) => void;
  onEditarAnotacao: () => void;
  onRemove: () => void;
}) {
  const especial = food.refeicaoEspecial;
  if (!especial) return null;
  const valores = valoresDaPorcao(food.por100, food.gramas);
  const anotacao = especial.descricao?.trim() ? especial.descricao : null;
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={especial.expandida}
          aria-label={`${especial.expandida ? "Ocultar" : "Mostrar"} alimentos de ${especial.nome}`}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--blue-soft)] text-[var(--blue-text)]"
        >
          <Utensils size={14} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            {especial.nome}
            <span className="rounded-full bg-[var(--blue-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--blue-text)]">
              Refeição
            </span>
            <span className="text-[10px] font-normal text-[var(--muted)]">
              {food.gramas} g no total
            </span>
          </div>
          <div className="mt-1 text-[10px] text-[var(--muted)]">
            {valores.energiaKcal === null
              ? "—"
              : `${fmt(valores.energiaKcal)} kcal`}{" "}
            · C{" "}
            {valores.carboidratoG === null
              ? "—"
              : `${fmt(valores.carboidratoG, 1)}g`}{" "}
            · P{" "}
            {valores.proteinaG === null
              ? "—"
              : `${fmt(valores.proteinaG, 1)}g`}{" "}
            · L{" "}
            {valores.lipidiosG === null
              ? "—"
              : `${fmt(valores.lipidiosG, 1)}g`}
          </div>
        </div>
        {/*
          Anotação do especial (descricao do snapshot, sai no PDF): o
          ícone fica sempre no item para a anotação ser descobrível e
          editável — discreto (muted) quando não há anotação, para
          adicionar; destacado em âmbar quando há, indicando de relance
          que um texto vai sair no PDF sem poluir a linha com o texto.
          O título mostra a anotação ao passar o mouse; clicar abre o
          modal de edição/remoção.
        */}
        <button
          type="button"
          onClick={onEditarAnotacao}
          aria-label={
            anotacao
              ? `Editar anotação de ${especial.nome}`
              : `Adicionar anotação em ${especial.nome}`
          }
          title={
            anotacao
              ? `Anotação (sai no PDF): ${anotacao}`
              : "Adicionar anotação (sai no PDF)"
          }
          className={
            anotacao
              ? "rounded-md bg-[var(--amber-soft)] p-1.5 text-[var(--amber-text)] hover:bg-[var(--panel)]"
              : "rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--amber-text)]"
          }
        >
          <StickyNote size={13} />
        </button>
        <button
          type="button"
          onClick={onToggle}
          aria-label={`${especial.expandida ? "Ocultar" : "Mostrar"} alimentos de ${especial.nome}`}
          className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--panel)]"
        >
          {especial.expandida ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
        <button
          type="button"
          className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)]"
          onClick={onRemove}
          title="Remover refeição do plano"
          aria-label={`Remover ${especial.nome} do plano`}
        >
          <Trash2 size={13} />
        </button>
      </div>
      {especial.expandida && (
        <div className="mt-2 space-y-2 border-t border-dashed border-[var(--line)] pt-2">
          {especial.itens.map((sub) => {
            const valoresSub = valoresDaPorcao(sub.por100, sub.gramas);
            return (
              <div
                key={sub.key}
                className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2"
              >
                <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold">
                    {sub.alimentoNome}
                  </div>
                  <div className="mt-1 text-[10px] text-[var(--muted)]">
                    {valoresSub.energiaKcal === null
                      ? "—"
                      : `${fmt(valoresSub.energiaKcal)} kcal`}{" "}
                    · C{" "}
                    {valoresSub.carboidratoG === null
                      ? "—"
                      : `${fmt(valoresSub.carboidratoG, 1)}g`}{" "}
                    · P{" "}
                    {valoresSub.proteinaG === null
                      ? "—"
                      : `${fmt(valoresSub.proteinaG, 1)}g`}{" "}
                    · L{" "}
                    {valoresSub.lipidiosG === null
                      ? "—"
                      : `${fmt(valoresSub.lipidiosG, 1)}g`}
                  </div>
                </div>
                <label className="flex items-center gap-1 text-[10px] text-[var(--muted)]">
                  Porção{" "}
                  <input
                    aria-label={`Porção de ${sub.alimentoNome} em gramas`}
                    type="number"
                    min="0"
                    value={sub.gramas}
                    onChange={(e) =>
                      onUpdateAmount(sub.key, Number(e.target.value))
                    }
                    className="w-16 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-[11px] text-[var(--ink)]"
                  />
                  <span>g</span>
                </label>
                <button
                  type="button"
                  className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)]"
                  onClick={() => onRemoveFood(sub.key)}
                  title="Remover alimento da refeição"
                  aria-label={`Remover ${sub.alimentoNome} da refeição`}
                >
                  <Trash2 size={13} />
                </button>
                </div>
                <SeletorMedidaCaseira
                  alimentoId={sub.alimentoId}
                  alimentoNome={sub.alimentoNome}
                  medidaId={sub.medidaId}
                  medidaDescricao={sub.medidaDescricao}
                  quantidadeMedida={sub.quantidadeMedida}
                  gramasAtuais={sub.gramas}
                  onChange={(selecao) => onUpdateMedida(sub.key, selecao)}
                />
              </div>
            );
          })}
          {especial.itens.length === 0 && (
            <p className="text-[10px] leading-5 text-[var(--muted)]">
              Receita preparada: os valores são os gravados na receita.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Modal da anotação do alimento especial: edita o `descricao` do
 * snapshot da receita (o texto que sai no PDF abaixo do item) ou
 * remove a anotação. O rascunho só vira dado ao salvar — ESC, clique
 * fora e Cancelar fecham sem alterar nada; salvar grava no estado
 * editável e o autosave da aba persiste (o PDF gerado da tela já lê o
 * texto novo). Remover é explícito e só aparece quando há anotação.
 *
 * Padrão visual do site (globals.css): `.panel`, `.section-title`
 * (15px), `.section-subtitle` (11px), escala de texto 11/12/13px e
 * `mb-5` entre blocos; ação principal é o botão primário. Um único
 * campo e uma ação principal: nada na tela além do que a decisão pede.
 */
function ModalAnotacaoEspecial({
  nome,
  descricao,
  onSalvar,
  onFechar,
}: {
  nome: string;
  descricao: string | null;
  onSalvar: (texto: string | null) => void;
  onFechar: () => void;
}) {
  const [rascunho, setRascunho] = useState(descricao ?? "");
  const temAnotacao = Boolean(descricao?.trim());
  const semMudanca = rascunho.trim() === (descricao?.trim() ?? "");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onFechar();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onFechar]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251c]/35 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Anotação de ${nome}`}
        className="panel max-h-[90vh] w-full max-w-md overflow-y-auto p-5 shadow-xl"
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h3 className="section-title">Anotação do alimento especial</h3>
            <p className="section-subtitle">
              {nome} · o texto sai no PDF do plano, abaixo do item.
            </p>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
            aria-label="Fechar"
          >
            <X size={17} />
          </button>
        </div>
        <div className="mb-5">
          <label
            htmlFor="anotacao-especial-texto"
            className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]"
          >
            Anotação (sai no PDF)
          </label>
          <textarea
            id="anotacao-especial-texto"
            autoFocus
            rows={3}
            maxLength={255}
            value={rascunho}
            onChange={(e) => setRascunho(e.target.value)}
            placeholder="Ex.: preparar sem sal e servir morno"
            className="w-full resize-none rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] leading-5 text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
          />
          <p className="mt-1 text-right text-[11px] text-[var(--muted)]">
            {rascunho.length}/255
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {temAnotacao ? (
            <button
              type="button"
              onClick={() => onSalvar(null)}
              className="btn-secondary text-[var(--red-text)] hover:bg-[var(--red-soft)]"
            >
              <Trash2 size={14} />
              Remover anotação
            </button>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onFechar} className="btn-secondary">
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => onSalvar(rascunho)}
              disabled={semMudanca}
              className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check size={14} />
              Salvar anotação
            </button>
          </div>
        </div>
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
  fill,
  onChange,
}: {
  label: string;
  value: number;
  color: string;
  // Cor do preenchimento do trilho e do polegar: a mesma cor do macro na
  // barra do Resumo e no MacroResult (verde = carboidratos, âmbar =
  // proteínas, azul = lipídios), via custom property --range-color lida
  // pelo globals.css. Nada de cor nova: só os tokens já usados na tela.
  fill: string;
  onChange: (value: number) => void;
}) {
  // Texto digitado: fica local até confirmar (blur ou Enter), para dar
  // para digitar "1" e depois "10" sem o campo pular no meio da digitação.
  const [texto, setTexto] = useState<string | null>(null);

  function confirmar() {
    if (texto === null) return;
    const numero = Number(texto);
    setTexto(null);
    if (texto.trim() === "" || Number.isNaN(numero)) return;
    onChange(Math.min(100, Math.max(0, Math.round(numero))));
  }

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label className="text-[11px] font-semibold text-[var(--muted)]">
          {label}
        </label>
        <span className="flex items-center gap-1">
          <input
            type="number"
            min="0"
            max="100"
            aria-label={`Distribuição de ${label} em %`}
            value={texto ?? String(value)}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={confirmar}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            className={`w-16 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-right text-[12px] font-bold ${color} outline-none focus:border-[var(--line-strong)]`}
          />
          <span className={`text-[12px] font-bold ${color}`}>%</span>
        </span>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        aria-label={`Distribuição de ${label}`}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        // Posição do preenchimento do trilho: o CSS pinta de
        // var(--range-color) (a cor do macro, via prop `fill`) do início
        // até aqui e de var(--panel-soft) depois. O valor é limitado a
        // 0–100 para o gradiente nunca passar do trilho.
        style={
          {
            "--range-fill": `${Math.min(100, Math.max(0, value))}%`,
            "--range-color": fill,
          } as CSSProperties
        }
        className="w-full"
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
