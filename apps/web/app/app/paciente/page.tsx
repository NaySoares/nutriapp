'use client';

import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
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
import { Suspense, useEffect, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { useHeaderStore } from '../../../stores/header-store';
import { toast } from 'sonner';
import { useModalStore } from '../../../stores/modal-store';
import { apiRequest } from '../../../lib/api';
import { useAuthStore } from '../../../stores/auth-store';
import { getInitials } from '../../../utils/name';
import { usePatientStore } from '../../../stores/patient-store';
import { useSearchParams } from 'next/navigation';
import {
  AppointmentRecord,
  CLASSIFICACAO_IMC_LABELS,
  DISTRIBUICAO_MACROS_PADRAO,
  MeasurementRecord,
  metasMacros,
  PatientRecord,
  PlanoPacientePage,
  PlanoPacienteRecord,
  Sex,
  UPCOMING_STATUSES,
} from '@salgaapp/shared';
import {
  calculateAgeByDate,
  formatarDataNascimento,
  parseDataPaciente,
} from '../../../utils/date';
import { InputSex } from '../../../components/ui/input';
import MedicoesTab from '../../../components/paciente/medicoes';
import { PlanosPacienteTab } from '../../../components/paciente/planos-paciente';
import { PlanoAntigoTab } from '../../../components/paciente/plano-antigo';

type Tab =
  | 'Resumo'
  | 'Anamnese'
  | 'Antropometria'
  | 'Plano alimentar'
  | 'Plano alimentar antigo';
const tabs: Tab[] =[
  'Resumo',
  'Anamnese',
  'Antropometria',
  'Plano alimentar',
  'Plano alimentar antigo',
]
const fmt = (value: number, digits = 0) =>
  value.toLocaleString('pt-BR', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });

/** "AAAA-MM-DD" → data local (evita o dia anterior pelo UTC da meia-noite). */
const formatarDataCurta = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString('pt-BR');

const diasAtras = (value: string): string => {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const data = new Date(`${value}T00:00:00`);
  const dias = Math.round((hoje.getTime() - data.getTime()) / 86400000);
  if (dias <= 0) return 'hoje';
  if (dias === 1) return 'há 1 dia';
  return `há ${dias} dias`;
};

function PatientDetailPageContent() {
  const [tab, setTab] = useState<Tab>('Resumo');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  // Dados reais da aba Resumo: medições, planos e próxima consulta.
  const [medicoes, setMedicoes] = useState<MeasurementRecord[]>([]);
  const [planos, setPlanos] = useState<PlanoPacienteRecord[]>([]);
  const [proximaConsulta, setProximaConsulta] =
    useState<AppointmentRecord | null>(null);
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
  const [sleep, setSleep] = useState(7);
  const [water, setWater] = useState(2.0);
  const [patient, setPatient] = useState<PatientRecord>();
  // Sexo biológico da aba Anamnese: o dropdown (InputSex) é controlado,
  // então o valor vive em estado local e é sincronizado quando o paciente
  // carrega — antes disso não há valor válido para exibir.
  const [sexo, setSexo] = useState<Sex>('F');

  useEffect(() => {
    if (patient) setSexo(patient.sexo);
  }, [patient]);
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
    // Sem id na URL não há ficha para buscar: antes, a página pedia
    // GET /patients/null e a API devolvia 400 ("Os dados enviados são
    // inválidos.") — era o erro ao abrir a ficha pela Agenda, cujo botão
    // "Abrir Ficha" navegava sem o id do paciente.
    if (!patientId) {
      setLoading(false);
      notify('Nenhum paciente selecionado. Volte à lista de pacientes.');
      return;
    }
    // privateApp.get("/patients/:id", patients.get);
    setLoading(true);
    apiRequest<{paciente: PatientRecord}>(`/patients/${patientId}`).then((response) => {
      setPatient(response.paciente);
    }).catch((reason) => {
      toast.error(reason instanceof Error ? reason.message : "Erro ao buscar dados.");
    }).finally(() => {
      setLoading(false);
    });
    if (patientId) {
      apiRequest<{ medicoes: MeasurementRecord[] }>(
        `/patients/${patientId}/measurements`,
      )
        .then((response) => setMedicoes(response.medicoes))
        .catch(() => setMedicoes([]));
      apiRequest<{ planos: PlanoPacientePage }>(`/patients/${patientId}/plans`)
        .then((response) => setPlanos(response.planos.items))
        .catch(() => setPlanos([]));
      apiRequest<{ agendamentos: AppointmentRecord[] }>("/appointments")
        .then((response) => {
          const hoje = new Date().toISOString().slice(0, 10);
          const proximas = response.agendamentos
            .filter(
              (agendamento) =>
                agendamento.pacienteId === patientId &&
                (UPCOMING_STATUSES as readonly string[]).includes(
                  agendamento.status,
                ) &&
                agendamento.data >= hoje,
            )
            .sort((a, b) =>
              a.data === b.data
                ? a.horario.localeCompare(b.horario)
                : a.data.localeCompare(b.data),
            );
          setProximaConsulta(proximas[0] ?? null);
        })
        .catch(() => setProximaConsulta(null));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A lista de medições vem ordenada por data desc; a de planos, por atualização desc.
  const ultimaMedicao = medicoes[0] ?? null;
  // A data de nascimento chega em DD/MM/AAAA (API) ou AAAA-MM-DD (seed):
  // `new Date()` direto quebra no formato brasileiro (idade NaN).
  const dataNascimento = parseDataPaciente(patient?.dataNascimento);
  const primeiraMedicao =
    medicoes.length > 0 ? medicoes[medicoes.length - 1] : null;
  const medicaoAnterior = medicoes[1] ?? null;
  const ultimoPlano = planos[0] ?? null;
  const alvoKcal = ultimoPlano?.metaKcal ?? ultimaMedicao?.getKcal ?? null;
  const distribuicao =
    ultimoPlano?.distribuicaoMacros ?? { ...DISTRIBUICAO_MACROS_PADRAO };
  const metas = alvoKcal !== null ? metasMacros(alvoKcal, distribuicao) : null;
  const cinturaCm = ultimaMedicao?.circunferencias?.cintura;
  const relacaoCinturaAltura =
    ultimaMedicao && cinturaCm ? cinturaCm / ultimaMedicao.alturaCm : null;
  const variacaoPeso =
    ultimaMedicao && medicaoAnterior
      ? ultimaMedicao.pesoKg - medicaoAnterior.pesoKg
      : null;
  const variacaoTotal =
    ultimaMedicao && primeiraMedicao
      ? ultimaMedicao.pesoKg - primeiraMedicao.pesoKg
      : null;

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
    if (sex === 'M' || sex.toLowerCase() === 'masculino') return 'Masculino';
    if (sex === 'F' || sex.toLowerCase() === 'feminino') return 'Feminino';
    return 'Sexo não informado';
  }

  return (
    <div className="min-h-screen bg-[var(--panel-soft)] text-[var(--ink-soft)]">
      <main className="main">
        <div className="content">
          <div className="mb-5 flex items-center gap-2 text-[11px] text-[var(--muted)] print:hidden">
            <Link href="/app/pacientes" className="hover:text-[var(--green-text)]">
              Pacientes
            </Link>
            <ChevronRight size={13} />
            <span className="text-[var(--ink-soft)]">{patient?.nome ?? 'Paciente'}</span>
          </div>

          <section className="panel p-4 mb-5 overflow-hidden">
            {loading ? (
              <div className="flex h-32 items-center justify-center text-[13px] text-[var(--ink-soft)]">
                Carregando dados do paciente...
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-5 p-5 md:flex-row md:items-center md:justify-between md:p-6">
                <div className="flex items-start gap-4">
                  <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[var(--green-soft)] text-[18px] font-bold text-[var(--green-text)]">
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
                    <p className="text-[12px] text-[var(--muted)]">
                      {dataNascimento ? calculateAgeByDate(dataNascimento) : 'Idade não informada'} anos · {patient ? getSexExtense(patient.sexo) : 'Sexo não informado'} · Desde {patient?.criadoEm ? new Date(patient.criadoEm).toLocaleDateString('pt-BR') : '—'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-[var(--ink-soft)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Mail size={13} />
                        {patient?.email ? patient.email : 'E-mail não informado'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="font-semibold">☎</span>{patient?.telefone ? patient.telefone : 'Telefone não informado'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays size={13} />
                        {proximaConsulta
                          ? `Próxima consulta: ${formatarDataCurta(proximaConsulta.data)}, ${proximaConsulta.horario}`
                          : 'Nenhuma consulta agendada'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 print:hidden">
                  <button className="btn-secondary" onClick={emailPlan}>
                    <Mail size={14} />
                    Enviar por e-mail
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 border-t border-[var(--line)] md:grid-cols-4">
                <div className="border-b border-r border-[var(--line)] p-4 md:border-b-0">
                  <div className="text-[10px] text-[var(--muted)]">Objetivo atual</div>
                  <div className="mt-1 text-[13px] font-bold">{patient?.objetivo ?? 'Não informado'}</div>
                  <div className="mt-1 text-[10px] text-[var(--muted)]">
                    {patient?.objetivo ? 'Definido no cadastro' : 'Informe no cadastro'}
                  </div>
                </div>
                <div className="border-b border-[var(--line)] p-4 md:border-b-0 md:border-r">
                  <div className="text-[10px] text-[var(--muted)]">Plano vigente</div>
                  <div className="mt-1 text-[13px] font-bold">
                    {ultimoPlano?.nome ?? 'Sem plano vigente'}
                  </div>
                  <div className="mt-1 text-[10px] text-[var(--green-text)]">
                    {ultimoPlano
                      ? `${fmt(ultimoPlano.metaKcal ?? ultimoPlano.totais.energiaKcal)} kcal/dia`
                      : 'Crie um plano na aba Plano alimentar'}
                  </div>
                </div>
                <div className="border-r border-[var(--line)] p-4">
                  <div className="text-[10px] text-[var(--muted)]">
                    Última avaliação
                  </div>
                  <div className="mt-1 text-[13px] font-bold">
                    {ultimaMedicao ? formatarDataCurta(ultimaMedicao.data) : 'Sem avaliação'}
                  </div>
                  <div className="mt-1 text-[10px] text-[var(--muted)]">
                    {ultimaMedicao ? diasAtras(ultimaMedicao.data) : 'Registre na aba Antropometria'}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[10px] text-[var(--muted)]">
                    Alertas clínicos
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[13px] font-bold text-[var(--amber-text)]">
                    <AlertTriangle size={14} />
                    Alergia a leite
                  </div>
                  <div className="mt-1 text-[10px] text-[var(--muted)]">
                    Considerar em todas as refeições
                  </div>
                </div>
              </div>
            </>
            )}
          </section>

          <div className="mb-5 flex gap-1 overflow-x-auto border-b border-[var(--line)] print:hidden">
            {tabs.map((item) => (
              <button
                key={item}
                onClick={() => setTab(item)}
                className={`whitespace-nowrap border-b-2 px-4 py-3 text-[12px] font-semibold transition ${tab === item ? 'border-[var(--line-strong)] text-[var(--green-text)]' : 'border-transparent text-[var(--muted)] hover:text-[var(--ink-soft)]'}`}
              >
                {(item === 'Plano alimentar' ||
                  item === 'Plano alimentar antigo') && (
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
                  value={ultimaMedicao ? `${fmt(ultimaMedicao.pesoKg, 1)} kg` : '—'}
                  detail={
                    ultimaMedicao
                      ? variacaoPeso !== null
                        ? `${variacaoPeso >= 0 ? '+' : ''}${fmt(variacaoPeso, 1)} kg desde a última avaliação`
                        : 'Primeira medição registrada'
                      : 'Sem medições registradas'
                  }
                  trend={variacaoPeso !== null && variacaoPeso < 0 ? 'down' : 'neutral'}
                />
                <Metric
                  icon={Activity}
                  label="IMC"
                  value={ultimaMedicao ? fmt(ultimaMedicao.imc, 1) : '—'}
                  detail={
                    ultimaMedicao
                      ? CLASSIFICACAO_IMC_LABELS[ultimaMedicao.classificacaoImc]
                      : 'Sem medições registradas'
                  }
                  trend="neutral"
                />
                <Metric
                  icon={Flame}
                  label="Gasto energético estimado"
                  value={ultimaMedicao ? `${fmt(ultimaMedicao.getKcal)} kcal` : '—'}
                  detail={
                    ultimaMedicao
                      ? `GET da última medição, ${formatarDataCurta(ultimaMedicao.data)}`
                      : 'Registre uma medição na aba Antropometria'
                  }
                  trend="neutral"
                />
                <Metric
                  icon={HeartPulse}
                  label="Relação cintura/altura"
                  value={relacaoCinturaAltura !== null ? fmt(relacaoCinturaAltura, 2) : '—'}
                  detail={
                    relacaoCinturaAltura !== null
                      ? relacaoCinturaAltura < 0.5
                        ? 'Abaixo do ponto de atenção de 0,50'
                        : 'Requer avaliação contextual'
                      : 'Sem medida de cintura registrada'
                  }
                  trend={
                    relacaoCinturaAltura !== null
                      ? relacaoCinturaAltura < 0.5
                        ? 'good'
                        : 'warning'
                      : 'neutral'
                  }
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
                    <div className="rounded-xl bg-[var(--panel-soft)] p-3">
                      <div className="text-[10px] text-[var(--muted)]">
                        Peso inicial
                      </div>
                      <div className="mt-1 text-[18px] font-bold">
                        {primeiraMedicao ? fmt(primeiraMedicao.pesoKg, 1) : '—'}{' '}
                        <span className="text-[10px] font-medium text-[var(--muted)]">
                          kg
                        </span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-[var(--panel-soft)] p-3">
                      <div className="text-[10px] text-[var(--muted)]">
                        Peso atual
                      </div>
                      <div className="mt-1 text-[18px] font-bold">
                        {ultimaMedicao ? fmt(ultimaMedicao.pesoKg, 1) : '—'}{' '}
                        <span className="text-[10px] font-medium text-[var(--muted)]">
                          kg
                        </span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-[var(--panel-soft)] p-3">
                      <div className="text-[10px] text-[var(--ink-soft)]">
                        Variação total
                      </div>
                      <div className="mt-1 text-[18px] font-bold text-[var(--green-text)]">
                        {variacaoTotal !== null
                          ? `${variacaoTotal >= 0 ? '+' : ''}${fmt(variacaoTotal, 1)} `
                          : '— '}
                        <span className="text-[10px] font-medium">kg</span>
                      </div>
                    </div>
                  </div>
                  {medicoes.length === 0 && (
                    <p className="mt-4 text-[11px] leading-5 text-[var(--muted)]">
                      Nenhuma medição registrada. Registre a primeira medição
                      na aba Antropometria para acompanhar a evolução.
                    </p>
                  )}
                  {ultimoPlano && metas ? (
                    <div className="mt-5 space-y-4">
                      <Progress
                        label="Meta de proteína diária"
                        value={ultimoPlano.totais.proteinaG}
                        target={metas.proteinaG}
                        unit="g"
                      />
                      <Progress
                        label="Meta de carboidratos"
                        value={ultimoPlano.totais.carboidratoG}
                        target={metas.carboidratoG}
                        unit="g"
                      />
                      <Progress
                        label="Meta de lipídios"
                        value={ultimoPlano.totais.lipidiosG}
                        target={metas.lipidiosG}
                        unit="g"
                      />
                    </div>
                  ) : (
                    <p className="mt-5 text-[11px] leading-5 text-[var(--muted)]">
                      Nenhum plano vigente para comparar as metas de macros.
                      Crie um plano na aba Plano alimentar.
                    </p>
                  )}
                  <p className="mt-4 flex items-start gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[10px] leading-5 text-[var(--muted)]">
                    <Info size={14} className="mt-0.5 shrink-0" />
                    {ultimoPlano
                      ? `Totais do plano vigente “${ultimoPlano.nome}” comparados às metas — alvo de ${alvoKcal !== null ? `${fmt(alvoKcal)} kcal` : '—'} com distribuição ${distribuicao.carboidratoPct}/${distribuicao.proteinaPct}/${distribuicao.gorduraPct}%.`
                      : 'Nenhum plano vigente. Os valores aparecem aqui quando o paciente tiver um plano alimentar.'}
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
                      <ShieldAlert size={18} className="text-[var(--amber-text)]" />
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
                      className="mt-4 text-[11px] font-bold text-[var(--green-text)]"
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
                      <Sparkles size={17} className="text-[var(--green-text)]" />
                    </div>
                    <div className="space-y-3">
                      <Task
                        title="Revisar tolerância ao plano"
                        detail={
                          proximaConsulta
                            ? `Próxima consulta · ${formatarDataCurta(proximaConsulta.data)}`
                            : 'Sem consulta agendada'
                        }
                      />
                      <Task
                        title="Atualizar medidas corporais"
                        detail={
                          ultimaMedicao
                            ? `Última avaliação · ${formatarDataCurta(ultimaMedicao.data)}`
                            : 'Nenhuma avaliação registrada'
                        }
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
                    value={formatarDataNascimento(patient?.dataNascimento)}
                    editable={editing}
                  />
                  <InputSex
                    label="Sexo biológico (para fórmulas)"
                    value={sexo}
                    onChange={setSexo}
                    disabled={!editing}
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
                </div>
                <div className="mt-4">
                  <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                    Preferências alimentares e rotina
                  </label>
                  <textarea
                    disabled={!editing}
                    defaultValue={patient?.anamnese}
                    className="min-h-24 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 text-[12px] outline-none focus:border-[var(--line-strong)] disabled:bg-[var(--panel-soft)]"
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
                      <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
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
                        <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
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
                        <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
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
                      <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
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
                  <div className="mb-4 rounded-lg border border-[var(--line)] bg-[var(--amber-soft)] p-3">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-[var(--amber-text)]">
                      <AlertTriangle size={14} />
                      Alergias registradas
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {allergies.map((allergy) => (
                        <span
                          key={allergy}
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--panel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--amber-text)] ring-1 ring-[var(--amber)]"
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
                    <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                      Medicamentos em uso
                    </label>
                    <textarea
                      value={medications}
                      onChange={(e) => setMedications(e.target.value)}
                      className="min-h-20 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 text-[12px] outline-none focus:border-[var(--line-strong)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                      Precauções e observações clínicas
                    </label>
                    <textarea
                      value={precautions}
                      onChange={(e) => setPrecautions(e.target.value)}
                      className="min-h-20 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 text-[12px] outline-none focus:border-[var(--line-strong)]"
                    />
                  </div>
                  <p className="mt-3 text-[10px] leading-5 text-[var(--muted)]">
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

          {tab === 'Plano alimentar antigo' && <PlanoAntigoTab />}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="text-[10px] text-[var(--muted)]">
              Última atualização da ficha:{' '}
              {patient?.atualizadoEm
                ? new Date(patient.atualizadoEm).toLocaleDateString('pt-BR')
                : '—'}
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
      ? 'text-[var(--green-text)]'
      : trend === 'warning'
        ? 'text-[var(--amber-text)]'
        : 'text-[var(--muted)]';
  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[10px] font-medium text-[var(--muted)]">{label}</span>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green-text)]">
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
        <span className="text-[10px] font-medium text-[var(--ink-soft)]">{label}</span>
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
      <div className={`mt-0.5 ${alert ? 'text-[var(--amber-text)]' : 'text-[var(--muted)]'}`}>
        <Icon size={15} />
      </div>
      <div>
        <div className="text-[11px] font-semibold">{title}</div>
        <div
          className={`mt-1 text-[10px] leading-4 ${alert ? 'text-[var(--amber-text)]' : 'text-[var(--muted)]'}`}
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
      <span className="mt-0.5 grid h-5 w-5 place-items-center rounded-full border border-[var(--line)] text-[var(--green-text)]">
        <Check size={11} />
      </span>
      <div>
        <div className="text-[11px] font-semibold">{title}</div>
        <div className="mt-1 text-[10px] text-[var(--muted)]">{detail}</div>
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
      <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
        {label}
      </label>
      <input
        defaultValue={value}
        disabled={!editable}
        className="form-control disabled:bg-[var(--panel-soft)] disabled:text-[var(--ink-soft)]"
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
