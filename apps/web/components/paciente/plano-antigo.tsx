'use client';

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
} from 'lucide-react';
import { useMemo, useState } from 'react';

// ---------------------------------------------------------------------------
// Aba "Plano alimentar antigo": réplica da aba de demonstração que existia
// na ficha do paciente antes da PR #24 (item 3 do roadmap, 08/12/2026),
// quando a aba passou a usar os dados reais da API. Ela existe só para
// comparação visual com o construtor atual — os dados abaixo são fictícios
// e estáticos (paciente "Mariana Costa", avaliação de 16 out 2026) e nada
// aqui chama a API nem toca nos dados reais do paciente. As edições
// (porções, refeições, substitutos, metas) vivem só em estado local.
// Cores literais da versão antiga foram convertidas para os tokens de tema
// atuais (var(--...)); o layout e o comportamento são os originais.
// ---------------------------------------------------------------------------

interface Substitute {
  name: string;
  amount: number;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
}

interface Food {
  id: number;
  name: string;
  amount: number;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
  substitutes: Substitute[];
}

interface Meal {
  id: number;
  name: string;
  time: string;
  foods: Food[];
}

const foodCatalog = [
  { name: 'Ovo mexido', kcal100: 166, protein100: 11, carbs100: 1.2, fat100: 12 },
  { name: 'Pão integral', kcal100: 253, protein100: 9.4, carbs100: 49, fat100: 3.7 },
  { name: 'Banana', kcal100: 89, protein100: 1.1, carbs100: 22.8, fat100: 0.3 },
  { name: 'Aveia em flocos', kcal100: 394, protein100: 13.9, carbs100: 66.6, fat100: 8.5 },
  { name: 'Arroz cozido', kcal100: 128, protein100: 2.5, carbs100: 28.1, fat100: 0.2 },
  { name: 'Feijão cozido', kcal100: 76, protein100: 4.8, carbs100: 13.6, fat100: 0.5 },
  { name: 'Peito de frango grelhado', kcal100: 159, protein100: 32, carbs100: 0, fat100: 2.5 },
  { name: 'Batata-doce cozida', kcal100: 77, protein100: 0.6, carbs100: 18.4, fat100: 0.1 },
  { name: 'Iogurte vegetal', kcal100: 65, protein100: 2.2, carbs100: 8, fat100: 2.5 },
  { name: 'Mamão', kcal100: 43, protein100: 0.5, carbs100: 10.8, fat100: 0.3 },
  { name: 'Tofu', kcal100: 76, protein100: 8.1, carbs100: 1.9, fat100: 4.8 },
  { name: 'Castanha-do-pará', kcal100: 659, protein100: 14.3, carbs100: 11.7, fat100: 67.1 },
];

const makeFood = (
  name: string,
  amount: number,
  kcal100: number,
  protein100: number,
  carbs100: number,
  fat100: number,
  id: number,
): Food => ({
  id,
  name,
  amount,
  kcal100,
  protein100,
  carbs100,
  fat100,
  substitutes: [],
});

const initialMeals: Meal[] = [
  {
    id: 1,
    name: 'Café da manhã',
    time: '07:00',
    foods: [
      makeFood('Ovo mexido', 100, 166, 11, 1.2, 12, 1),
      makeFood('Pão integral', 60, 253, 9.4, 49, 3.7, 2),
      makeFood('Banana', 80, 89, 1.1, 22.8, 0.3, 3),
    ],
  },
  {
    id: 2,
    name: 'Almoço',
    time: '12:30',
    foods: [
      makeFood('Arroz cozido', 130, 128, 2.5, 28.1, 0.2, 4),
      makeFood('Feijão cozido', 100, 76, 4.8, 13.6, 0.5, 5),
      makeFood('Peito de frango grelhado', 130, 159, 32, 0, 2.5, 6),
    ],
  },
  {
    id: 3,
    name: 'Lanche da tarde',
    time: '16:00',
    foods: [
      makeFood('Iogurte vegetal', 170, 65, 2.2, 8, 2.5, 7),
      makeFood('Aveia em flocos', 25, 394, 13.9, 66.6, 8.5, 8),
    ],
  },
  {
    id: 4,
    name: 'Jantar',
    time: '19:30',
    foods: [
      makeFood('Batata-doce cozida', 180, 77, 0.6, 18.4, 0.1, 9),
      makeFood('Peito de frango grelhado', 120, 159, 32, 0, 2.5, 10),
    ],
  },
];

const fmt = (value: number, digits = 0) =>
  value.toLocaleString('pt-BR', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });

const nutrition = (foods: Food[]) =>
  foods.reduce(
    (total, food) => ({
      kcal: total.kcal + (food.kcal100 * food.amount) / 100,
      protein: total.protein + (food.protein100 * food.amount) / 100,
      carbs: total.carbs + (food.carbs100 * food.amount) / 100,
      fat: total.fat + (food.fat100 * food.amount) / 100,
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );

// Valores fictícios da aba Resumo de demonstração que a aba antiga usava
// para estimar a TMB (paciente mulher, 68,4 kg, 172 cm, 29 anos).
const PESO_DEMO_KG = 68.4;
const ALTURA_DEMO_CM = 172;
const IDADE_DEMO_ANOS = 29;

export function PlanoAntigoTab() {
  const [notice, setNotice] = useState('');
  const [showAddFood, setShowAddFood] = useState<number | null>(null);
  const [foodQuery, setFoodQuery] = useState('');
  const [selectedFood, setSelectedFood] = useState(
    foodCatalog[0]?.name ?? '',
  );
  const [selectedAmount, setSelectedAmount] = useState('100');
  const [showSubstitutes, setShowSubstitutes] = useState<{
    mealId: number;
    foodId: number;
  } | null>(null);
  const [meals, setMeals] = useState<Meal[]>(initialMeals);
  const [newMealName, setNewMealName] = useState('Nova refeição');
  const [newMealTime, setNewMealTime] = useState('20:30');
  const [showNewMeal, setShowNewMeal] = useState(false);
  const [macroCarbs, setMacroCarbs] = useState(50);
  const [macroProtein, setMacroProtein] = useState(30);
  const [macroFat, setMacroFat] = useState(20);
  const [targetCalories, setTargetCalories] = useState(2450);
  const [targetMethod, setTargetMethod] = useState('Harris-Benedict');
  const [activity, setActivity] = useState('Moderadamente ativo');

  const total = useMemo(
    () => nutrition(meals.flatMap((meal) => meal.foods)),
    [meals],
  );
  const macroSum = macroCarbs + macroProtein + macroFat;
  const targetMacros = {
    carbs: (targetCalories * macroCarbs) / 100 / 4,
    protein: (targetCalories * macroProtein) / 100 / 4,
    fat: (targetCalories * macroFat) / 100 / 9,
  };
  const activityFactor =
    activity === 'Sedentário'
      ? 1.2
      : activity === 'Levemente ativo'
        ? 1.375
        : activity === 'Moderadamente ativo'
          ? 1.55
          : activity === 'Muito ativo'
            ? 1.725
            : 1.9;
  const basalEnergy =
    targetMethod === 'Mifflin-St Jeor'
      ? 10 * PESO_DEMO_KG + 6.25 * ALTURA_DEMO_CM - 5 * IDADE_DEMO_ANOS - 161
      : 447.593 +
        9.247 * PESO_DEMO_KG +
        3.098 * ALTURA_DEMO_CM -
        4.33 * IDADE_DEMO_ANOS;
  const estimatedEnergy = basalEnergy * activityFactor;
  const mealTotals = useMemo(
    () => meals.map((meal) => ({ ...meal, total: nutrition(meal.foods) })),
    [meals],
  );
  const filteredFoods = foodCatalog.filter((food) =>
    food.name
      .toLocaleLowerCase('pt-BR')
      .includes(foodQuery.toLocaleLowerCase('pt-BR')),
  );

  function notify(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3200);
  }

  function addFood(mealId: number) {
    const catalogFood = foodCatalog.find((food) => food.name === selectedFood);
    if (!catalogFood) return;
    const food = makeFood(
      catalogFood.name,
      Math.max(1, Number(selectedAmount) || 100),
      catalogFood.kcal100,
      catalogFood.protein100,
      catalogFood.carbs100,
      catalogFood.fat100,
      Date.now(),
    );
    setMeals((current) =>
      current.map((meal) =>
        meal.id === mealId ? { ...meal, foods: [...meal.foods, food] } : meal,
      ),
    );
    setShowAddFood(null);
    setFoodQuery('');
    setSelectedAmount('100');
    notify(`${food.name} adicionado à refeição.`);
  }

  function updateFoodAmount(mealId: number, foodId: number, amount: number) {
    setMeals((current) =>
      current.map((meal) =>
        meal.id !== mealId
          ? meal
          : {
              ...meal,
              foods: meal.foods.map((food) =>
                food.id === foodId
                  ? { ...food, amount: Math.max(0, amount) }
                  : food,
              ),
            },
      ),
    );
  }

  function removeFood(mealId: number, foodId: number) {
    setMeals((current) =>
      current.map((meal) =>
        meal.id === mealId
          ? { ...meal, foods: meal.foods.filter((food) => food.id !== foodId) }
          : meal,
      ),
    );
  }

  function addSubstitute(mealId: number, foodId: number, name: string) {
    const source = foodCatalog.find((food) => food.name === name);
    if (!source) return;
    setMeals((current) =>
      current.map((meal) =>
        meal.id !== mealId
          ? meal
          : {
              ...meal,
              foods: meal.foods.map((food) =>
                food.id !== foodId
                  ? food
                  : {
                      ...food,
                      substitutes: [
                        ...food.substitutes,
                        {
                          name: source.name,
                          amount: food.amount,
                          kcal100: source.kcal100,
                          protein100: source.protein100,
                          carbs100: source.carbs100,
                          fat100: source.fat100,
                        },
                      ],
                    },
              ),
            },
      ),
    );
    setShowSubstitutes(null);
    notify('Substituto adicionado para comparação nutricional.');
  }

  function createMeal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newMealName.trim()) return;
    setMeals((current) =>
      [
        ...current,
        {
          id: Date.now(),
          name: newMealName.trim(),
          time: newMealTime,
          foods: [],
        },
      ].sort((a, b) => a.time.localeCompare(b.time)),
    );
    setShowNewMeal(false);
    setNewMealName('Nova refeição');
    notify(
      'Refeição criada. Adicione os alimentos para calcular os valores nutricionais.',
    );
  }

  function printPlan() {
    window.print();
  }

  function emailPlan() {
    notify(
      'Prévia de envio: conecte o serviço de e-mail para enviar o plano ao paciente.',
    );
  }

  return (
    <div className="space-y-5">
      <section className="panel p-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Utensils size={17} className="text-[var(--green-text)]" />
              <h2 className="text-[15px] font-bold">
                Plano alimentar individual
              </h2>
              <span className="rounded-full bg-[var(--green-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--green-text)]">
                Rascunho editável
              </span>
              <span className="rounded-full bg-[var(--amber-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--amber-text)]">
                Versão antiga · dados fictícios
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Personalizado para Mariana Costa · baseado na avaliação de 16
              out, 2026
            </p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              className="btn-secondary"
              onClick={() =>
                notify(
                  'Selecione um modelo na seção Planos alimentares para aplicar como ponto de partida.',
                )
              }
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
              {fmt(targetCalories)}{' '}
              <span className="text-[10px] font-medium">kcal</span>
            </div>
          </div>
          <div className="rounded-xl bg-[var(--panel-soft)] p-3">
            <div className="text-[10px] text-[var(--muted)]">
              Energia distribuída
            </div>
            <div className="mt-1 text-[18px] font-bold">
              {fmt(total.kcal)}{' '}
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
              className={`mt-1 text-[18px] font-bold ${Math.abs(total.kcal - targetCalories) / targetCalories <= 0.1 ? 'text-[var(--green-text)]' : 'text-[var(--amber-text)]'}`}
            >
              {total.kcal - targetCalories > 0 ? '+' : ''}
              {fmt(total.kcal - targetCalories)}{' '}
              <span className="text-[10px] font-medium">kcal</span>
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          <Progress
            label={`Carboidratos · ${macroCarbs}%`}
            value={total.carbs}
            target={targetMacros.carbs}
            unit="g"
          />
          <Progress
            label={`Proteínas · ${macroProtein}%`}
            value={total.protein}
            target={targetMacros.protein}
            unit="g"
          />
          <Progress
            label={`Lipídios · ${macroFat}%`}
            value={total.fat}
            target={targetMacros.fat}
            unit="g"
          />
        </div>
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
              value={targetMethod}
              onChange={(e) => setTargetMethod(e.target.value)}
              className="form-control"
            >
              <option>Harris-Benedict</option>
              <option>Mifflin-St Jeor</option>
              <option>Meta definida pelo profissional</option>
            </select>
          </div>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <NumberField
              label="Meta energética"
              unit="kcal/dia"
              value={targetCalories}
              onChange={setTargetCalories}
            />
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                Nível de atividade
              </label>
              <select
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                className="form-control"
              >
                <option>Sedentário</option>
                <option>Levemente ativo</option>
                <option>Moderadamente ativo</option>
                <option>Muito ativo</option>
                <option>Extremamente ativo</option>
              </select>
            </div>
          </div>
          <div className="mb-4 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] text-[var(--muted)]">
                  Estimativa pela fórmula selecionada · fator{' '}
                  {fmt(activityFactor, 3)}
                </div>
                <div className="mt-1 text-[12px] font-semibold">
                  Metabolismo basal: {fmt(basalEnergy)} kcal/dia
                </div>
                <div className="mt-1 text-[12px] font-bold text-[var(--green-text)]">
                  Gasto diário estimado: {fmt(estimatedEnergy)} kcal
                </div>
              </div>
              <button
                onClick={() =>
                  setTargetCalories(Math.round(estimatedEnergy))
                }
                className="btn-secondary"
              >
                Aplicar estimativa
              </button>
            </div>
          </div>
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-bold">
              Distribuição de energia
            </span>
            <span
              className={`text-[11px] font-bold ${macroSum === 100 ? 'text-[var(--green-text)]' : 'text-[var(--amber-text)]'}`}
            >
              {macroSum}%{' '}
              {macroSum === 100 ? '· equilibrado' : '· deve totalizar 100%'}
            </span>
          </div>
          <div className="mb-4 flex h-3 overflow-hidden rounded-full bg-[var(--panel-soft)]">
            <div
              className="bg-[var(--green)]"
              style={{
                width: `${(macroCarbs / Math.max(macroSum, 1)) * 100}%`,
              }}
            />
            <div
              className="bg-[var(--amber)]"
              style={{
                width: `${(macroProtein / Math.max(macroSum, 1)) * 100}%`,
              }}
            />
            <div
              className="bg-[var(--blue)]"
              style={{
                width: `${(macroFat / Math.max(macroSum, 1)) * 100}%`,
              }}
            />
          </div>
          <div className="space-y-4">
            <MacroSlider
              label="Carboidratos"
              value={macroCarbs}
              color="text-[var(--green-text)]"
              onChange={setMacroCarbs}
            />
            <MacroSlider
              label="Proteínas"
              value={macroProtein}
              color="text-[var(--amber-text)]"
              onChange={setMacroProtein}
            />
            <MacroSlider
              label="Lipídios"
              value={macroFat}
              color="text-[var(--blue-text)]"
              onChange={setMacroFat}
            />
          </div>
          <div className="mt-5 space-y-2">
            <MacroResult
              label="Carboidratos"
              percent={macroCarbs}
              grams={targetMacros.carbs}
              kcal={(targetCalories * macroCarbs) / 100}
              color="bg-[var(--green)]"
            />
            <MacroResult
              label="Proteínas"
              percent={macroProtein}
              grams={targetMacros.protein}
              kcal={(targetCalories * macroProtein) / 100}
              color="bg-[var(--amber)]"
            />
            <MacroResult
              label="Lipídios"
              percent={macroFat}
              grams={targetMacros.fat}
              kcal={(targetCalories * macroFat) / 100}
              color="bg-[var(--blue)]"
            />
          </div>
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
                por porção.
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
            <div key={meal.id} className="panel p-4 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green-text)]">
                    <Utensils size={16} />
                  </div>
                  <div>
                    <div className="text-[12px] font-bold">{meal.name}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--muted)]">
                      <Clock3 size={11} />
                      {meal.time} · {meal.foods.length} alimentos
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[13px] font-bold">
                      {fmt(meal.total.kcal)} kcal
                    </div>
                    <div className="text-[10px] text-[var(--muted)]">
                      P {fmt(meal.total.protein, 1)}g · C{' '}
                      {fmt(meal.total.carbs, 1)}g · L{' '}
                      {fmt(meal.total.fat, 1)}g
                    </div>
                  </div>
                  <button
                    aria-label="Remover refeição"
                    onClick={() => {
                      setMeals((current) =>
                        current.filter((item) => item.id !== meal.id),
                      );
                      notify('Refeição removida.');
                    }}
                    className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)] print:hidden"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="p-4">
                <div className="space-y-2">
                  {meal.foods.map((food) => (
                    <div
                      key={food.id}
                      className="rounded-lg border border-[var(--line)] p-3"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold">
                            {food.name}
                          </div>
                          <div className="mt-1 text-[10px] text-[var(--muted)]">
                            {fmt((food.kcal100 * food.amount) / 100)} kcal · P{' '}
                            {fmt((food.protein100 * food.amount) / 100, 1)}g · C{' '}
                            {fmt((food.carbs100 * food.amount) / 100, 1)}g · L{' '}
                            {fmt((food.fat100 * food.amount) / 100, 1)}g
                          </div>
                        </div>
                        <label className="flex items-center gap-1 text-[10px] text-[var(--muted)]">
                          Porção{' '}
                          <input
                            aria-label={`Porção de ${food.name} em gramas`}
                            type="number"
                            min="0"
                            value={food.amount}
                            onChange={(e) =>
                              updateFoodAmount(
                                meal.id,
                                food.id,
                                Number(e.target.value),
                              )
                            }
                            className="w-16 rounded-md border border-[var(--line)] px-2 py-1 text-[11px] text-[var(--ink)] print:hidden"
                          />
                          <span className="hidden print:inline">
                            {food.amount} g
                          </span>
                          <span>g</span>
                        </label>
                        <button
                          className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--green-soft)] hover:text-[var(--green-text)] print:hidden"
                          onClick={() =>
                            setShowSubstitutes(
                              showSubstitutes?.foodId === food.id
                                ? null
                                : { mealId: meal.id, foodId: food.id },
                            )
                          }
                          title="Adicionar substituto"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)] print:hidden"
                          onClick={() => removeFood(meal.id, food.id)}
                          title="Remover alimento"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      {food.substitutes.length > 0 && (
                        <div className="mt-2 space-y-1 border-t border-dashed border-[var(--line)] pt-2">
                          {food.substitutes.map((sub, i) => {
                            const kcalDiff =
                              Math.abs(sub.kcal100 - food.kcal100) /
                              Math.max(food.kcal100, 1);
                            const pDiff =
                              Math.abs(sub.protein100 - food.protein100) /
                              Math.max(food.protein100, 1);
                            const cDiff =
                              Math.abs(sub.carbs100 - food.carbs100) /
                              Math.max(food.carbs100, 1);
                            const fDiff =
                              Math.abs(sub.fat100 - food.fat100) /
                              Math.max(food.fat100, 1);
                            const compatible = [
                              kcalDiff,
                              pDiff,
                              cDiff,
                              fDiff,
                            ].every((diff) => diff <= 0.2);
                            return (
                              <div
                                key={`${sub.name}-${i}`}
                                className="flex flex-wrap items-center justify-between gap-2 text-[10px]"
                              >
                                <span className="text-[var(--ink-soft)]">
                                  ↳ Substituto: {sub.name} ({fmt(sub.amount)}{' '}
                                  g)
                                </span>
                                <span
                                  className={`rounded-full px-2 py-1 font-semibold ${compatible ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : 'bg-[var(--amber-soft)] text-[var(--amber-text)]'}`}
                                >
                                  {compatible
                                    ? '✓ Alimento compatível'
                                    : 'Comparar porções'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {showSubstitutes?.mealId === meal.id &&
                        showSubstitutes.foodId === food.id && (
                          <div className="mt-3 rounded-lg bg-[var(--panel-soft)] p-3 print:hidden">
                            <div className="mb-2 text-[10px] font-bold">
                              Adicionar alimento substituto
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <select
                                value={selectedFood}
                                onChange={(e) =>
                                  setSelectedFood(e.target.value)
                                }
                                className="form-control min-w-0 flex-1"
                              >
                                {foodCatalog
                                  .filter((item) => item.name !== food.name)
                                  .map((item) => (
                                    <option key={item.name}>{item.name}</option>
                                  ))}
                              </select>
                              <button
                                onClick={() =>
                                  addSubstitute(
                                    meal.id,
                                    food.id,
                                    selectedFood,
                                  )
                                }
                                className="btn-secondary"
                              >
                                <Plus size={12} />
                                Comparar
                              </button>
                            </div>
                            <p className="mt-2 text-[10px] text-[var(--muted)]">
                              A compatibilidade usa uma tolerância
                              demonstrativa de ±20% em energia e
                              macronutrientes por 100 g. A porção equivalente
                              deve ser revisada pelo nutricionista.
                            </p>
                          </div>
                        )}
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => {
                    setShowAddFood(meal.id);
                    setSelectedFood(foodCatalog[0]?.name ?? '');
                  }}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--line-strong)] py-2.5 text-[11px] font-semibold text-[var(--green-text)] hover:bg-[var(--panel-soft)] print:hidden"
                >
                  <Plus size={13} />
                  Adicionar alimento
                </button>
              </div>
            </div>
          ))}
          <section className="panel p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-[12px] font-bold">
                Total diário do plano
              </div>
              <div className="text-[17px] font-bold text-[var(--green-text)]">
                {fmt(total.kcal)} kcal
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Derived label="Proteínas" value={`${fmt(total.protein, 1)} g`} />
              <Derived
                label="Carboidratos"
                value={`${fmt(total.carbs, 1)} g`}
              />
              <Derived label="Lipídios" value={`${fmt(total.fat, 1)} g`} />
            </div>
            <div className="mt-3 flex items-start gap-2 text-[10px] leading-5 text-[var(--muted)]">
              <Info size={13} className="mt-0.5 shrink-0" />
              Valores calculados com os dados de demonstração do catálogo de
              alimentos. Confira a base nutricional e as quantidades antes de
              emitir o plano.
            </div>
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
                  Selecione um item do catálogo e informe a porção em gramas.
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
                onChange={(e) => setFoodQuery(e.target.value)}
                placeholder="Buscar alimento..."
                className="form-control pl-9"
              />
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {filteredFoods.map((food) => (
                <button
                  key={food.name}
                  onClick={() => setSelectedFood(food.name)}
                  className={`flex w-full items-center justify-between rounded-lg border p-3 text-left ${selectedFood === food.name ? 'border-[var(--line-strong)] bg-[var(--green-soft)]' : 'border-[var(--line)] hover:bg-[var(--panel-soft)]'}`}
                >
                  <div>
                    <div className="text-[11px] font-semibold">
                      {food.name}
                    </div>
                    <div className="mt-1 text-[10px] text-[var(--muted)]">
                      {food.kcal100} kcal/100 g · P {food.protein100} g
                    </div>
                  </div>
                  {selectedFood === food.name && (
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
            <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
              Nome da refeição
            </label>
            <input
              required
              value={newMealName}
              onChange={(e) => setNewMealName(e.target.value)}
              className="form-control mb-4"
            />
            <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
              Horário
            </label>
            <input
              required
              type="time"
              value={newMealTime}
              onChange={(e) => setNewMealTime(e.target.value)}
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
          <button onClick={() => setNotice('')} className="ml-2 text-white/70">
            <X size={14} />
          </button>
        </div>
      )}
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
  step = '1',
  editable = true,
}: {
  label: string;
  unit: string;
  value: number;
  onChange: (value: number) => void;
  step?: string;
  editable?: boolean;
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
          onChange={(e) => onChange(Number(e.target.value))}
          disabled={!editable}
          className="form-control pr-12 disabled:bg-[var(--panel-soft)] disabled:text-[var(--ink-soft)]"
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
          {label}{' '}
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
