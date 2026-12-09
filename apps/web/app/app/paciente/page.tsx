'use client';

import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Copy,
  Dumbbell,
  Flame,
  HeartPulse,
  Mail,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Target,
  Trash2,
  Utensils,
  Weight,
  X,
  Users,
  Pill,
  Ruler,
  Save,
  Info,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { useHeaderStore } from '../../../stores/header-store';
import { toast } from 'sonner';
import { useModalStore } from '../../../stores/modal-store';
import { apiRequest } from '../../../lib/api';
import { useAuthStore } from '../../../stores/auth-store';
import { getInitials } from '../../../utils/name';
import { usePatientStore } from '../../../stores/patient-store';
import { useSearchParams } from 'next/navigation';
import { PatientRecord } from '@salgaapp/shared';
import { calculateAgeByDate } from '../../../utils/date';
import MedicoesTab from '../../../components/paciente/medicoes';
import { PlanosPacienteTab } from '../../../components/paciente/planos-paciente';

type Tab = 'Resumo' | 'Anamnese' | 'Antropometria' | 'Plano alimentar';
const tabs: Tab[] =[
  'Resumo',
  'Anamnese',
  'Antropometria',
  'Plano alimentar',
]
interface Food {
  id: number;
  name: string;
  amount: number;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
  substitutes: {
    name: string;
    amount: number;
    kcal100: number;
    protein100: number;
    carbs100: number;
    fat100: number;
  }[];
}
interface Meal {
  id: number;
  name: string;
  time: string;
  foods: Food[];
}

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

const patientData = {
  name: 'teste',
  birthday: '14/06/1997',
  sex: 'Feminino',
  email: 'mariana.costa@email.com',
  phone: '(91) 98812-3401',
  target: 'Ganho de massa muscular',
  routine: 'Musculação',
  profession: 'Analista de sistemas',
}

function PatientDetailPageContent() {
  const [tab, setTab] = useState<Tab>('Resumo');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [meals] = useState<Meal[]>(initialMeals);
  const [macroCarbs, setMacroCarbs] = useState(50);
  const [macroProtein, setMacroProtein] = useState(30);
  const [macroFat, setMacroFat] = useState(20);
  const [targetCalories, setTargetCalories] = useState(2450);
  const [activity, setActivity] = useState('Moderadamente ativo');
  const [sport, setSport] = useState('Musculação');
  const [frequency, setFrequency] = useState('4 vezes por semana');
  const [allergies, setAllergies] = useState(['Leite e derivados']);
  const [newAllergy, setNewAllergy] = useState('');
  const [medications, setMedications] = useState(
    'Nenhum medicamento informado.',
  );
  const [precautions, setPrecautions] = useState(
    'Investigar desconforto gastrointestinal em consultas de retorno.',
  );
  // Valores de demonstração da aba Resumo (ainda não ligados a medições reais).
  const [weight] = useState(68.4);
  const [height] = useState(172);
  const [waist] = useState(82);
  const [sleep, setSleep] = useState(7);
  const [water, setWater] = useState(2.0);
  const [patient, setPatient] = useState<PatientRecord>();
  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);

  const [loading, setLoading] = useState(false);

  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);
  const setUser = useAuthStore((state) => state.setUser);
  const user = useAuthStore((state) => state.user);

  const patientId = useSearchParams()?.get('id');

  useEffect(() => {
    setConfig({
      title: "Ficha do paciente",
      actions: (
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setEditing(!editing);
              notify(
                editing
                  ? 'Edição finalizada nesta demonstração.'
                  : 'Campos editáveis habilitados nesta demonstração.',
              );
            }}
            className="btn-secondary"
          >
            <Pencil size={14} />
            {editing ? 'Concluir edição' : 'Editar cadastro'}
          </button>
          <button onClick={printPlan} className="btn-primary">
            <Printer size={15} />
            Imprimir plano
          </button>
        </div>
      )
    });

    return reset;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

  useEffect(() => {
    // privateApp.get("/patients/:id", patients.get);
    setLoading(true);
    apiRequest<{patient: PatientRecord}>(`/patients/${patientId}`).then((response) => {
      setPatient(response.patient);
    }).catch((reason) => {
      toast.error(reason instanceof Error ? reason.message : "Erro ao buscar dados.");
    }).finally(() => {
      setLoading(false);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const total = useMemo(
    () => nutrition(meals.flatMap((meal) => meal.foods)),
    [meals],
  );
  const bmi = weight / Math.pow(height / 100, 2);
  const waistHeightRatio = waist / height;
  const targetMacros = {
    carbs: (targetCalories * macroCarbs) / 100 / 4,
    protein: (targetCalories * macroProtein) / 100 / 4,
    fat: (targetCalories * macroFat) / 100 / 9,
  };

  function notify(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3200);
  }
  function printPlan() {
    window.print();
  }
  function emailPlan() {
    notify(
      'Prévia de envio: conecte o serviço de e-mail para enviar o plano ao paciente.',
    );
  }

  function getSexExtense(sex: string) {
    if (sex.toLowerCase() === 'masculino') return 'Masculino';
    if (sex.toLowerCase() === 'feminino') return 'Feminino';
    return 'Sexo não informado';
  }

  return (
    <div className="min-h-screen bg-[#f7f9f7] text-[#24352b]">
      <main className="main">
        <div className="content">
          <div className="mb-5 flex items-center gap-2 text-[11px] text-[#819087] print:hidden">
            <Link href="/app/pacientes" className="hover:text-[#287653]">
              Pacientes
            </Link>
            <ChevronRight size={13} />
            <span className="text-[#3e5547]">Elienai Soares</span>
          </div>

          <section className="panel p-4 mb-5 overflow-hidden">
            {loading ? (
              <div className="flex h-32 items-center justify-center text-[13px] text-[#65766b]">
                Carregando dados do paciente...
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-5 p-5 md:flex-row md:items-center md:justify-between md:p-6">
                <div className="flex items-start gap-4">
                  <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[#e0eee2] text-[18px] font-bold text-[#36734f]">
                    {getInitials(patient?.nome || 'Paciente não identificado')}
                  </div>
                  <div>
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <h1 className="text-[22px] font-bold tracking-[-.7px]">
                        {patient?.nome}
                      </h1>
                      <span className="pill pill-success">Paciente ativo</span>
                      <span className="pill">Particular</span>
                    </div>
                    <p className="text-[12px] text-[#7c8b81]">
                      {patient?.dataNascimento ? calculateAgeByDate(new Date(patient.dataNascimento)) : 'Idade não informada'} anos · {getSexExtense(patientData.sex)} · Desde 12 mar, 2026
                    </p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-[#65766b]">
                      <span className="inline-flex items-center gap-1.5">
                        <Mail size={13} />
                        {patientData?.email ? patientData.email : 'E-mail não informado'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="font-semibold">☎</span>{patientData?.phone ? patientData.phone : 'Telefone não informado'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays size={13} />
                        Próxima consulta: 23 out, 09:00
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 print:hidden">
                  <button className="btn-secondary" onClick={emailPlan}>
                    <Mail size={14} />
                    Enviar por e-mail
                  </button>
                  <button
                    className="btn-secondary"
                    onClick={() =>
                      notify('Histórico de consultas aberto nesta demonstração.')
                    }
                  >
                    <Clock3 size={14} />
                    Histórico
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 border-t border-[#edf1ed] md:grid-cols-4">
                <div className="border-b border-r border-[#edf1ed] p-4 md:border-b-0">
                  <div className="text-[10px] text-[#87948b]">Objetivo atual</div>
                  <div className="mt-1 text-[13px] font-bold">Ganho de massa</div>
                  <div className="mt-1 text-[10px] text-[#7c8b81]">
                    Revisado em 16 out
                  </div>
                </div>
                <div className="border-b border-[#edf1ed] p-4 md:border-b-0 md:border-r">
                  <div className="text-[10px] text-[#87948b]">Plano vigente</div>
                  <div className="mt-1 text-[13px] font-bold">
                    Hipertrofia · v2
                  </div>
                  <div className="mt-1 text-[10px] text-[#287653]">
                    Em acompanhamento
                  </div>
                </div>
                <div className="border-r border-[#edf1ed] p-4">
                  <div className="text-[10px] text-[#87948b]">
                    Última avaliação
                  </div>
                  <div className="mt-1 text-[13px] font-bold">16 out, 2026</div>
                  <div className="mt-1 text-[10px] text-[#7c8b81]">Há 3 dias</div>
                </div>
                <div className="p-4">
                  <div className="text-[10px] text-[#87948b]">
                    Alertas clínicos
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[13px] font-bold text-[#a35c35]">
                    <AlertTriangle size={14} />
                    Alergia a leite
                  </div>
                  <div className="mt-1 text-[10px] text-[#7c8b81]">
                    Considerar em todas as refeições
                  </div>
                </div>
              </div>
            </>
            )}
          </section>

          <div className="mb-5 flex gap-1 overflow-x-auto border-b border-[#e4ebe5] print:hidden">
            {tabs.map((item) => (
              <button
                key={item}
                onClick={() => setTab(item)}
                className={`whitespace-nowrap border-b-2 px-4 py-3 text-[12px] font-semibold transition ${tab === item ? 'border-[#39835b] text-[#287653]' : 'border-transparent text-[#849188] hover:text-[#3e5547]'}`}
              >
                {item === 'Plano alimentar' && (
                  <Utensils size={14} className="mr-1.5 inline" />
                )}
                {item === 'Antropometria' && (
                  <Ruler size={14} className="mr-1.5 inline" />
                )}
                {item}
              </button>
            ))}
          </div>

          {tab === 'Resumo' && (
            <>
              <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Metric
                  icon={Weight}
                  label="Peso atual"
                  value={`${fmt(weight, 1)} kg`}
                  detail="−0,8 kg desde a última avaliação"
                  trend="down"
                />
                <Metric
                  icon={Activity}
                  label="IMC"
                  value={fmt(bmi, 1)}
                  detail="Faixa de referência: 18,5–24,9"
                  trend="neutral"
                />
                <Metric
                  icon={Flame}
                  label="Gasto energético estimado"
                  value={`${fmt(targetCalories)} kcal`}
                  detail="Meta diária atual do plano"
                  trend="neutral"
                />
                <Metric
                  icon={HeartPulse}
                  label="Relação cintura/altura"
                  value={fmt(waistHeightRatio, 2)}
                  detail={
                    waistHeightRatio < 0.5
                      ? 'Abaixo do ponto de atenção de 0,50'
                      : 'Requer avaliação contextual'
                  }
                  trend={waistHeightRatio < 0.5 ? 'good' : 'warning'}
                />
              </div>
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.15fr_.85fr]">
                <section className="panel p-4">
                  <div className="section-title">
                    Acompanhamento nutricional
                  </div>
                  <div className="section-subtitle">
                    Evolução entre avaliações registradas
                  </div>
                  <div className="mt-5 grid grid-cols-3 gap-3">
                    <div className="rounded-xl bg-[#f6f9f6] p-3">
                      <div className="text-[10px] text-[#819087]">
                        Peso inicial
                      </div>
                      <div className="mt-1 text-[18px] font-bold">
                        71,2{' '}
                        <span className="text-[10px] font-medium text-[#819087]">
                          kg
                        </span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#f6f9f6] p-3">
                      <div className="text-[10px] text-[#819087]">
                        Peso atual
                      </div>
                      <div className="mt-1 text-[18px] font-bold">
                        {fmt(weight, 1)}{' '}
                        <span className="text-[10px] font-medium text-[#819087]">
                          kg
                        </span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#eef7ef] p-3">
                      <div className="text-[10px] text-[#598166]">
                        Variação total
                      </div>
                      <div className="mt-1 text-[18px] font-bold text-[#287653]">
                        −{fmt(71.2 - weight, 1)}{' '}
                        <span className="text-[10px] font-medium">kg</span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 space-y-4">
                    <Progress
                      label="Meta de proteína diária"
                      value={total.protein}
                      target={targetMacros.protein}
                      unit="g"
                    />
                    <Progress
                      label="Meta de carboidratos"
                      value={total.carbs}
                      target={targetMacros.carbs}
                      unit="g"
                    />
                    <Progress
                      label="Meta de lipídios"
                      value={total.fat}
                      target={targetMacros.fat}
                      unit="g"
                    />
                  </div>
                  <p className="mt-4 flex items-start gap-2 rounded-lg border border-[#e6eee7] bg-[#fbfdfb] p-3 text-[10px] leading-5 text-[#7b8a80]">
                    <Info size={14} className="mt-0.5 shrink-0" />
                    Valores do plano são estimativas demonstrativas. A adequação
                    nutricional deve ser revisada pelo profissional antes de
                    prescrever.
                  </p>
                </section>
                <div className="space-y-5">
                  <section className="panel p-4">
                    <div className="mb-4 flex items-center justify-between">
                      <div>
                        <div className="section-title">Resumo clínico</div>
                        <div className="section-subtitle">
                          Informações importantes para a consulta
                        </div>
                      </div>
                      <ShieldAlert size={18} className="text-[#a35c35]" />
                    </div>
                    <div className="space-y-3">
                      <InfoRow
                        icon={AlertTriangle}
                        title="Alergias e intolerâncias"
                        text={allergies.join(', ') || 'Nenhuma informada'}
                        alert={allergies.length > 0}
                      />
                      <InfoRow
                        icon={Pill}
                        title="Medicamentos"
                        text={medications}
                      />
                      <InfoRow
                        icon={Activity}
                        title="Atividade física"
                        text={`${activity} · ${sport}, ${frequency.toLowerCase()}`}
                      />
                      <InfoRow
                        icon={ClipboardList}
                        title="Precauções"
                        text={precautions}
                      />
                    </div>
                    <button
                      onClick={() => setTab('Anamnese')}
                      className="mt-4 text-[11px] font-bold text-[#287653]"
                    >
                      Ver anamnese completa →
                    </button>
                  </section>
                  <section className="panel p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <div>
                        <div className="section-title">Próximos passos</div>
                        <div className="section-subtitle">
                          Para manter o acompanhamento em dia
                        </div>
                      </div>
                      <Sparkles size={17} className="text-[#6a9b78]" />
                    </div>
                    <div className="space-y-3">
                      <Task
                        title="Revisar tolerância ao plano"
                        detail="Próxima consulta · 23 out"
                      />
                      <Task
                        title="Atualizar medidas corporais"
                        detail="Última avaliação · 16 out"
                      />
                      <Task
                        title="Confirmar evolução do treino"
                        detail="Acompanhar frequência semanal"
                      />
                    </div>
                    <button
                      onClick={() =>
                        notify('Lembrete criado nesta demonstração.')
                      }
                      className="btn-secondary mt-4 w-full justify-center"
                    >
                      <Plus size={14} />
                      Adicionar lembrete
                    </button>
                  </section>
                </div>
              </div>
            </>
          )}

          {tab === 'Anamnese' && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_1fr]">
              <section className="panel p-4">
                <SectionHeading
                  icon={Users}
                  title="Dados pessoais"
                  description="Identificação e informações para o atendimento"
                />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field
                    label="Nome completo"
                    value={patient?.nome}
                    editable={editing}
                  />
                  <Field
                    label="Data de nascimento"
                    value={patient?.dataNascimento}
                    editable={editing}
                  />
                  <Field
                    label="Sexo biológico (para fórmulas)"
                    value={patient?.sexo}
                    editable={editing}
                  />
                  <Field
                    label="E-mail"
                    value={patient?.email ?? undefined}
                    editable={editing}
                  />
                  <Field
                    label="Telefone"
                    value={patient?.telefone ?? undefined}
                    editable={editing}
                  />
                  <Field
                    label="Profissão"
                    value={patient?.profissao}
                    editable={editing}
                  />
                  <Field
                    label="Objetivo principal"
                    value={patient?.objetivo}
                    editable={editing}
                  />
                  <Field
                    label="Rotina de trabalho"
                    value={patient?.rotina}
                    editable={editing}
                  />
                </div>
                <div className="mt-4">
                  <label className="mb-1.5 block text-[11px] font-semibold text-[#627368]">
                    Preferências alimentares e rotina
                  </label>
                  <textarea
                    disabled={!editing}
                    defaultValue={patient?.anamnese}
                    className="min-h-24 w-full rounded-lg border border-[#e2e9e3] bg-white p-3 text-[12px] outline-none focus:border-[#72a883] disabled:bg-[#f8faf8]"
                  />
                </div>
              </section>
              <div className="space-y-5">
                <section className="panel p-4">
                  <SectionHeading
                    icon={Dumbbell}
                    title="Atividade física e estilo de vida"
                    description="Dados usados para estimar o gasto energético"
                  />
                  <div className="space-y-4">
                    <div>
                      <label className="mb-1.5 block text-[11px] font-semibold text-[#627368]">
                        Nível de atividade geral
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
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-[11px] font-semibold text-[#627368]">
                          Esporte / atividade
                        </label>
                        <select
                          value={sport}
                          onChange={(e) => setSport(e.target.value)}
                          className="form-control"
                        >
                          <option>Nenhuma</option>
                          <option>Musculação</option>
                          <option>Corrida</option>
                          <option>Natação</option>
                          <option>Ciclismo</option>
                          <option>Cross training</option>
                          <option>Pilates</option>
                          <option>Yoga</option>
                          <option>Esporte coletivo</option>
                          <option>Outra atividade</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1.5 block text-[11px] font-semibold text-[#627368]">
                          Frequência semanal
                        </label>
                        <select
                          value={frequency}
                          onChange={(e) => setFrequency(e.target.value)}
                          className="form-control"
                        >
                          <option>Não pratica</option>
                          <option>1 vez por semana</option>
                          <option>2 vezes por semana</option>
                          <option>3 vezes por semana</option>
                          <option>4 vezes por semana</option>
                          <option>5 vezes por semana</option>
                          <option>6 vezes por semana</option>
                          <option>Todos os dias</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Field
                        label="Duração média (min)"
                        value="60"
                        editable={editing}
                      />
                      <Field
                        label="Tempo sentado / dia"
                        value="8 horas"
                        editable={editing}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-[11px] font-semibold text-[#627368]">
                        Sono e hidratação
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <NumberField
                          label="Sono médio"
                          unit="h/noite"
                          value={sleep}
                          onChange={setSleep}
                          editable={editing}
                        />
                        <NumberField
                          label="Água por dia"
                          unit="L"
                          value={water}
                          onChange={setWater}
                          editable={editing}
                        />
                      </div>
                    </div>
                  </div>
                </section>
                <section className="panel p-4">
                  <SectionHeading
                    icon={ShieldAlert}
                    title="Alergias, medicamentos e precauções"
                    description="Informações críticas que devem acompanhar o plano"
                  />
                  <div className="mb-4 rounded-lg border border-[#f1dfc7] bg-[#fffaf3] p-3">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-[#9a5b28]">
                      <AlertTriangle size={14} />
                      Alergias registradas
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {allergies.map((allergy) => (
                        <span
                          key={allergy}
                          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#9a5b28] ring-1 ring-[#f0d9ba]"
                        >
                          {allergy}
                          <button
                            onClick={() =>
                              setAllergies((current) =>
                                current.filter((item) => item !== allergy),
                              )
                            }
                            aria-label={`Remover ${allergy}`}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <input
                        value={newAllergy}
                        onChange={(e) => setNewAllergy(e.target.value)}
                        placeholder="Adicionar alergia ou intolerância"
                        className="form-control flex-1"
                      />
                      <button
                        onClick={() => {
                          if (newAllergy.trim()) {
                            setAllergies((current) => [
                              ...current,
                              newAllergy.trim(),
                            ]);
                            setNewAllergy('');
                          }
                        }}
                        className="btn-secondary"
                      >
                        <Plus size={13} />
                        Adicionar
                      </button>
                    </div>
                  </div>
                  <div className="mb-4">
                    <label className="mb-1.5 block text-[11px] font-semibold text-[#627368]">
                      Medicamentos em uso
                    </label>
                    <textarea
                      value={medications}
                      onChange={(e) => setMedications(e.target.value)}
                      className="min-h-20 w-full rounded-lg border border-[#e2e9e3] bg-white p-3 text-[12px] outline-none focus:border-[#72a883]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold text-[#627368]">
                      Precauções e observações clínicas
                    </label>
                    <textarea
                      value={precautions}
                      onChange={(e) => setPrecautions(e.target.value)}
                      className="min-h-20 w-full rounded-lg border border-[#e2e9e3] bg-white p-3 text-[12px] outline-none focus:border-[#72a883]"
                    />
                  </div>
                  <p className="mt-3 text-[10px] leading-5 text-[#89968d]">
                    Inclua apenas informações relevantes ao cuidado nutricional.
                    Confirme medicamentos, alergias e restrições com o paciente
                    em cada revisão.
                  </p>
                </section>
              </div>
            </div>
          )}

          {tab === 'Antropometria' && (
            <MedicoesTab pacienteId={patientId ?? ''} />
          )}

          {tab === 'Plano alimentar' && (
            <PlanosPacienteTab pacienteId={patientId ?? ''} />
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="text-[10px] text-[#91a096]">
              Última atualização da ficha: 16 out, 2026
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => notify('Alterações salvas nesta demonstração.')}
                variant="secondary"
              >
                <Save size={14} />
                Salvar alterações
              </Button>
              {tab !== 'Plano alimentar' && (
                <Button
                  onClick={() => setTab('Plano alimentar')}
                  variant="primary"
                >
                  Montar plano alimentar <ChevronRight size={14} />
                </Button>
              )}
            </div>
          </div>
        </div>
      </main>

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
      <style jsx global>{`
        @media print {
          body {
            background: white !important;
          }
          .sidebar,
          .topbar,
          button,
          input,
          select,
          textarea {
            display: none !important;
          }
          .main {
            margin: 0 !important;
            padding: 0 !important;
          }
          .content {
            padding: 0 !important;
          }
        }
        .form-control {
          width: 100%;
          border: 1px solid #e2e9e3;
          border-radius: 8px;
          background: white;
          padding: 9px 10px;
          font-size: 12px;
          color: #324438;
          outline: none;
        }
        .form-control:focus {
          border-color: #72a883;
          box-shadow: 0 0 0 2px #72a88320;
        }
      `}</style>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  detail,
  trend,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  detail: string;
  trend: 'down' | 'neutral' | 'good' | 'warning';
}) {
  const color =
    trend === 'good'
      ? 'text-[#287653]'
      : trend === 'warning'
        ? 'text-[#a35c35]'
        : 'text-[#6d8e76]';
  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[10px] font-medium text-[#849188]">{label}</span>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#eff6f0] text-[#4d8b61]">
          <Icon size={15} />
        </span>
      </div>
      <div className="text-[23px] font-bold tracking-[-.6px]">{value}</div>
      <div
        className={`mt-2 flex items-start gap-1 text-[10px] leading-4 ${color}`}
      >
        {trend === 'down' ? (
          <ArrowDownRight size={12} className="mt-0.5 shrink-0" />
        ) : trend === 'good' ? (
          <CheckCircle2 size={12} className="mt-0.5 shrink-0" />
        ) : trend === 'warning' ? (
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
        ) : null}
        {detail}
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
        <span className="text-[10px] font-medium text-[#65766b]">{label}</span>
        <span className="text-[10px] font-semibold text-[#3e5547]">
          {fmt(value, 1)} / {fmt(target, 1)} {unit}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[#edf1ed]">
        <div
          className="h-full rounded-full bg-[#65a579] transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
function InfoRow({
  icon: Icon,
  title,
  text,
  alert = false,
}: {
  icon: React.ElementType;
  title: string;
  text: string;
  alert?: boolean;
}) {
  return (
    <div className="flex gap-3">
      <div className={`mt-0.5 ${alert ? 'text-[#b57837]' : 'text-[#71917a]'}`}>
        <Icon size={15} />
      </div>
      <div>
        <div className="text-[11px] font-semibold">{title}</div>
        <div
          className={`mt-1 text-[10px] leading-4 ${alert ? 'text-[#a36d36]' : 'text-[#849188]'}`}
        >
          {text}
        </div>
      </div>
    </div>
  );
}
function Task({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 grid h-5 w-5 place-items-center rounded-full border border-[#dce8de] text-[#5a956b]">
        <Check size={11} />
      </span>
      <div>
        <div className="text-[11px] font-semibold">{title}</div>
        <div className="mt-1 text-[10px] text-[#849188]">{detail}</div>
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
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#eff6f0] text-[#39835b]">
        <Icon size={17} />
      </span>
      <div>
        <h2 className="text-[14px] font-bold">{title}</h2>
        <p className="mt-1 text-[10px] leading-4 text-[#849188]">
          {description}
        </p>
      </div>
    </div>
  );
}
function Field({
  label,
  value,
  editable,
}: {
  label: string;
  value: string | undefined;
  editable: boolean;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-[11px] font-semibold text-[#627368]">
        {label}
      </label>
      <input
        defaultValue={value}
        disabled={!editable}
        className="form-control disabled:bg-[#f8faf8] disabled:text-[#617166]"
      />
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
      <label className="mb-1.5 block text-[11px] font-semibold text-[#627368]">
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
          className="form-control pr-12 disabled:bg-[#f8faf8] disabled:text-[#617166]"
        />
        <span className="pointer-events-none absolute right-3 top-2.5 text-[10px] text-[#95a198]">
          {unit}
        </span>
      </div>
    </div>
  );
}

// O `useSearchParams()` da página exige um Suspense boundary para o
// `next build` com `output: 'export'` conseguir pré-renderizar a página
// estática (o id do paciente vem por query string, sem valor em build).
export default function PatientDetailPage() {
  return (
    <Suspense>
      <PatientDetailPageContent />
    </Suspense>
  );
}
