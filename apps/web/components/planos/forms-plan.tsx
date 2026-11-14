import { useState } from "react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { PatientCreateInput, Sex } from "@nutriapp/shared";
import { convertDateToString, isDateInFuture } from "../../utils/date";

type FormsNewPlanProps = {
  data: any;
  onClose: () => void;
  onCreated?: () => void;
}

interface Meal {
  name: string;
  time: string;
  items: string[];
}
interface FoodPlanTemplate {
  id: number;
  name: string;
  description: string;
  goal: string;
  category: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  meals: Meal[];
  restrictions: string[];
  tags: string[];
  status: 'Publicado' | 'Rascunho';
  uses: number;
  updated: string;
}

const initialTemplates: FoodPlanTemplate[] = [
  {
    id: 1,
    name: 'Ganho de massa — rotina equilibrada',
    description:
      'Estrutura inicial para adultos com foco em aumento de massa muscular e refeições distribuídas ao longo do dia.',
    goal: 'Ganho de massa',
    category: 'Hipertrofia',
    calories: 2600,
    protein: 150,
    carbs: 320,
    fat: 75,
    meals: [
      {
        name: 'Café da manhã',
        time: '07:00',
        items: ['Ovos mexidos', 'Pão integral', 'Banana'],
      },
      {
        name: 'Lanche da manhã',
        time: '10:00',
        items: ['Iogurte natural', 'Aveia'],
      },
      {
        name: 'Almoço',
        time: '12:30',
        items: ['Arroz integral', 'Feijão', 'Frango grelhado', 'Salada'],
      },
      {
        name: 'Lanche da tarde',
        time: '16:00',
        items: ['Vitamina de banana', 'Pasta de amendoim'],
      },
      {
        name: 'Jantar',
        time: '19:30',
        items: ['Batata-doce', 'Peixe grelhado', 'Legumes'],
      },
      { name: 'Ceia', time: '21:30', items: ['Queijo branco', 'Fruta'] },
    ],
    restrictions: [],
    tags: ['6 refeições', 'Alta proteína'],
    status: 'Publicado',
    uses: 18,
    updated: '18 out, 2026',
  },
  {
    id: 2,
    name: 'Ganho de massa — sem leite',
    description:
      'Modelo de referência para hipertrofia com alternativas sem leite e derivados lácteos.',
    goal: 'Ganho de massa',
    category: 'Hipertrofia',
    calories: 2450,
    protein: 145,
    carbs: 300,
    fat: 70,
    meals: [
      {
        name: 'Café da manhã',
        time: '07:00',
        items: ['Ovos mexidos', 'Pão integral', 'Mamão'],
      },
      {
        name: 'Lanche da manhã',
        time: '10:00',
        items: ['Banana', 'Aveia', 'Bebida vegetal'],
      },
      {
        name: 'Almoço',
        time: '12:30',
        items: ['Arroz', 'Feijão', 'Frango grelhado', 'Legumes'],
      },
      {
        name: 'Lanche da tarde',
        time: '16:00',
        items: ['Sanduíche de atum', 'Fruta'],
      },
      {
        name: 'Jantar',
        time: '19:30',
        items: ['Mandioca', 'Carne magra', 'Salada'],
      },
    ],
    restrictions: ['Sem leite e derivados'],
    tags: ['5 refeições', 'Sem lácteos'],
    status: 'Publicado',
    uses: 11,
    updated: '16 out, 2026',
  },
  {
    id: 3,
    name: 'Reeducação alimentar — rotina prática',
    description:
      'Base flexível para organizar refeições simples e favorecer consistência na rotina alimentar.',
    goal: 'Reeducação alimentar',
    category: 'Hábitos',
    calories: 1900,
    protein: 105,
    carbs: 220,
    fat: 60,
    meals: [
      {
        name: 'Café da manhã',
        time: '07:30',
        items: ['Pão integral', 'Ovo', 'Fruta'],
      },
      {
        name: 'Almoço',
        time: '12:00',
        items: ['Arroz', 'Feijão', 'Proteína magra', 'Salada'],
      },
      {
        name: 'Lanche da tarde',
        time: '15:30',
        items: ['Iogurte natural', 'Fruta'],
      },
      { name: 'Jantar', time: '19:00', items: ['Sopa de legumes com frango'] },
    ],
    restrictions: [],
    tags: ['4 refeições', 'Rotina prática'],
    status: 'Publicado',
    uses: 24,
    updated: '14 out, 2026',
  },
  {
    id: 4,
    name: 'Manutenção — rotina vegetariana',
    description:
      'Modelo vegetariano para manutenção de peso, com variedade de fontes de proteína vegetal.',
    goal: 'Manutenção',
    category: 'Vegetariano',
    calories: 2100,
    protein: 95,
    carbs: 275,
    fat: 65,
    meals: [
      {
        name: 'Café da manhã',
        time: '07:30',
        items: ['Aveia', 'Bebida vegetal', 'Fruta'],
      },
      {
        name: 'Almoço',
        time: '12:30',
        items: ['Arroz integral', 'Lentilha', 'Tofu', 'Salada'],
      },
      { name: 'Lanche da tarde', time: '16:00', items: ['Castanhas', 'Fruta'] },
      {
        name: 'Jantar',
        time: '19:30',
        items: ['Grão-de-bico', 'Legumes assados', 'Quinoa'],
      },
    ],
    restrictions: ['Vegetariano'],
    tags: ['4 refeições', 'Vegetariano'],
    status: 'Rascunho',
    uses: 3,
    updated: '12 out, 2026',
  },
  {
    id: 5,
    name: 'Rotina esportiva — treino à tarde',
    description:
      'Distribuição de refeições para rotina com treino no período da tarde; ajustar horários e porções individualmente.',
    goal: 'Performance esportiva',
    category: 'Esportivo',
    calories: 2800,
    protein: 160,
    carbs: 360,
    fat: 75,
    meals: [
      { name: 'Café da manhã', time: '07:00', items: ['Ovos', 'Pão', 'Fruta'] },
      {
        name: 'Almoço',
        time: '12:00',
        items: ['Arroz', 'Feijão', 'Frango', 'Legumes'],
      },
      { name: 'Pré-treino', time: '15:30', items: ['Banana', 'Aveia'] },
      {
        name: 'Pós-treino',
        time: '18:00',
        items: ['Sanduíche de frango', 'Suco natural'],
      },
      { name: 'Jantar', time: '20:00', items: ['Batata', 'Peixe', 'Salada'] },
    ],
    restrictions: [],
    tags: ['5 refeições', 'Treino à tarde'],
    status: 'Publicado',
    uses: 9,
    updated: '10 out, 2026',
  },
];

const goals = [
  'Todos os objetivos',
  'Ganho de massa',
  'Reeducação alimentar',
  'Manutenção',
  'Performance esportiva',
];
const blankTemplate = {
  name: '',
  description: '',
  goal: 'Ganho de massa',
  category: 'Hipertrofia',
  calories: '2000',
  protein: '120',
  carbs: '250',
  fat: '65',
  status: 'Rascunho' as FoodPlanTemplate['status'],
  restrictions: '',
  mealsText:
    'Café da manhã | 07:00 | Ovos, pão e fruta\nAlmoço | 12:30 | Arroz, feijão, proteína e salada\nJantar | 19:30 | Proteína, carboidrato e legumes',
};

const fieldClass =
  'w-full rounded-lg border border-[#e3eae4] bg-white px-3 py-2.5 text-[12px] text-[#304638] outline-none focus:border-[#7fb18e]';
const labelClass = 'mb-1.5 block text-[11px] font-semibold text-[#53665a]';

export function FormsNewPlan( { data, onClose, onCreated }: FormsNewPlanProps ) {
  const [form, setForm] = useState(blankTemplate);
  const [selected, setSelected] = useState<FoodPlanTemplate | null>(null);
  const [templates, setTemplates] = useState(initialTemplates);

  const isEditing = data !== null || data !== undefined;

  async function saveTemplate(e: React.FormEvent<HTMLFormElement>) {
  e.preventDefault();
  const meals: Meal[] = form.mealsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const parts = line.split('|').map((part) => part.trim());
      return {
        name: parts[0] || `Refeição ${index + 1}`,
        time: parts[1] || 'A definir',
        items: (parts[2] || 'Itens a definir')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      };
    });
  const next: FoodPlanTemplate = {
    id: selected?.id ?? Math.max(0, ...templates.map((item) => item.id)) + 1,
    name: form.name.trim(),
    description: form.description.trim(),
    goal: form.goal,
    category: form.category,
    calories: Number(form.calories) || 0,
    protein: Number(form.protein) || 0,
    carbs: Number(form.carbs) || 0,
    fat: Number(form.fat) || 0,
    meals,
    restrictions: form.restrictions
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
    tags: [`${meals.length} refeições`, form.goal],
    status: form.status,
    uses: selected?.uses ?? 0,
    updated: 'Hoje',
  };
  setTemplates((current) =>
    selected
      ? current.map((item) => (item.id === selected.id ? next : item))
      : [next, ...current],
  );
  onClose();
  toast(
    selected
      ? 'Modelo atualizado nesta demonstração.'
      : 'Modelo criado nesta demonstração.',
  );
  //   e.preventDefault();
  //   if (!newName.trim() || loading) return;

  //   if (isDateInFuture(newBirthDate)) {
  //     toast.error("A data de nascimento não pode ser no futuro.");
  //     return;
  //   }

  //   const payload: PatientCreateInput = {
  //     nome: newName.trim(),
  //     dataNascimento: convertDateToString(newBirthDate),
  //     sexo: newSex,
  //     contato: newContact.trim(),
  //     status: "ativo"
  //   };

  //   setLoading(true);
  //   try {
  //     await apiRequest("/patients", { method: "POST", data: payload });
  //     toast.success("Paciente cadastrado com sucesso.");
  //     onCreated?.();
  //     onClose();
  //   } catch (reason) {
  //     toast.error(
  //       reason instanceof Error ? reason.message : "Não foi possível cadastrar o paciente."
  //     );
  //   } finally {
  //     setLoading(false);
  //   }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-plan-title"
      className="my-auto max-h-[92vh] w-full max-w-[760px] overflow-y-auto rounded-2xl border border-[#e8eee9] bg-white p-5 shadow-xl sm:p-6"
    >
      <div className="mb-5 flex items-start justify-between">
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[#7c8c81]">
            BIBLIOTECA DE MODELOS
          </div>
          <h2
            id="template-modal-title"
            className="text-[20px] font-bold text-[#20352c]"
          >
            {isEditing ? 'Editar modelo' : 'Novo modelo alimentar'}
          </h2>
          <p className="mt-1 text-[11px] text-[#87948b]">
            Defina uma estrutura que possa ser adaptada antes de ser
            atribuída a um paciente.
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="p-2 text-[#87948b]"
        >
          <X size={17} />
        </button>
      </div>
      <form onSubmit={saveTemplate} className="space-y-4">
        <label className="block">
          <span className={labelClass}>Nome do modelo *</span>
          <input
            required
            value={form.name}
            onChange={(event) =>
              setForm({ ...form, name: event.target.value })
            }
            placeholder="Ex.: Ganho de massa — sem lactose"
            className={fieldClass}
          />
        </label>
        <label className="block">
          <span className={labelClass}>Descrição</span>
          <textarea
            rows={2}
            value={form.description}
            onChange={(event) =>
              setForm({ ...form, description: event.target.value })
            }
            placeholder="Para que tipo de rotina este modelo serve?"
            className={fieldClass}
          />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>
            <span className={labelClass}>Objetivo principal</span>
            <select
              value={form.goal}
              onChange={(event) =>
                setForm({ ...form, goal: event.target.value })
              }
              className={fieldClass}
            >
              {goals.slice(1).map((item) => (
                <option key={item}>{item}</option>
              ))}
              <option>Emagrecimento</option>
              <option>Saúde e bem-estar</option>
            </select>
          </label>
          <label>
            <span className={labelClass}>Categoria</span>
            <select
              value={form.category}
              onChange={(event) =>
                setForm({ ...form, category: event.target.value })
              }
              className={fieldClass}
            >
              {[
                'Hipertrofia',
                'Hábitos',
                'Vegetariano',
                'Esportivo',
                'Clínico',
                'Rotina prática',
                'Outro',
              ].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
        </div>
        <div>
          <div className={labelClass}>
            Valores nutricionais de referência por dia
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label>
              <span className="mb-1 block text-[10px] text-[#87948b]">
                Energia (kcal)
              </span>
              <input
                type="number"
                min="0"
                value={form.calories}
                onChange={(event) =>
                  setForm({ ...form, calories: event.target.value })
                }
                className={fieldClass}
              />
            </label>
            <label>
              <span className="mb-1 block text-[10px] text-[#87948b]">
                Proteínas (g)
              </span>
              <input
                type="number"
                min="0"
                value={form.protein}
                onChange={(event) =>
                  setForm({ ...form, protein: event.target.value })
                }
                className={fieldClass}
              />
            </label>
            <label>
              <span className="mb-1 block text-[10px] text-[#87948b]">
                Carboidratos (g)
              </span>
              <input
                type="number"
                min="0"
                value={form.carbs}
                onChange={(event) =>
                  setForm({ ...form, carbs: event.target.value })
                }
                className={fieldClass}
              />
            </label>
            <label>
              <span className="mb-1 block text-[10px] text-[#87948b]">
                Gorduras (g)
              </span>
              <input
                type="number"
                min="0"
                value={form.fat}
                onChange={(event) =>
                  setForm({ ...form, fat: event.target.value })
                }
                className={fieldClass}
              />
            </label>
          </div>
          <p className="mt-2 text-[10px] text-[#87948b]">
            Valores informativos do modelo; devem ser recalculados e
            individualizados no plano do paciente.
          </p>
        </div>
        <label className="block">
          <span className={labelClass}>
            Restrições ou marcadores (separados por vírgula)
          </span>
          <input
            value={form.restrictions}
            onChange={(event) =>
              setForm({ ...form, restrictions: event.target.value })
            }
            placeholder="Ex.: sem leite, vegetariano"
            className={fieldClass}
          />
        </label>
        <label className="block">
          <span className={labelClass}>Estrutura de refeições *</span>
          <span className="mb-2 block text-[10px] leading-4 text-[#87948b]">
            Uma por linha no formato: Nome da refeição | horário |
            alimentos separados por vírgula. Você poderá detalhar porções
            na edição individual do plano.
          </span>
          <textarea
            required
            rows={5}
            value={form.mealsText}
            onChange={(event) =>
              setForm({ ...form, mealsText: event.target.value })
            }
            className={`${fieldClass} font-mono text-[11px] leading-5`}
          />
        </label>
        <label className="block">
          <span className={labelClass}>Status do modelo</span>
          <select
            value={form.status}
            onChange={(event) =>
              setForm({
                ...form,
                status: event.target.value as FoodPlanTemplate['status'],
              })
            }
            className={fieldClass}
          >
            <option>Rascunho</option>
            <option>Publicado</option>
          </select>
        </label>
        <div className="flex justify-end gap-2 border-t border-[#edf1ed] pt-4">
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
          >
            Cancelar
          </button>
          <button type="submit" className="btn-primary">
            <Check size={14} />
            {isEditing ? 'Salvar alterações' : 'Salvar modelo'}
          </button>
        </div>
      </form>
    </div>
  );
}