'use client';

import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowDownRight,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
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
  LayoutDashboard,
  MessageCircle,
  Smartphone,
  Stethoscope,
} from 'lucide-react';
import Link from 'next/link';
import { Fragment, Suspense, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { useHeaderStore } from '../../../stores/header-store';
import { toast } from 'sonner';
import { useModalStore } from '../../../stores/modal-store';
import { apiRequest } from '../../../lib/api';
import {
  baixarPlanoAlimentarDoRegistroPdf,
  gerarPlanoAlimentarDoRegistroPdfBlob,
  type TipoPdfPlanoAlimentar,
} from '../../../lib/baixar-plano-alimentar-pdf';
import { ModalMedidasCaseirasPdf } from '../../../components/medidas/perguntar-medidas-pdf';
import { useAuthStore } from '../../../stores/auth-store';
import { usePersonaStore } from '../../../stores/persona-store';
import { confirmarAcaoEmPersona } from '../../../lib/persona';
import { getInitials } from '../../../utils/name';
import { usePatientStore } from '../../../stores/patient-store';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  AppointmentRecord,
  AlergicoPage,
  AlergicoRecord,
  CLASSIFICACAO_IMC_LABELS,
  DISTRIBUICAO_MACROS_PADRAO,
  ESPORTES_PRONTUARIO,
  FREQUENCIAS_PRONTUARIO,
  LembreteRecord,
  MeasurementRecord,
  metasMacros,
  NIVEIS_ATIVIDADE_PRONTUARIO,
  normalizeSearchName,
  PatientRecord,
  PatientUpdateInput,
  PATIENT_STATUS,
  PATIENT_STATUS_LABELS,
  PlanoPacientePage,
  PlanoPacienteRecord,
  ProntuarioRecord,
  ProntuarioUpsertInput,
  Sex,
} from '@salgaapp/shared';
import {
  calculateAgeByDate,
  formatarDataNascimento,
  parseDataPaciente,
  toISODate,
} from '../../../utils/date';
import { InputSex } from '../../../components/ui/input';
import MedicoesTab from '../../../components/paciente/medicoes';
import { PlanosPacienteTab } from '../../../components/paciente/planos-paciente';
import { useEnviarPlanoEmail } from '../../../components/paciente/enviar-plano-email';
import { ArchivePatientDialog } from '../../../components/pacientes/archive-patient-dialog';
import { BotaoAcessoAplicativoPaciente } from '../../../components/paciente/acesso-aplicativo';
import { DiarioPacienteTab } from '../../../components/paciente/diario-paciente';
import { MetasPacienteTab } from '../../../components/paciente/metas-paciente';
import { SaudePacienteTab } from '../../../components/paciente/saude-paciente';
import { MensagensPacienteTab } from '../../../components/paciente/mensagens-paciente';
import {
  archivePatient,
  archiveSuccessMessage,
  filterFutureAppointments,
} from '../../../lib/archive-patient';
import { NIVEL_ATIVIDADE_LABELS } from '../../../lib/medicoes';

type Tab = 'Resumo' | 'Anamnese' | 'Antropometria' | 'Plano alimentar' | 'Diário' | 'Metas' | 'Saúde' | 'Mensagens';
/**
 * Abas da ficha (decisão de 2026-12-20, corrigida no mesmo dia): as
 * da web ficam na ponta esquerda, na ordem lógica de sempre (Resumo
 * continua sendo a aba que abre), e as do aplicativo do paciente
 * (Diário, Metas, Saúde e Mensagens) na ponta direita, separadas por
 * espaçamento, com o rótulo "Aplicativo" antes do grupo e fundo
 * diferente — de relance se vê o que vem do aplicativo.
 */
const tabs: Array<{
  nome: Tab;
  icone: typeof LayoutDashboard;
  aplicativo?: boolean;
}> = [
  { nome: 'Resumo', icone: LayoutDashboard },
  { nome: 'Anamnese', icone: Stethoscope },
  { nome: 'Antropometria', icone: Ruler },
  { nome: 'Plano alimentar', icone: Utensils },
  { nome: 'Diário', icone: ClipboardList, aplicativo: true },
  { nome: 'Metas', icone: Target, aplicativo: true },
  { nome: 'Saúde', icone: HeartPulse, aplicativo: true },
  { nome: 'Mensagens', icone: MessageCircle, aplicativo: true },
];
const tabNomes = tabs.map((item) => item.nome);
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

/** Estado de edição da aba Anamnese, no formato do `ProntuarioRecord`. */
type NivelAtividadeProntuario =
  (typeof NIVEIS_ATIVIDADE_PRONTUARIO)[number];
type EsporteProntuario = (typeof ESPORTES_PRONTUARIO)[number];
type FrequenciaProntuario = (typeof FREQUENCIAS_PRONTUARIO)[number];

type ProntuarioForm = {
  nivelAtividade: NivelAtividadeProntuario | null;
  esporte: EsporteProntuario | null;
  frequenciaSemanal: FrequenciaProntuario | null;
  duracaoMediaMin: number | null;
  tempoSentado: string | null;
  sonoHoras: number | null;
  aguaLitros: number | null;
  alergias: string[];
  medicamentos: string | null;
  precaucoes: string | null;
  anamnese: string | null;
};

const PRONTUARIO_VAZIO: ProntuarioForm = {
  nivelAtividade: null,
  esporte: null,
  frequenciaSemanal: null,
  duracaoMediaMin: null,
  tempoSentado: null,
  sonoHoras: null,
  aguaLitros: null,
  alergias: [],
  medicamentos: null,
  precaucoes: null,
  anamnese: null,
};

function prontuarioParaForm(record: ProntuarioRecord | null): ProntuarioForm {
  if (!record) return { ...PRONTUARIO_VAZIO, alergias: [] };
  return {
    nivelAtividade: record.nivelAtividade,
    esporte: record.esporte,
    frequenciaSemanal: record.frequenciaSemanal,
    duracaoMediaMin: record.duracaoMediaMin,
    tempoSentado: record.tempoSentado,
    sonoHoras: record.sonoHoras,
    aguaLitros: record.aguaLitros,
    alergias: [...record.alergias],
    medicamentos: record.medicamentos,
    precaucoes: record.precaucoes,
    anamnese: record.anamnese,
  };
}

/** AAAA-MM-DD com dia, mês e ano reais e não futura (mesmo critério do schema da API, que valida DD/MM/AAAA). */
function dataISOValida(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const ano = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  const data = new Date(ano, mes - 1, dia);
  if (
    data.getFullYear() !== ano ||
    data.getMonth() !== mes - 1 ||
    data.getDate() !== dia
  ) {
    return false;
  }
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return data.getTime() <= hoje.getTime();
}

function PatientDetailPageContent() {
  // Aba inicial pela URL (`?aba=Mensagens`): o sino de notificações
  // leva direto à caixa de mensagens do paciente (pacote 9).
  const abaParam = useSearchParams()?.get('aba');
  const [tab, setTab] = useState<Tab>(
    tabNomes.includes(abaParam as Tab) ? (abaParam as Tab) : 'Resumo',
  );
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  // Dados reais da aba Resumo: medições, planos e próxima consulta.
  const [medicoes, setMedicoes] = useState<MeasurementRecord[]>([]);
  const [planos, setPlanos] = useState<PlanoPacienteRecord[]>([]);
  const [proximaConsulta, setProximaConsulta] =
    useState<AppointmentRecord | null>(null);
  // Consultas futuras do paciente (confirmadas ou aguardando): alimentam
  // o aviso do diálogo de arquivamento; a próxima é a primeira da lista.
  const [consultasFuturas, setConsultasFuturas] = useState<AppointmentRecord[]>([]);
  // Arquivamento: abre o diálogo de confirmação da ficha.
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [gerandoPdfPlano, setGerandoPdfPlano] = useState(false);
  // PDF aguardando a resposta da pergunta de medidas caseiras.
  const [pdfPendente, setPdfPendente] =
    useState<TipoPdfPlanoAlimentar | null>(null);
  const [lembretes, setLembretes] = useState<LembreteRecord[]>([]);
  const [mostrarFormLembrete, setMostrarFormLembrete] = useState(false);
  const [novoLembreteTitulo, setNovoLembreteTitulo] = useState('');
  const [novoLembreteData, setNovoLembreteData] = useState('');
  // Cadastro do paciente (Dados pessoais da Anamnese): o estado é a
  // fonte da edição e é sincronizado quando o paciente carrega; o
  // Salvar envia só o que mudou para o PATCH /patients/:id.
  const [patient, setPatient] = useState<PatientRecord>();
  const [nome, setNome] = useState('');
  // Data de nascimento em AAAA-MM-DD: o campo é um datepicker nativo
  // (mesmo padrão dos demais campos de data do sistema) e o valor só
  // vira DD/MM/AAAA no PATCH, que é o formato que a API valida.
  const [dataNascimentoISO, setDataNascimentoISO] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [profissao, setProfissao] = useState('');
  const [objetivo, setObjetivo] = useState('');
  // Sexo biológico da aba Anamnese: o dropdown (InputSex) é controlado,
  // então o valor vive em estado local e é sincronizado quando o paciente
  // carrega — antes disso não há valor válido para exibir.
  const [sexo, setSexo] = useState<Sex>('F');
  // Prontuário (1:1 com o paciente): os campos da Anamnese. Sem
  // prontuário na API, a ficha mostra os campos vazios ("Não informado")
  // em vez dos valores fixos de antes. `prontuarioInicial` é o último
  // estado salvo, para o Salvar enviar o PUT só quando algo mudou.
  const [prontuarioInicial, setProntuarioInicial] =
    useState<ProntuarioForm | null>(null);
  const [activity, setActivity] = useState<NivelAtividadeProntuario | ''>('');
  const [sport, setSport] = useState<EsporteProntuario | ''>('');
  const [frequency, setFrequency] = useState<FrequenciaProntuario | ''>('');
  const [duracaoMin, setDuracaoMin] = useState<number | null>(null);
  const [tempoSentado, setTempoSentado] = useState('');
  const [allergies, setAllergies] = useState<string[]>([]);
  const [newAllergy, setNewAllergy] = useState('');
  // Busca de alérgicos no catálogo compartilhado (mesmo padrão da busca
  // de alimentos, com debounce de 300 ms): o digitado pesquisa em
  // GET /alergicos e o que não existe é criado com POST /alergicos ao
  // adicionar — a lista do paciente continua no prontuário.
  const [alergiaResultados, setAlergiaResultados] = useState<AlergicoRecord[]>([]);
  const [alergiaBuscando, setAlergiaBuscando] = useState(false);
  const alergiaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [medications, setMedications] = useState('');
  const [precautions, setPrecautions] = useState('');
  const [anamneseTexto, setAnamneseTexto] = useState('');
  const [sleep, setSleep] = useState<number | null>(null);
  const [water, setWater] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Sincroniza o formulário de edição com o paciente carregado (o
  // mesmo padrão do sexo, que já era sincronizado assim).
  useEffect(() => {
    if (!patient) return;
    setNome(patient.nome);
    setDataNascimentoISO(
      toISODate(formatarDataNascimento(patient.dataNascimento)) ?? '',
    );
    setSexo(patient.sexo);
    setEmail(patient.email ?? '');
    setTelefone(patient.telefone ?? '');
    setProfissao(patient.profissao ?? '');
    setObjetivo(patient.objetivo ?? '');
  }, [patient]);

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);

  const [loading, setLoading] = useState(false);

  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);
  const setUser = useAuthStore((state) => state.setUser);
  const user = useAuthStore((state) => state.user);

  // Modo persona: a ficha é a do paciente do nutricionista-alvo
  // (a API resolve o dono pelos dados do header de persona).
  const persona = usePersonaStore((state) => state.persona);

  const patientId = useSearchParams()?.get('id');
  const router = useRouter();

  async function confirmArchive() {
    if (!patient || archiving) return;
    if (
      !(await confirmarAcaoEmPersona(
        "Este arquivamento altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    setArchiving(true);
    try {
      const response = await archivePatient(patient.id);
      toast.success(archiveSuccessMessage(response.consultasCanceladas));
      router.push('/app/pacientes');
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao arquivar paciente.',
      );
    } finally {
      setArchiving(false);
      setArchiveOpen(false);
    }
  }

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
                  ? 'Edição finalizada.'
                  : 'Edição habilitada. Altere os campos e clique em Salvar alterações.',
              );
            }}
            className="btn-secondary"
          >
            <Pencil size={14} />
            {editing ? 'Concluir edição' : 'Editar cadastro'}
          </button>
          {/* Dois documentos do plano: paciente (simplificado, sem
              macros) e nutricionista (completo, com macros). */}
          <button
            onClick={() => pedirPdfPlano('paciente')}
            className="btn-secondary"
            disabled={gerandoPdfPlano}
            title="Documento simplificado para o paciente: alimentos, medidas e observações, sem macros"
          >
            <Printer size={15} />
            PDF do paciente
          </button>
          <button
            onClick={() => pedirPdfPlano('nutricionista')}
            className="btn-primary"
            disabled={gerandoPdfPlano}
            title="Documento completo, com macros e medida caseira + gramas em todo item"
          >
            <Printer size={15} />
            {gerandoPdfPlano ? 'Gerando PDF…' : 'PDF do nutricionista'}
          </button>
          <button
            onClick={() => {
              if (patient) setArchiveOpen(true);
            }}
            className="btn-secondary"
          >
            <Archive size={14} />
            Arquivar paciente
          </button>
        </div>
      )
    });

    return reset;
  // `editing` precisa estar nas dependências: sem ele, o `onClick`
  // guardava o `editing` da primeira renderização (sempre `false`) e o
  // botão nunca voltava para "Editar cadastro" nem desligava a edição.
  // `patient` pelo mesmo motivo: sem ele, o botão "Arquivar paciente"
  // guardava o `patient` da primeira renderização (ainda `undefined`) e
  // nunca abria o diálogo. `planos`/`gerandoPdfPlano` idem para o
  // "Imprimir plano" gerar o PDF do plano vigente já carregado.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset, editing, patient, planos, gerandoPdfPlano]);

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
      // Prontuário (1:1): sem linha na API, a ficha mostra os campos
      // vazios — nunca os valores fixos de antes.
      apiRequest<{ prontuario: ProntuarioRecord | null }>(
        `/patients/${patientId}/prontuario`,
      )
        .then((response) => aplicarProntuario(response.prontuario))
        .catch(() => aplicarProntuario(null));
      apiRequest<{ lembretes: LembreteRecord[] }>(
        `/patients/${patientId}/lembretes`,
      )
        .then((response) => setLembretes(response.lembretes))
        .catch(() => setLembretes([]));
      apiRequest<{ planos: PlanoPacientePage }>(`/patients/${patientId}/plans`)
        .then((response) => setPlanos(response.planos.items))
        .catch(() => setPlanos([]));
      apiRequest<{ agendamentos: AppointmentRecord[] }>("/appointments")
        .then((response) => {
          const proximas = filterFutureAppointments(
            response.agendamentos,
            patientId,
          );
          setConsultasFuturas(proximas);
          setProximaConsulta(proximas[0] ?? null);
        })
        .catch(() => {
          setConsultasFuturas([]);
          setProximaConsulta(null);
        });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId, persona?.nutricionistaId]);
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
  /**
   * PDF do plano vigente (documento próprio, layout P2), em vez de
   * imprimir a ficha na tela — do paciente (simplificado) ou do
   * nutricionista (completo). Gerar pergunta antes se inclui medidas
   * caseiras (com o aviso de leve alteração de valores). Sem plano
   * vigente, avisa em vez de perguntar/gerar documento vazio.
   */
  function pedirPdfPlano(tipo: TipoPdfPlanoAlimentar) {
    if (gerandoPdfPlano) return;
    if (!planos[0]) {
      notify('Nenhum plano alimentar ainda. Crie um plano na aba Plano alimentar.');
      return;
    }
    setPdfPendente(tipo);
  }

  async function baixarPdfPlano(
    tipo: TipoPdfPlanoAlimentar,
    incluirMedidasCaseiras: boolean,
  ) {
    if (gerandoPdfPlano) return;
    const planoVigente = planos[0] ?? null;
    if (!planoVigente) {
      notify('Nenhum plano alimentar ainda. Crie um plano na aba Plano alimentar.');
      return;
    }
    setGerandoPdfPlano(true);
    try {
      await baixarPlanoAlimentarDoRegistroPdf(
        planoVigente,
        patient?.nome ?? '',
        tipo,
        { incluirMedidasCaseiras },
      );
    } catch {
      toast.error('Não foi possível gerar o PDF do plano. Tente novamente.');
    } finally {
      setGerandoPdfPlano(false);
    }
  }
  // "Enviar por e-mail" do cabeçalho/resumo: mesmo fluxo real da aba
  // Plano alimentar (confirmação com destinatário e plano, PDF do
  // plano vigente em anexo via POST /plans/:id/enviar-email, progresso
  // até a API confirmar, ESC fecha), reaproveitado via
  // `useEnviarPlanoEmail`. Aqui o PDF sai do registro salvo do plano
  // vigente (o mais recente), pois não há editor aberto no Resumo.
  const {
    emailPaciente: emailPacienteResumo,
    podeClicar: podeClicarEmailResumo,
    enviando: enviandoEmailResumo,
    abrirConfirmacao: abrirConfirmacaoEmailResumo,
    modal: modalEnviarEmailResumo,
  } = useEnviarPlanoEmail({
    pacienteNome: patient?.nome ?? null,
    pacienteEmail: patient?.email,
    planoId: ultimoPlano?.id ?? null,
    planoNome: ultimoPlano?.nome ?? '',
    gerarPdf: (incluirMedidasCaseiras) => {
      if (!ultimoPlano) {
        return Promise.reject(new Error('Nenhum plano alimentar ainda.'));
      }
      // E-mail ao paciente leva o PDF do paciente (simplificado,
      // sem macros), não o documento completo do nutricionista.
      return gerarPlanoAlimentarDoRegistroPdfBlob(
        ultimoPlano,
        patient?.nome ?? '',
        'paciente',
        { incluirMedidasCaseiras },
      );
    },
    onEnviado: (destinatario) =>
      notify(`Plano enviado para ${destinatario}.`),
  });

  /** Aplica um prontuário carregado (ou o vazio) ao formulário. */
  function aplicarProntuario(record: ProntuarioRecord | null) {
    const form = prontuarioParaForm(record);
    setProntuarioInicial(form);
    setActivity(form.nivelAtividade ?? '');
    setSport(form.esporte ?? '');
    setFrequency(form.frequenciaSemanal ?? '');
    setDuracaoMin(form.duracaoMediaMin);
    setTempoSentado(form.tempoSentado ?? '');
    setSleep(form.sonoHoras);
    setWater(form.aguaLitros);
    setAllergies(form.alergias);
    setMedications(form.medicamentos ?? '');
    setPrecautions(form.precaucoes ?? '');
    setAnamneseTexto(form.anamnese ?? '');
  }

  /** Estado atual da Anamnese no formato do prontuário. */
  const prontuarioAtual: ProntuarioForm = {
    nivelAtividade: activity || null,
    esporte: sport || null,
    frequenciaSemanal: frequency || null,
    duracaoMediaMin: duracaoMin,
    tempoSentado: tempoSentado.trim() || null,
    sonoHoras: sleep,
    aguaLitros: water,
    alergias: allergies,
    medicamentos: medications.trim() || null,
    precaucoes: precautions.trim() || null,
    anamnese: anamneseTexto.trim() || null,
  };

  /** Pendentes primeiro (data mais próxima antes), concluídos por último. */
  function ordenarLembretes(items: LembreteRecord[]): LembreteRecord[] {
    return [...items].sort((a, b) => {
      if (a.concluido !== b.concluido) return a.concluido ? 1 : -1;
      if (a.data && b.data) return a.data.localeCompare(b.data);
      if (a.data) return -1;
      if (b.data) return 1;
      return b.criadoEm.localeCompare(a.criadoEm);
    });
  }

  /**
   * Pesquisa o digitado no catálogo de alérgicos (mesmo padrão da busca
   * de alimentos: debounce de 300 ms, GET /alergicos com pageSize 20).
   */
  function buscarAlergicos(query: string) {
    setNewAllergy(query);
    if (alergiaTimer.current) clearTimeout(alergiaTimer.current);
    if (!query.trim()) {
      setAlergiaResultados([]);
      return;
    }
    alergiaTimer.current = setTimeout(() => {
      setAlergiaBuscando(true);
      apiRequest<AlergicoPage>(
        `/alergicos?q=${encodeURIComponent(query)}&pageSize=20`,
      )
        .then((response) => setAlergiaResultados(response.items))
        .catch(() => setAlergiaResultados([]))
        .finally(() => setAlergiaBuscando(false));
    }, 300);
  }

  /**
   * Adiciona um alérgico à lista do paciente (que só é salva no
   * prontuário ao clicar em "Salvar alterações"). Se o nome já está no
   * catálogo, só entra na lista; se não existe, é criado no catálogo
   * (POST /alergicos, idempotente) antes de entrar na lista. Não duplica
   * um nome que já está na lista do paciente.
   */
  async function adicionarAlergia(nomeInformado?: string) {
    const nome = (nomeInformado ?? newAllergy).trim();
    if (!nome) return;
    if (
      allergies.some(
        (item) => normalizeSearchName(item) === normalizeSearchName(nome),
      )
    ) {
      setNewAllergy('');
      setAlergiaResultados([]);
      return;
    }
    const noCatalogo = alergiaResultados.some(
      (item) => normalizeSearchName(item.nome) === normalizeSearchName(nome),
    );
    if (!noCatalogo) {
      try {
        await apiRequest<{ alergico: AlergicoRecord }>('/alergicos', {
          method: 'POST',
          data: { nome },
        });
      } catch (reason) {
        toast.error(
          reason instanceof Error
            ? reason.message
            : 'Erro ao criar o alérgico.',
        );
        return;
      }
    }
    setAllergies((current) => [...current, nome]);
    setNewAllergy('');
    setAlergiaResultados([]);
  }

  /** Salva o cadastro (só o que mudou) e o prontuário (só se mudou). */
  async function salvarAlteracoes() {
    if (!patientId || !patient || salvando) return;
    if (nome.trim() === '') {
      toast.error('Informe o nome do paciente.');
      return;
    }
    const nascimentoAtualISO =
      toISODate(formatarDataNascimento(patient.dataNascimento)) ?? '';
    if (
      dataNascimentoISO !== nascimentoAtualISO &&
      !dataISOValida(dataNascimentoISO)
    ) {
      toast.error('Data de nascimento inválida.');
      return;
    }
    // Confirmação dupla em persona: vale para o cadastro e para o
    // prontuário juntos (é um só botão "Salvar alterações").
    if (
      !(await confirmarAcaoEmPersona(
        "Estas alterações mudam os dados desse nutricionista",
      ))
    ) {
      return;
    }
    setSalvando(true);
    try {
      const patch: PatientUpdateInput = {};
      if (nome.trim() !== patient.nome) patch.nome = nome.trim();
      if (dataNascimentoISO !== nascimentoAtualISO)
        patch.dataNascimento = formatarDataNascimento(dataNascimentoISO);
      if (sexo !== patient.sexo) patch.sexo = sexo;
      if (email.trim() !== (patient.email ?? ''))
        patch.email = email.trim() === '' ? null : email.trim();
      if (telefone.trim() !== (patient.telefone ?? ''))
        patch.telefone = telefone.trim() === '' ? null : telefone.trim();
      if (profissao.trim() !== (patient.profissao ?? ''))
        patch.profissao = profissao.trim() === '' ? null : profissao.trim();
      if (objetivo.trim() !== (patient.objetivo ?? ''))
        patch.objetivo = objetivo.trim() === '' ? null : objetivo.trim();
      if (Object.keys(patch).length > 0) {
        const response = await apiRequest<{ paciente: PatientRecord }>(
          `/patients/${patientId}`,
          { method: 'PATCH', data: patch },
        );
        setPatient(response.paciente);
      }
      const inicial = prontuarioInicial ?? PRONTUARIO_VAZIO;
      if (JSON.stringify(prontuarioAtual) !== JSON.stringify(inicial)) {
        const payload: ProntuarioUpsertInput = { ...prontuarioAtual };
        const response = await apiRequest<{ prontuario: ProntuarioRecord }>(
          `/patients/${patientId}/prontuario`,
          { method: 'PUT', data: payload },
        );
        setProntuarioInicial(prontuarioParaForm(response.prontuario));
      }
      setEditing(false);
      notify('Alterações salvas.');
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Erro ao salvar as alterações.',
      );
    } finally {
      setSalvando(false);
    }
  }

  async function criarLembrete() {
    if (!patientId) return;
    const titulo = novoLembreteTitulo.trim();
    if (titulo === '') {
      toast.error('Informe o título do lembrete.');
      return;
    }
    if (
      !(await confirmarAcaoEmPersona(
        "Este lembrete altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ lembrete: LembreteRecord }>(
        `/patients/${patientId}/lembretes`,
        {
          method: 'POST',
          data: { titulo, ...(novoLembreteData ? { data: novoLembreteData } : {}) },
        },
      );
      setLembretes((current) =>
        ordenarLembretes([response.lembrete, ...current]),
      );
      setNovoLembreteTitulo('');
      setNovoLembreteData('');
      setMostrarFormLembrete(false);
      notify('Lembrete criado.');
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao criar o lembrete.',
      );
    }
  }

  async function alternarLembrete(lembrete: LembreteRecord) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta alteração muda os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      const response = await apiRequest<{ lembrete: LembreteRecord }>(
        `/lembretes/${lembrete.id}`,
        { method: 'PATCH', data: { concluido: !lembrete.concluido } },
      );
      setLembretes((current) =>
        ordenarLembretes(
          current.map((item) =>
            item.id === lembrete.id ? response.lembrete : item,
          ),
        ),
      );
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Erro ao atualizar o lembrete.',
      );
    }
  }

  async function excluirLembrete(lembreteId: string) {
    if (
      !(await confirmarAcaoEmPersona(
        "Esta exclusão altera os dados desse nutricionista",
      ))
    ) {
      return;
    }
    try {
      await apiRequest(`/lembretes/${lembreteId}`, { method: 'DELETE' });
      setLembretes((current) =>
        current.filter((item) => item.id !== lembreteId),
      );
      notify('Lembrete excluído.');
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Erro ao excluir o lembrete.',
      );
    }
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
          <div className="mb-5 flex items-center gap-2 text-[11px] text-[var(--muted)]">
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
                      {patient && (
                        <span
                          className={`pill ${patient.status === PATIENT_STATUS.ATIVO ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : patient.status === PATIENT_STATUS.RETORNO_PENDENTE ? 'bg-[var(--amber-soft)] text-[var(--amber-text)]' : 'bg-[var(--panel-soft)] text-[var(--muted)]'}`}
                        >
                          {patient.status === PATIENT_STATUS.ATIVO ? (
                            <CheckCircle2 size={11} />
                          ) : patient.status === PATIENT_STATUS.RETORNO_PENDENTE ? (
                            <Clock3 size={11} />
                          ) : (
                            <CircleAlert size={11} />
                          )}
                          {PATIENT_STATUS_LABELS[patient.status]}
                        </span>
                      )}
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
                <div className="flex flex-wrap items-start gap-2 md:justify-end">
                  {patient && (
                    <BotaoAcessoAplicativoPaciente
                      pacienteArquivado={patient.arquivadoEm !== null}
                      pacienteId={patient.id}
                      pacienteNome={patient.nome}
                    />
                  )}
                  <button
                    className="btn-secondary"
                    onClick={() => void abrirConfirmacaoEmailResumo()}
                    disabled={!podeClicarEmailResumo || enviandoEmailResumo}
                    title={
                      !ultimoPlano
                        ? 'Crie um plano na aba Plano alimentar para enviar por e-mail'
                        : !emailPacienteResumo
                          ? 'Cadastre um e-mail do paciente para enviar o plano'
                          : undefined
                    }
                  >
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
                  {allergies.length > 0 ? (
                    <>
                      <div className="mt-1 flex items-center gap-1.5 text-[13px] font-bold text-[var(--amber-text)]">
                        <AlertTriangle size={14} />
                        {allergies[0]}
                        {allergies.length > 1
                          ? ` +${allergies.length - 1}`
                          : ''}
                      </div>
                      <div className="mt-1 text-[10px] text-[var(--muted)]">
                        Considerar em todas as refeições
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mt-1 flex items-center gap-1.5 text-[13px] font-bold text-[var(--green-text)]">
                        <CheckCircle2 size={14} />
                        Sem alergias registradas
                      </div>
                      <div className="mt-1 text-[10px] text-[var(--muted)]">
                        Nenhuma alergia informada na anamnese
                      </div>
                    </>
                  )}
                </div>
              </div>
            </>
            )}
          </section>

          <div className="mb-5 flex items-stretch gap-1 overflow-x-auto border-b border-[var(--line)]">
            {tabs.map(({ nome, icone: Icone, aplicativo }) => (
              <Fragment key={nome}>
                {nome === 'Diário' && (
                  <>
                    {/* Espaçamento entre o grupo da web e o do aplicativo. */}
                    <span aria-hidden="true" className="min-w-8 flex-1" />
                    <span className="flex shrink-0 items-center gap-1.5 self-center rounded-full bg-[var(--green-soft)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.65px] text-[var(--green-text)]">
                      <Smartphone size={11} />
                      Aplicativo
                    </span>
                  </>
                )}
                <button
                  onClick={() => setTab(nome)}
                  aria-current={tab === nome ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-3 text-[12px] font-semibold transition ${
                    aplicativo
                      ? `bg-[var(--panel-soft)] ${nome === 'Diário' ? 'rounded-tl-xl' : ''} ${nome === 'Mensagens' ? 'rounded-tr-xl' : ''}`
                      : ''
                  } ${
                    tab === nome
                      ? 'border-b-[var(--line-strong)] text-[var(--green-text)]'
                      : 'border-b-transparent text-[var(--muted)] hover:text-[var(--ink-soft)]'
                  }`}
                >
                  <Icone size={14} />
                  {nome}
                </button>
              </Fragment>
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
                        ? `Última medição em ${formatarDataCurta(ultimaMedicao.data)} · ${variacaoPeso >= 0 ? '+' : ''}${fmt(variacaoPeso, 1)} kg desde a anterior`
                        : `Última medição em ${formatarDataCurta(ultimaMedicao.data)}`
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
                  trend={
                    ultimaMedicao
                      ? ultimaMedicao.classificacaoImc === 'eutrofico'
                        ? 'good'
                        : 'warning'
                      : 'neutral'
                  }
                />
                <Metric
                  icon={HeartPulse}
                  label="Relação cintura/quadril"
                  value={
                    ultimaMedicao?.rcq === null ||
                    ultimaMedicao?.rcq === undefined
                      ? '—'
                      : fmt(ultimaMedicao.rcq, 2)
                  }
                  detail={
                    ultimaMedicao?.rcq === null ||
                    ultimaMedicao?.rcq === undefined
                      ? 'Informe cintura e quadril'
                      : 'Indicador de triagem, não diagnóstico'
                  }
                  trend="neutral"
                />
                <Metric
                  icon={Flame}
                  label="Gasto energético estimado"
                  value={ultimaMedicao ? `${fmt(ultimaMedicao.getKcal)} kcal` : '—'}
                  detail={
                    ultimaMedicao
                      ? `TMB ${fmt(ultimaMedicao.tmbKcal)} kcal · ${NIVEL_ATIVIDADE_LABELS[ultimaMedicao.nivelAtividade]}`
                      : 'Registre uma medição na aba Antropometria'
                  }
                  trend="neutral"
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
                        label="Meta de carboidratos"
                        value={ultimoPlano.totais.carboidratoG}
                        target={metas.carboidratoG}
                        unit="g"
                      />
                      <Progress
                        label="Meta de proteína"
                        value={ultimoPlano.totais.proteinaG}
                        target={metas.proteinaG}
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
                        text={medications || 'Nenhum medicamento informado.'}
                      />
                      <InfoRow
                        icon={Activity}
                        title="Atividade física"
                        text={
                          activity || sport || frequency
                            ? `${activity || 'Nível não informado'} · ${sport || 'Sem esporte'}, ${(frequency || 'Frequência não informada').toLowerCase()}`
                            : 'Não informada'
                        }
                      />
                      <InfoRow
                        icon={ClipboardList}
                        title="Precauções"
                        text={precautions || 'Nenhuma precaução registrada.'}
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
                    <div className="mt-4 border-t border-[var(--line)] pt-4">
                      <div className="mb-3 flex items-center justify-between">
                        <div className="text-[11px] font-semibold">
                          Lembretes
                        </div>
                        <span className="text-[10px] text-[var(--muted)]">
                          {lembretes.filter((item) => !item.concluido).length}{' '}
                          pendente(s)
                        </span>
                      </div>
                      {lembretes.length === 0 && !mostrarFormLembrete ? (
                        <p className="text-[11px] leading-5 text-[var(--muted)]">
                          Nenhum lembrete. Adicione o primeiro abaixo.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {lembretes.map((lembrete) => (
                            <li
                              key={lembrete.id}
                              className="flex items-start gap-2 text-[12px]"
                            >
                              <input
                                type="checkbox"
                                checked={lembrete.concluido}
                                onChange={() => alternarLembrete(lembrete)}
                                aria-label={`Marcar "${lembrete.titulo}" como concluído`}
                                className="mt-0.5 accent-[var(--green)]"
                              />
                              <div className="min-w-0 flex-1">
                                <span
                                  className={
                                    lembrete.concluido
                                      ? 'text-[var(--muted)] line-through'
                                      : 'font-semibold text-[var(--ink)]'
                                  }
                                >
                                  {lembrete.titulo}
                                </span>
                                {lembrete.data && (
                                  <span className="ml-2 text-[11px] text-[var(--muted)]">
                                    {formatarDataCurta(lembrete.data)}
                                  </span>
                                )}
                              </div>
                              <button
                                onClick={() => excluirLembrete(lembrete.id)}
                                aria-label={`Excluir lembrete ${lembrete.titulo}`}
                                className="text-[var(--muted)] hover:text-[var(--red-text)]"
                              >
                                <Trash2 size={13} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {mostrarFormLembrete && (
                        <div className="mt-3 space-y-2">
                          <input
                            value={novoLembreteTitulo}
                            onChange={(e) =>
                              setNovoLembreteTitulo(e.target.value)
                            }
                            placeholder="Título do lembrete"
                            aria-label="Título do lembrete"
                            className="form-control"
                          />
                          <div className="flex gap-2">
                            <input
                              type="date"
                              value={novoLembreteData}
                              onChange={(e) =>
                                setNovoLembreteData(e.target.value)
                              }
                              aria-label="Data do lembrete"
                              className="form-control flex-1"
                            />
                            <button
                              onClick={criarLembrete}
                              className="btn-primary"
                            >
                              Salvar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() =>
                        setMostrarFormLembrete(!mostrarFormLembrete)
                      }
                      className="btn-secondary mt-4 w-full justify-center"
                    >
                      <Plus size={14} />
                      {mostrarFormLembrete
                        ? 'Cancelar'
                        : 'Adicionar lembrete'}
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
                    value={nome}
                    onChange={setNome}
                    editable={editing}
                  />
                  <DateField
                    label="Data de nascimento"
                    value={dataNascimentoISO}
                    onChange={setDataNascimentoISO}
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
                    value={email}
                    onChange={setEmail}
                    editable={editing}
                  />
                  <Field
                    label="Telefone"
                    value={telefone}
                    onChange={setTelefone}
                    editable={editing}
                  />
                  <Field
                    label="Profissão"
                    value={profissao}
                    onChange={setProfissao}
                    editable={editing}
                  />
                  <Field
                    label="Objetivo principal"
                    value={objetivo}
                    onChange={setObjetivo}
                    editable={editing}
                  />
                </div>
                <div className="mt-4">
                  <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                    Preferências alimentares e rotina
                  </label>
                  <textarea
                    disabled={!editing}
                    value={anamneseTexto}
                    onChange={(e) => setAnamneseTexto(e.target.value)}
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
                        onChange={(e) => setActivity(e.target.value as NivelAtividadeProntuario)}
                        disabled={!editing}
                        className="form-control disabled:bg-[var(--panel-soft)]"
                      >
                        <option value="">Não informado</option>
                        {NIVEIS_ATIVIDADE_PRONTUARIO.map((nivel) => (
                          <option key={nivel} value={nivel}>
                            {nivel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                          Esporte / atividade
                        </label>
                        <select
                          value={sport}
                          onChange={(e) => setSport(e.target.value as EsporteProntuario)}
                          disabled={!editing}
                          className="form-control disabled:bg-[var(--panel-soft)]"
                        >
                          <option value="">Não informado</option>
                          {ESPORTES_PRONTUARIO.map((esporte) => (
                            <option key={esporte} value={esporte}>
                              {esporte}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                          Frequência semanal
                        </label>
                        <select
                          value={frequency}
                          onChange={(e) => setFrequency(e.target.value as FrequenciaProntuario)}
                          disabled={!editing}
                          className="form-control disabled:bg-[var(--panel-soft)]"
                        >
                          <option value="">Não informado</option>
                          {FREQUENCIAS_PRONTUARIO.map((frequencia) => (
                            <option key={frequencia} value={frequencia}>
                              {frequencia}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <NumberField
                        label="Duração média"
                        unit="min"
                        value={duracaoMin}
                        onChange={setDuracaoMin}
                        editable={editing}
                      />
                      <Field
                        label="Tempo sentado / dia"
                        value={tempoSentado}
                        onChange={setTempoSentado}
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
                          step="0.5"
                          editable={editing}
                        />
                        <NumberField
                          label="Água por dia"
                          unit="L"
                          value={water}
                          onChange={setWater}
                          step="0.1"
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
                      {allergies.length === 0 ? (
                        <span className="text-[11px] text-[var(--muted)]">
                          Nenhuma alergia registrada
                        </span>
                      ) : (
                        allergies.map((allergy) => (
                          <span
                            key={allergy}
                            className="inline-flex items-center gap-1 rounded-full bg-[var(--panel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--amber-text)] ring-1 ring-[var(--amber)]"
                          >
                            {allergy}
                            <button
                              disabled={!editing}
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
                        ))
                      )}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <input
                        value={newAllergy}
                        onChange={(e) => buscarAlergicos(e.target.value)}
                        disabled={!editing}
                        placeholder="Adicionar alergia ou intolerância"
                        aria-label="Buscar ou adicionar alergia"
                        className="form-control flex-1 disabled:bg-[var(--panel-soft)]"
                      />
                      <button
                        disabled={!editing}
                        onClick={() => void adicionarAlergia()}
                        className="btn-secondary"
                      >
                        <Plus size={13} />
                        Adicionar
                      </button>
                    </div>
                    {editing && newAllergy.trim() !== '' && (
                      <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                        {alergiaBuscando && (
                          <p className="p-2 text-[11px] text-[var(--muted)]">
                            Buscando…
                          </p>
                        )}
                        {!alergiaBuscando && alergiaResultados.length === 0 && (
                          <p className="p-2 text-[11px] text-[var(--muted)]">
                            Nenhum alérgico encontrado. Clique em Adicionar
                            para criar “{newAllergy.trim()}” na lista.
                          </p>
                        )}
                        {alergiaResultados.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => void adicionarAlergia(item.nome)}
                            className="flex w-full items-center justify-between rounded-lg border border-[var(--line)] p-3 text-left hover:bg-[var(--panel-soft)]"
                          >
                            <span className="text-[11px] font-semibold">
                              {item.nome}
                            </span>
                            <Plus
                              size={13}
                              className="text-[var(--green-text)]"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="mb-4">
                    <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                      Medicamentos em uso
                    </label>
                    <textarea
                      value={medications}
                      onChange={(e) => setMedications(e.target.value)}
                      disabled={!editing}
                      className="min-h-20 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 text-[12px] outline-none focus:border-[var(--line-strong)] disabled:bg-[var(--panel-soft)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
                      Precauções e observações clínicas
                    </label>
                    <textarea
                      value={precautions}
                      onChange={(e) => setPrecautions(e.target.value)}
                      disabled={!editing}
                      className="min-h-20 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 text-[12px] outline-none focus:border-[var(--line-strong)] disabled:bg-[var(--panel-soft)]"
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
            <MedicoesTab
              pacienteId={patientId ?? ''}
              onMedicoesChange={setMedicoes}
            />
          )}

          {tab === 'Plano alimentar' && (
            <PlanosPacienteTab
              pacienteId={patientId ?? ''}
              onPlanosChange={setPlanos}
            />
          )}

          {tab === 'Diário' && (
            <DiarioPacienteTab pacienteId={patientId ?? ''} />
          )}

          {tab === 'Metas' && (
            <MetasPacienteTab pacienteId={patientId ?? ''} />
          )}

          {tab === 'Saúde' && (
            <SaudePacienteTab pacienteId={patientId ?? ''} />
          )}

          {tab === 'Mensagens' && (
            <MensagensPacienteTab pacienteId={patientId ?? ''} />
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-[10px] text-[var(--muted)]">
              Última atualização da ficha:{' '}
              {patient?.atualizadoEm
                ? new Date(patient.atualizadoEm).toLocaleDateString('pt-BR')
                : '—'}
            </div>
            <div className="flex gap-2">
              <Button
                onClick={salvarAlteracoes}
                variant="secondary"
                disabled={salvando}
              >
                <Save size={14} />
                {salvando ? 'Salvando…' : 'Salvar alterações'}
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
      {modalEnviarEmailResumo}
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
      {archiveOpen && patient && (
        <ArchivePatientDialog
          patientNome={patient.nome}
          appointments={consultasFuturas}
          confirming={archiving}
          onClose={() => {
            if (!archiving) setArchiveOpen(false);
          }}
          onConfirm={() => void confirmArchive()}
        />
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
          border: 1px solid var(--line);
          border-radius: 8px;
          background: var(--panel);
          padding: 9px 10px;
          font-size: 12px;
          color: var(--ink);
          outline: none;
        }
        .form-control:focus {
          border-color: var(--line-strong);
          box-shadow: 0 0 0 2px color-mix(in srgb, var(--line-strong) 25%, transparent);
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
  onChange,
  editable,
}: {
  label: string;
  value: string | undefined;
  onChange?: (value: string) => void;
  editable: boolean;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
        {label}
      </label>
      <input
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
        disabled={!editable}
        className="form-control disabled:bg-[var(--panel-soft)] disabled:text-[var(--ink-soft)]"
      />
    </div>
  );
}

/**
 * Campo de data com o datepicker nativo — o mesmo padrão dos demais
 * campos de data do sistema (lembrete, financeiro, relatórios): input
 * `type="date"` com `.form-control`, valor em AAAA-MM-DD. `max` impede
 * data futura no próprio seletor (a validação no salvar cobre o resto).
 */
function DateField({
  label,
  value,
  onChange,
  editable,
}: {
  label: string;
  value: string | undefined;
  onChange?: (value: string) => void;
  editable: boolean;
}) {
  const hojeISO = new Date().toLocaleDateString('en-CA');
  return (
    <div>
      <label className="mb-1.5 block text-[11px] font-semibold text-[var(--muted)]">
        {label}
      </label>
      <input
        type="date"
        value={value ?? ''}
        max={hojeISO}
        onChange={(e) => onChange?.(e.target.value)}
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
  value: number | null;
  onChange: (value: number | null) => void;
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
          value={value ?? ''}
          onChange={(e) =>
            onChange(e.target.value === '' ? null : Number(e.target.value))
          }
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
