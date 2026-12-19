'use client';

import {
  Bell,
  Calculator,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Clock,
  CreditCard,
  Database,
  Download,
  FileSpreadsheet,
  Info,
  LockKeyhole,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UploadCloud,
  X,
} from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useHeaderStore } from '../../../stores/header-store';
import { useAuthStore } from '../../../stores/auth-store';
import { useSettingsStore } from '../../../stores/settings-store';
import { usePersonaStore } from '../../../stores/persona-store';
import { useModalStore } from '../../../stores/modal-store';
import { LogoRecorteModal } from '../../../components/configuracoes/logo-recorte-modal';
import { TermosDireitos } from '../../../components/configuracoes/termos-direitos';
import { TourOnboarding } from '../../../components/tour-onboarding';
import { confirmarAcaoEmPersona } from '../../../lib/persona';
import { ApiError, apiRequest } from '../../../lib/api';
import { toast } from 'sonner';
import {
  ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS,
  ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS,
  DEFAULT_SETTINGS,
  HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS,
  HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS,
  DIAS_SEMANA_LABELS,
  DURACAO_TESTE_DIAS,
  FORMAS_PAGAMENTO_LABELS,
  FUSOS_HORARIOS_BRASIL,
  LEMBRETE_CANAL_LABELS,
  PLANOS_ASSINATURA,
  formatarExpediente,
  avaliarSenhaNova,
  mensagemSenhaFraca,
  nomeComPrefixo,
  cadastroResponseSchema,
  cpfValido,
  formatarCep,
  formatarCpf,
  formatarTelefone,
  somenteDigitosCadastro,
  UFS,
  cancelarMinhaAssinaturaResponseSchema,
  deletarContaResponseSchema,
  metodoPagamentoResponseSchema,
  SENHA_REGRA_TEXTO,
  parseFoodCsv,
  settingsResponseSchema,
  type Assinatura,
  type CadastroNutricionista,
  type CsvImportRow,
  type FoodImportSummary,
  type FormaPagamentoAssinatura,
  type LembreteCanal,
  type PlanoAssinatura,
  type PrefixoNome,
  type Settings,
  type User,
} from '@salgaapp/shared';
import { parsearRespostaAssinatura } from '../../../lib/assinatura-legada';
import {
  abrirAbaPagamento,
  fecharAbaPagamento,
  navegarAbaPagamento,
  type AbaPagamento,
} from '../../../lib/abrir-pagamento';
import { somenteDigitos } from '../../../utils/crn';

type TabName =
  | 'Consultório'
  | 'Cálculos'
  | 'Conta'
  | 'Plano'
  | 'Lembretes'
  | 'Termos e direitos'
  | 'Importação de dados';

const TABS_MINHAS: { name: TabName; icon: typeof SlidersHorizontal; desc: string }[] = [
  { name: 'Consultório', icon: SlidersHorizontal, desc: 'Valores, expediente e agenda' },
  { name: 'Cálculos', icon: Calculator, desc: 'Fórmula e fatores de atividade' },
  { name: 'Conta', icon: LockKeyhole, desc: 'Nome, CRN, cadastro e senha' },
  { name: 'Plano', icon: CreditCard, desc: 'Plano ativo e cobrança' },
  { name: 'Lembretes', icon: Bell, desc: 'Avisos de consulta, retorno e fechamento' },
  { name: 'Termos e direitos', icon: ShieldCheck, desc: 'Termo aceito, exclusão e resgate de dados' },
];

/** Rótulo e cor do status da assinatura na aba Plano. */
const STATUS_ASSINATURA_LABELS: Record<
  Assinatura['status'],
  { label: string; className: string }
> = {
  sem_plano: { label: 'Sem plano ativo', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  ativa: { label: 'Ativa', className: 'bg-[var(--green-soft)] text-[var(--green-text)]' },
  inadimplente: { label: 'Inadimplente', className: 'bg-[var(--red-soft)] text-[var(--red-text)]' },
  cancelada: { label: 'Cancelada', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  teste: { label: 'Em teste', className: 'bg-[var(--blue-soft)] text-[var(--blue-text)]' },
  vip: { label: 'VIP', className: 'bg-[var(--purple-soft)] text-[var(--purple-text)]' },
};

/** Tipo do plano, como a aba mostra. */
const TIPO_PLANO_LABELS: Record<
  NonNullable<Assinatura['tipoPlano']>,
  string
> = {
  assinatura: 'Assinatura',
  teste: 'Teste gratuito',
  vip: 'VIP',
};

/** Rótulo e cor do status de uma cobrança no histórico. */
const STATUS_COBRANCA_LABELS: Record<
  Assinatura['cobrancas'][number]['status'],
  { label: string; className: string }
> = {
  paga: { label: 'Paga', className: 'bg-[var(--green-soft)] text-[var(--green-text)]' },
  pendente: { label: 'Pendente', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  vencida: { label: 'Vencida', className: 'bg-[var(--red-soft)] text-[var(--red-text)]' },
  cancelada: { label: 'Cancelada', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
};

/** Forma de pagamento, como a aba mostra. */
const FORMA_PAGAMENTO_LABELS: Record<
  NonNullable<Assinatura['proximaFormaPagamento']>,
  string
> = {
  pix: 'Pix',
  cartao: 'Cartão',
  boleto: 'Boleto',
};

/** Opções ao assinar, na ordem da tela: cartão primeiro porque é o
 * único com cobrança automática todo mês; Pix e boleto são pagos
 * mês a mês pela página de pagamento. */
const METODOS_ASSINATURA: {
  id: FormaPagamentoAssinatura;
  descricao: string;
}[] = [
  { id: 'cartao', descricao: 'Cobrança automática todo mês' },
  { id: 'pix', descricao: 'Você paga o QR Code todo mês' },
  { id: 'boleto', descricao: 'Você paga o boleto todo mês' },
];

function formatarReais(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

/**
 * Dias inteiros até uma data (negativo quando já passou). Compara só o
 * dia, para "faltam N dias" não virar N-1 por causa da hora.
 */
function diasAte(dataIso: string): number {
  const alvo = new Date(dataIso);
  const hoje = new Date();
  const inicioHoje = new Date(
    hoje.getFullYear(),
    hoje.getMonth(),
    hoje.getDate(),
  );
  const inicioAlvo = new Date(
    alvo.getFullYear(),
    alvo.getMonth(),
    alvo.getDate(),
  );
  return Math.round(
    (inicioAlvo.getTime() - inicioHoje.getTime()) / (24 * 60 * 60 * 1000),
  );
}

function formatarData(dataIso: string): string {
  return new Date(dataIso).toLocaleDateString('pt-BR');
}

const TAB_IMPORTACAO: { name: TabName; icon: typeof Database; desc: string } = {
  name: 'Importação de dados',
  icon: Database,
  desc: 'Importar alimentos por CSV',
};

const LEMBRETE_TIPOS = [
  {
    key: 'consulta' as const,
    title: 'Lembrete de consulta',
    desc: 'Aviso antes de cada atendimento da agenda.',
    comAntecedencia: true,
  },
  {
    key: 'retorno' as const,
    title: 'Lembrete de retorno',
    desc: 'Aviso para revisar pacientes sem novo agendamento.',
    comAntecedencia: true,
  },
  {
    key: 'fechamentoMes' as const,
    title: 'Fechamento do mês',
    desc: 'Aviso no fim do mês para fechar as contas do consultório.',
    comAntecedencia: false,
  },
];

function Toggle({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => onChange(!value)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${value ? 'bg-[var(--green)]' : 'bg-[var(--line)]'}`}
    >
      <span
        className={`absolute top-1 h-4 w-4 rounded-full bg-[var(--panel)] shadow-sm transition-all ${value ? 'left-6' : 'left-1'}`}
      />
    </button>
  );
}

/** Catálogo de planos a partir da constante do shared: o catálogo é
 * estático e não depende da API — é o que a aba mostra quando a
 * assinatura não carrega (ver docs/decisoes.md). */
function planosEstaticos(): PlanoAssinatura[] {
  return PLANOS_ASSINATURA.map(
    ({ id, nome, descricao, recursos, preco }) => ({
      id,
      nome,
      descricao,
      recursos,
      preco,
    }),
  );
}

function CatalogoPlanos({
  planos,
  assinatura,
  planoAction,
  emPersona,
  metodoAssinatura,
  onMetodoAssinaturaChange,
  onCheckout,
}: {
  planos: PlanoAssinatura[];
  /** null quando a assinatura não carregou: nada é "plano atual" e a
   * assinatura fica desabilitada (não se assina sem a API responder). */
  assinatura: Assinatura | null;
  planoAction: string | null;
  emPersona: boolean;
  /** Forma de pagamento escolhida para assinar. */
  metodoAssinatura: FormaPagamentoAssinatura;
  onMetodoAssinaturaChange: (metodo: FormaPagamentoAssinatura) => void;
  onCheckout: (planoId: PlanoAssinatura['id']) => void;
}) {
  return (
    <div className="py-5">
      <div className="text-[12px] font-semibold text-[var(--ink)]">
        Plano disponível
      </div>
      <p className="mt-1 text-[11px] text-[var(--muted)]">
        Assinatura única com acesso a tudo no sistema. O pagamento abre em outra aba e o SalgaApp continua aberto aqui.
      </p>
      <div className="mt-4 grid gap-3">
        {planos.map((plano) => {
          // Plano atual só com assinatura paga vigente
          // (ativa, inadimplente ou VIP): sem plano,
          // cancelada ou em teste, o botão é
          // "Assinar plano" — quem está no teste pode
          // assinar já, com confirmação (ver
          // handleCheckout).
          // Renovação cancelada com o período já vencido não é mais
          // "plano atual": o botão volta a ser "Assinar plano", que é
          // o caminho de volta depois do cancelamento.
          const renovacaoCanceladaVencida =
            assinatura !== null &&
            assinatura.cancelamentoAgendado &&
            (assinatura.renovacaoEm === null ||
              diasAte(assinatura.renovacaoEm) < 0);
          const isCurrent =
            assinatura !== null &&
            assinatura.planoId === plano.id &&
            assinatura.status !== 'sem_plano' &&
            assinatura.status !== 'cancelada' &&
            assinatura.status !== 'teste' &&
            !renovacaoCanceladaVencida;
          return (
            <div
              key={plano.id}
              className="rounded-xl border border-[var(--line)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold text-[var(--ink)]">
                  {plano.nome}
                </span>
                {isCurrent && (
                  <span className="pill bg-[var(--green-soft)] text-[var(--green-text)]">
                    Plano atual
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
                {plano.descricao}
              </p>
              <p className="mt-2 text-[13px] font-bold text-[var(--ink)]">
                {plano.preco}
              </p>
              <ul className="mt-3 space-y-1.5">
                {plano.recursos.map((recurso) => (
                  <li
                    key={recurso}
                    className="flex items-start gap-2 text-[11px] text-[var(--ink-soft)]"
                  >
                    <Check
                      size={13}
                      className="mt-0.5 shrink-0 text-[var(--green-text)]"
                    />
                    {recurso}
                  </li>
                ))}
              </ul>
              {!emPersona && !isCurrent && (
                <fieldset className="mt-4">
                  <legend className="text-[12px] font-semibold text-[var(--ink)]">
                    Forma de pagamento
                  </legend>
                  <div className="mt-2 grid gap-2">
                    {METODOS_ASSINATURA.map((metodo) => {
                      const selecionado = metodoAssinatura === metodo.id;
                      return (
                        <label
                          key={metodo.id}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 ${
                            selecionado
                              ? 'border-[var(--green)] bg-[var(--green-soft)]'
                              : 'border-[var(--line)] bg-[var(--panel)]'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`forma-pagamento-${plano.id}`}
                            value={metodo.id}
                            checked={selecionado}
                            onChange={() =>
                              onMetodoAssinaturaChange(metodo.id)
                            }
                            disabled={
                              assinatura === null ||
                              !assinatura.cobrancaConfigurada ||
                              planoAction !== null
                            }
                            className="accent-[var(--green)]"
                          />
                          <span className="text-[12px] font-semibold text-[var(--ink)]">
                            {FORMA_PAGAMENTO_LABELS[metodo.id]}
                          </span>
                          <span className="text-[11px] text-[var(--muted)]">
                            {metodo.descricao}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}
              {!emPersona && (
                <button
                  type="button"
                  // Assinar é a ação principal da aba: botão verde de
                  // destaque (btn-primary, verde do tema #287653).
                  // "Plano atual" não é ação de assinar e fica neutro;
                  // desabilitado/carregando mantêm a opacidade padrão.
                  className={
                    isCurrent
                      ? 'mt-4 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-semibold text-[var(--ink-soft)] disabled:cursor-not-allowed disabled:opacity-50'
                      : 'btn-primary mt-4 w-full disabled:cursor-not-allowed disabled:opacity-50'
                  }
                  onClick={() => void onCheckout(plano.id)}
                  disabled={
                    assinatura === null ||
                    !assinatura.cobrancaConfigurada ||
                    planoAction !== null ||
                    isCurrent
                  }
                >
                  {planoAction === `checkout:${plano.id}`
                    ? 'Abrindo...'
                    : isCurrent
                      ? 'Plano atual'
                      : 'Assinar plano'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Banner do plano atual quando a assinatura vigente não é paga:
 * VIP ou teste. Para o VIP ele substitui o card do plano único —
 * quem tem VIP não assina nada. Para o teste ele vem antes do
 * catálogo: assinar durante o teste é permitido, com o aviso dos
 * dias restantes aqui e a confirmação no modal (ver
 * handleCheckout). Os demais blocos da aba (plano ativo,
 * histórico etc.) continuam como estão.
 */
function BannerPlanoAtual({ assinatura }: { assinatura: Assinatura }) {
  const isVip = assinatura.tipoPlano === 'vip';
  const Icone = isVip ? ShieldCheck : Clock;
  const titulo = assinatura.planoNome
    ? `${assinatura.planoNome} — ${isVip ? 'Assinatura VIP' : 'Assinatura de teste'}`
    : isVip
      ? 'Assinatura VIP'
      : 'Assinatura de teste';
  const diasRestantes = assinatura.trialFimEm
    ? diasAte(assinatura.trialFimEm)
    : null;
  const texto = isVip
    ? 'Concedida pelo administrador — não exige pagamentos.'
    : assinatura.trialFimEm
      ? `Válida até ${formatarData(assinatura.trialFimEm)} sem cobrança.${
          diasRestantes !== null && diasRestantes > 0
            ? ` Você ainda tem ${diasRestantes} dia${diasRestantes === 1 ? '' : 's'} de teste.`
            : diasRestantes === 0
              ? ' Seu teste termina hoje.'
              : ''
        } Se assinar agora, a assinatura paga começa já e substitui o teste — os dias restantes não são somados ao período pago.`
      : `Válida por ${DURACAO_TESTE_DIAS} dias sem cobrança. Se assinar agora, a assinatura paga começa já e substitui o teste — os dias restantes não são somados ao período pago.`;
  return (
    <div className="py-5">
      <div
        className={`flex items-start gap-2 rounded-xl border border-[var(--line)] p-4 ${
          isVip ? 'bg-[var(--purple-soft)]' : 'bg-[var(--blue-soft)]'
        }`}
      >
        <Icone
          size={15}
          className={`mt-0.5 shrink-0 ${
            isVip ? 'text-[var(--purple-text)]' : 'text-[var(--blue-text)]'
          }`}
        />
        <div>
          <div className="text-[12px] font-semibold text-[var(--ink)]">
            {titulo}
          </div>
          <p className="mt-1 text-[11px] leading-5 text-[var(--ink-soft)]">
            {texto}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Formulário dos dados de cadastro (aba Conta): tudo texto, com máscara
 * no CPF/CEP/telefone. O que está salvo vem de GET /me/cadastro (só
 * dígitos); o payload do PATCH volta a só dígitos, e campo vazio vira
 * null (limpa). CPF/endereço não vêm no perfil (GET /me) de propósito:
 * não circulam em toda tela nem em modo persona.
 */
type CadastroForm = {
  cpf: string;
  anoNascimento: string;
  telefone: string;
  enderecoCep: string;
  enderecoRua: string;
  enderecoNumero: string;
  enderecoComplemento: string;
  enderecoBairro: string;
  enderecoCidade: string;
  enderecoUf: string;
};

const CADASTRO_VAZIO: CadastroForm = {
  cpf: '',
  anoNascimento: '',
  telefone: '',
  enderecoCep: '',
  enderecoRua: '',
  enderecoNumero: '',
  enderecoComplemento: '',
  enderecoBairro: '',
  enderecoCidade: '',
  enderecoUf: '',
};

function cadastroParaForm(cadastro: CadastroNutricionista): CadastroForm {
  return {
    cpf: cadastro.cpf ? formatarCpf(cadastro.cpf) : '',
    anoNascimento: cadastro.anoNascimento
      ? String(cadastro.anoNascimento)
      : '',
    telefone: cadastro.telefone ? formatarTelefone(cadastro.telefone) : '',
    enderecoCep: cadastro.enderecoCep
      ? formatarCep(cadastro.enderecoCep)
      : '',
    enderecoRua: cadastro.enderecoRua ?? '',
    enderecoNumero: cadastro.enderecoNumero ?? '',
    enderecoComplemento: cadastro.enderecoComplemento ?? '',
    enderecoBairro: cadastro.enderecoBairro ?? '',
    enderecoCidade: cadastro.enderecoCidade ?? '',
    enderecoUf: cadastro.enderecoUf ?? '',
  };
}

function cadastroParaPayload(form: CadastroForm) {
  const texto = (valor: string) => valor.trim() || null;
  const digitos = (valor: string) => somenteDigitosCadastro(valor) || null;
  return {
    cpf: digitos(form.cpf),
    anoNascimento: form.anoNascimento.trim()
      ? Number(form.anoNascimento)
      : null,
    telefone: digitos(form.telefone),
    enderecoCep: digitos(form.enderecoCep),
    enderecoRua: texto(form.enderecoRua),
    enderecoNumero: texto(form.enderecoNumero),
    enderecoComplemento: texto(form.enderecoComplemento),
    enderecoBairro: texto(form.enderecoBairro),
    enderecoCidade: texto(form.enderecoCidade),
    enderecoUf: texto(form.enderecoUf),
  };
}

function SettingsPageContent() {
  const [activeTab, setActiveTab] = useState<TabName>('Consultório');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [form, setForm] = useState<Settings>(DEFAULT_SETTINGS);

  const [nome, setNome] = useState('');
  // Prefixo de exibição do nome (Nenhum/Dr./Dra.), guardado separado.
  const [prefixoNome, setPrefixoNome] = useState<PrefixoNome | null>(null);
  const [crn, setCrn] = useState('');
  const [senhaAtual, setSenhaAtual] = useState('');
  const [senhaNova, setSenhaNova] = useState('');
  const [senhaConfirmacao, setSenhaConfirmacao] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [revokingOtherSessions, setRevokingOtherSessions] = useState(false);
  // Deletar conta (2026-12-15): modal com senha atual + digitar
  // EXCLUIR. Administrador não deleta a própria conta por aqui (a API
  // também recusa); em persona o bloco nem aparece.
  const [deletarAberto, setDeletarAberto] = useState(false);
  // Tour de boas-vindas (onboarding): rever manualmente pela aba
  // Conta. Em persona o bloco nem aparece — o passeio e o "já vi"
  // são do dono da sessão, não do alvo.
  const [tourAberto, setTourAberto] = useState(false);
  const [senhaDeletar, setSenhaDeletar] = useState('');
  const [confirmacaoDeletar, setConfirmacaoDeletar] = useState('');
  const [deletandoConta, setDeletandoConta] = useState(false);

  // Modal fecha com ESC (regra do projeto), exceto durante o envio.
  useEffect(() => {
    if (!deletarAberto) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !deletandoConta) setDeletarAberto(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deletarAberto, deletandoConta]);

  // Troca de e-mail (aba Conta): o pedido envia o link de confirmação
  // para o endereço novo; `emailChangeRequested` guarda para qual
  // endereço o link foi enviado, até a confirmação. A senha atual é
  // exigida no pedido (ver docs/decisoes.md) e tem estado próprio —
  // não é a `senhaAtual` do bloco "Trocar senha".
  const [novoEmail, setNovoEmail] = useState('');
  const [senhaAtualTrocaEmail, setSenhaAtualTrocaEmail] = useState('');
  const [requestingEmailChange, setRequestingEmailChange] = useState(false);
  const [emailChangeRequested, setEmailChangeRequested] = useState('');

  // Logo do consultório (aba Conta): arquivo selecionado, pré-visualização
  // local e versão para invalidar o cache da imagem servida em /me/logo.
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoVersion, setLogoVersion] = useState(0);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  // Porcentagem do envio da logo (0-99 durante o upload; 100 só com a
  // resposta da API — o progresso mede os bytes enviados, e a API
  // ainda valida e grava no S3 depois de receber tudo).
  const [logoUploadProgress, setLogoUploadProgress] = useState(0);
  const [removingLogo, setRemovingLogo] = useState(false);

  // Snapshot do último estado salvo, para o aviso de alterações não salvas.
  const [savedForm, setSavedForm] = useState<Settings | null>(null);
  const [savedNome, setSavedNome] = useState('');
  const [savedPrefixoNome, setSavedPrefixoNome] =
    useState<PrefixoNome | null>(null);
  const [savedCrn, setSavedCrn] = useState('');
  // Dados de cadastro (CPF, nascimento, telefone, endereço): carregados
  // à parte, de GET /me/cadastro, e só fora de persona — em persona
  // nada é buscado e o bloco mostra só o aviso (o admin não lê CPF do alvo).
  const [cadastro, setCadastro] = useState<CadastroForm>(CADASTRO_VAZIO);
  const [savedCadastro, setSavedCadastro] =
    useState<CadastroForm>(CADASTRO_VAZIO);
  const [cadastroCarregado, setCadastroCarregado] = useState(false);
  const [cadastroErro, setCadastroErro] = useState(false);
  const [pendingTab, setPendingTab] = useState<TabName | null>(null);

  const [csvRows, setCsvRows] = useState<CsvImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [importMessage, setImportMessage] = useState('');
  const [importResult, setImportResult] = useState<FoodImportSummary | null>(null);
  const [importing, setImporting] = useState(false);
  const [overwrite, setOverwrite] = useState(false);

  // Plano e cobrança (aba Plano): carregado à parte para uma falha aqui
  // não impedir o carregamento das demais configurações.
  const [assinatura, setAssinatura] = useState<Assinatura | null>(null);
  const [planosAssinatura, setPlanosAssinatura] = useState<PlanoAssinatura[]>([]);
  const [planoLoading, setPlanoLoading] = useState(true);
  const [planoError, setPlanoError] = useState(false);
  // Ação de cobrança em andamento: `checkout:<planoId>` ou `portal`.
  const [planoAction, setPlanoAction] = useState<string | null>(null);
  // Assinar durante o teste pede confirmação antes do checkout:
  // guarda o plano aguardando o "Assinar agora" do modal.
  const [confirmarAssinaturaPlanoId, setConfirmarAssinaturaPlanoId] =
    useState<PlanoAssinatura['id'] | null>(null);
  // Cancelar a renovação (aba Plano): o clique só abre a
  // confirmação; a chamada sai do "Cancelar renovação" do modal.
  const [confirmarCancelamento, setConfirmarCancelamento] =
    useState(false);
  // Forma de pagamento escolhida ao assinar; cartão é o padrão por
  // ser o único com cobrança automática todo mês.
  const [metodoAssinatura, setMetodoAssinatura] =
    useState<FormaPagamentoAssinatura>('cartao');
  // Aviso da página de pagamento em outra aba: 'aberta' confirma que
  // ela abriu e pede para voltar ao concluir; 'bloqueada' guarda a
  // URL já preparada para o link clicável, sem repetir a chamada que
  // cria a assinatura.
  const [avisoPagamento, setAvisoPagamento] = useState<{
    tipo: 'aberta' | 'bloqueada';
    url: string;
    acao: 'assinatura' | 'cobranca';
  } | null>(null);

  // Modal fecha com ESC (regra do projeto), exceto durante o envio.
  useEffect(() => {
    if (confirmarAssinaturaPlanoId === null) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && planoAction === null) {
        setConfirmarAssinaturaPlanoId(null);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmarAssinaturaPlanoId, planoAction]);

  // Modal fecha com ESC (regra do projeto), exceto durante o envio.
  useEffect(() => {
    if (!confirmarCancelamento) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && planoAction === null) {
        setConfirmarCancelamento(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmarCancelamento, planoAction]);

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const storeUser = useAuthStore((state) => state.user);
  const setStoreUser = useAuthStore((state) => state.setUser);
  const updateStoreUser = useAuthStore((state) => state.updateUser);
  const setStoreSettings = useSettingsStore((state) => state.setSettings);

  // Modo persona: a conta e as configurações são as do
  // nutricionista-alvo. Senha, logo e cobrança são identidade/dinheiro
  // do próprio nutricionista e ficam bloqueados em persona (a API
  // também recusa essas rotas com o header de persona).
  const persona = usePersonaStore((state) => state.persona);
  const openModal = useModalStore((state) => state.openModal);
  const closeModal = useModalStore((state) => state.closeModal);

  const isAdmin = user?.role === 'ADMINISTRADOR';
  const validRows = csvRows.filter((r) => r.valid);
  const invalidRows = csvRows.filter((r) => !r.valid);

  useEffect(() => {
    setConfig({
      title: 'Configurações',
      subtitle: 'Preferências da conta',
    });
    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    // Em persona, o perfil é o do alvo (GET /me espelhado) e a
    // identidade do admin na auth-store não pode ser sobrescrita.
    // Fora de persona, o usuário da store evita um GET desnecessário.
    const carregarPerfil =
      persona || !storeUser
        ? apiRequest<{ nutricionista: User }>('/me').then(
            ({ nutricionista }) => {
              if (!ignore && !persona) setStoreUser(nutricionista);
              return nutricionista;
            },
          )
        : Promise.resolve(storeUser);
    Promise.all([
      carregarPerfil,
      apiRequest<{ configuracoes: Settings }>('/me/settings', {
        schema: settingsResponseSchema,
      }).then(({ configuracoes }) => configuracoes),
    ])
      .then(([nutricionista, configuracoes]) => {
        if (ignore) return;
        setUser(nutricionista);
        setNome(nutricionista.nome);
        setSavedNome(nutricionista.nome);
        setPrefixoNome(nutricionista.prefixoNome ?? null);
        setSavedPrefixoNome(nutricionista.prefixoNome ?? null);
        setCrn(somenteDigitos(nutricionista.crn ?? ''));
        setSavedCrn(somenteDigitos(nutricionista.crn ?? ''));
        setForm(configuracoes);
        setSavedForm(configuracoes);
        setStoreSettings(configuracoes);
      })
      .catch((reason) => {
        if (ignore) return;
        toast.error(
          reason instanceof Error
            ? reason.message
            : 'Não foi possível carregar as configurações.',
        );
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona?.nutricionistaId]);

  // Dados de cadastro (aba Conta e pré-requisito do checkout na aba
  // Plano). Falha aqui não trava o restante: o bloco mostra o erro com
  // botão para tentar de novo, e assinar continua possível de tentar —
  // a API recusa sem CPF com a mesma mensagem.
  async function carregarCadastro() {
    if (persona) return;
    try {
      const { cadastro: dados } = await apiRequest('/me/cadastro', {
        schema: cadastroResponseSchema,
      });
      const form = cadastroParaForm(dados);
      setCadastro(form);
      setSavedCadastro(form);
      setCadastroCarregado(true);
      setCadastroErro(false);
    } catch {
      setCadastroErro(true);
    }
  }

  useEffect(() => {
    setCadastroCarregado(false);
    setCadastroErro(false);
    setCadastro(CADASTRO_VAZIO);
    setSavedCadastro(CADASTRO_VAZIO);
    void carregarCadastro();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona?.nutricionistaId]);

  // Plano ativo e catálogo de planos (aba Plano). A resposta é validada
  // por parsearRespostaAssinatura, que aceita o contrato atual (#85)
  // e o anterior: contra uma API que ainda serve o contrato antigo, a
  // aba mostra o conteúdo novo adaptado em vez de cair no erro (ver
  // docs/decisoes.md). Sem resposta válida, a aba mostra o erro mais o
  // catálogo estático, nunca só o erro.
  useEffect(() => {
    let ignore = false;
    apiRequest<unknown>('/me/subscription')
      .then((data) => {
        if (ignore) return;
        const parsed = parsearRespostaAssinatura(data);
        if (!parsed) {
          setPlanoError(true);
          return;
        }
        setAssinatura(parsed.assinatura);
        setPlanosAssinatura(parsed.planos);
      })
      .catch(() => {
        if (ignore) return;
        setPlanoError(true);
      })
      .finally(() => {
        if (!ignore) setPlanoLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [persona?.nutricionistaId]);

  /**
   * Entrega a URL da cobrança para a aba provisória aberta no
   * clique. Se o navegador bloqueou a aba (ou ela foi fechada antes
   * da resposta), guarda a URL no aviso com link clicável — a
   * assinatura/cobrança já existe, então nada é chamado de novo.
   */
  function concluirAberturaPagamento(
    aba: AbaPagamento,
    url: string,
    acao: 'assinatura' | 'cobranca',
  ) {
    if (navegarAbaPagamento(aba, url)) {
      setAvisoPagamento({ tipo: 'aberta', url, acao });
      toast.success(
        'A página de pagamento abriu em outra aba. Conclua por lá e volte para esta aba do SalgaApp ao terminar.',
      );
    } else {
      setAvisoPagamento({ tipo: 'bloqueada', url, acao });
    }
  }

  /**
   * Abre o checkout para assinar, em outra aba: o SalgaApp continua
   * aberto nesta aba. Em teste vigente, o primeiro clique só abre o
   * modal de confirmação (dias restantes e o destino deles); o
   * checkout sai com `confirmarInicioImediato` depois do "Assinar
   * agora" — a API também recusa sem a confirmação. Fora do teste,
   * assina direto como antes.
   */
  async function handleCheckout(
    planoId: PlanoAssinatura['id'],
    confirmarInicioImediato = false,
  ) {
    if (planoAction !== null) return;
    // Sem CPF cadastrado não há checkout: a cobrança exige o CPF e a
    // API recusaria. Leva direto para a aba Conta, onde ele é
    // cadastrado, em vez de deixar o erro do pagamento aparecer. Só
    // com o cadastro carregado — sem ele, quem decide é a API.
    if (cadastroCarregado && !somenteDigitosCadastro(savedCadastro.cpf)) {
      setConfirmarAssinaturaPlanoId(null);
      toast.error(
        'Para assinar, cadastre seu CPF em Configurações > Conta, no bloco Dados de cadastro.',
      );
      setActiveTab('Conta');
      return;
    }
    if (assinatura?.status === 'teste' && !confirmarInicioImediato) {
      setConfirmarAssinaturaPlanoId(planoId);
      return;
    }
    // A aba abre agora, ainda no clique: a URL só vem da chamada
    // assíncrona e abrir depois dela cairia no bloqueador de pop-up.
    const aba = abrirAbaPagamento();
    setPlanoAction(`checkout:${planoId}`);
    try {
      const { url } = await apiRequest<{ url: string }>(
        '/me/subscription/checkout',
        {
          method: 'POST',
          data: confirmarInicioImediato
            ? {
                planoId,
                metodo: metodoAssinatura,
                confirmarInicioImediato: true,
              }
            : { planoId, metodo: metodoAssinatura },
        },
      );
      setConfirmarAssinaturaPlanoId(null);
      concluirAberturaPagamento(aba, url, 'assinatura');
    } catch (reason) {
      fecharAbaPagamento(aba);
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível abrir a página de pagamento.',
      );
      // A API recusou por falta de CPF (cadastro não carregou aqui):
      // mesmo caminho do pré-cheque, direto para a aba Conta.
      const codigo =
        reason instanceof ApiError
          ? (reason.payload as { codigo?: string } | undefined)?.codigo
          : undefined;
      if (codigo === 'CPF_NAO_CADASTRADO') {
        setConfirmarAssinaturaPlanoId(null);
        setActiveTab('Conta');
      }
    } finally {
      // A página não navega mais para o pagamento: sem liberar a
      // ação, os botões ficariam presos em "Abrindo...".
      setPlanoAction(null);
    }
  }

  /** Abre a cobrança mais recente em outra aba, para ver e pagar a fatura. */
  async function handlePortal() {
    if (planoAction !== null) return;
    const aba = abrirAbaPagamento();
    setPlanoAction('portal');
    try {
      const { url } = await apiRequest<{ url: string }>(
        '/me/subscription/portal',
        { method: 'POST', data: {} },
      );
      concluirAberturaPagamento(aba, url, 'cobranca');
    } catch (reason) {
      fecharAbaPagamento(aba);
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível abrir a cobrança.',
      );
    } finally {
      setPlanoAction(null);
    }
  }

  /** Troca a forma de pagamento da próxima cobrança. */
  async function handleMetodoPagamento(metodo: FormaPagamentoAssinatura) {
    if (planoAction !== null) return;
    setPlanoAction('metodo');
    try {
      const { gatewaySincronizado, mensagem } = await apiRequest(
        '/me/subscription/metodo-pagamento',
        {
          method: 'POST',
          data: { metodo },
          schema: metodoPagamentoResponseSchema,
        },
      );
      setAssinatura((current) =>
        current
          ? { ...current, proximaFormaPagamento: metodo }
          : current,
      );
      // Com cobrança vencida, a API avisa que ela continua na forma
      // original e precisa ser paga na fatura — esse aviso tem
      // prioridade sobre a confirmação comum da troca.
      toast.success(
        mensagem ??
          (gatewaySincronizado
            ? 'Forma de pagamento atualizada para a próxima cobrança.'
            : 'Forma de pagamento salva no sistema. Ela vale para a próxima cobrança.'),
      );
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível trocar a forma de pagamento.',
      );
    } finally {
      setPlanoAction(null);
    }
  }

  /**
   * Cancela a renovação da assinatura paga. A API cancela antes na
   * cobrança e só então registra aqui; se falhar lá, nada muda e a
   * mensagem diz isso — o modal continua aberto para tentar de novo.
   * No sucesso a aba já mostra o estado novo (renovação cancelada,
   * uso até o fim do período pago) com a resposta validada.
   */
  async function handleCancelarAssinatura() {
    if (planoAction !== null) return;
    setPlanoAction('cancelar');
    try {
      const { assinatura: atualizada, planos, mensagem } =
        await apiRequest('/me/subscription/cancelar', {
          method: 'POST',
          data: {},
          schema: cancelarMinhaAssinaturaResponseSchema,
        });
      setAssinatura(atualizada);
      setPlanosAssinatura(planos);
      setConfirmarCancelamento(false);
      toast.success(mensagem);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível cancelar a renovação agora. Nada foi alterado; tente novamente em alguns minutos.',
      );
    } finally {
      setPlanoAction(null);
    }
  }

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  /** Há alterações não salvas em relação ao último estado salvo. */
  const isDirty =
    savedForm !== null &&
    (JSON.stringify(form) !== JSON.stringify(savedForm) ||
      nome !== savedNome ||
      prefixoNome !== savedPrefixoNome ||
      crn !== savedCrn ||
      (cadastroCarregado &&
        JSON.stringify(cadastro) !== JSON.stringify(savedCadastro)) ||
      senhaAtual !== '' ||
      senhaNova !== '' ||
      senhaConfirmacao !== '' ||
      logoFile !== null ||
      file !== null);

  const expediente = formatarExpediente(
    form.horaInicioExpediente,
    form.horaFimExpediente,
  );

  // Avisa ao sair da página com alterações não salvas: recarregar/fechar a
  // aba (beforeunload) e clicar num link da sidebar (interceptação do clique
  // em fase de captura). Os botões voltar/avançar do navegador e a navegação
  // programática não são interceptáveis de forma confiável no App Router com
  // export estático.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const onClickCapture = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest(
        'a[href^="/app"]',
      ) as HTMLAnchorElement | null;
      if (!anchor || anchor.href === window.location.href) return;
      if (
        !window.confirm('Você tem alterações não salvas. Sair sem salvar?')
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('click', onClickCapture, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('click', onClickCapture, true);
    };
  }, [isDirty]);

  /** Valor base: com o checkbox marcado, o retorno acompanha a base. */
  function handleValorConsultaChange(value: number | null) {
    setForm((current) => ({
      ...current,
      valorConsultaBase: value,
      valorRetornoBase: current.valorRetornoUsaBase
        ? value
        : current.valorRetornoBase,
    }));
  }

  /** Marcar o checkbox copia a base para o retorno; desmarcar mantém o valor. */
  function handleValorRetornoUsaBaseChange(checked: boolean) {
    setForm((current) => ({
      ...current,
      valorRetornoUsaBase: checked,
      valorRetornoBase: checked
        ? current.valorConsultaBase
        : current.valorRetornoBase,
    }));
  }

  /** Editar o retorno diretamente desmarca o checkbox. */
  function handleValorRetornoChange(value: number | null) {
    setForm((current) => ({
      ...current,
      valorRetornoUsaBase: false,
      valorRetornoBase: value,
    }));
  }

  function discardChanges() {
    if (savedForm) setForm(savedForm);
    setNome(savedNome);
    setPrefixoNome(savedPrefixoNome);
    setCrn(savedCrn);
    setCadastro(savedCadastro);
    setSenhaAtual('');
    setSenhaNova('');
    setSenhaConfirmacao('');
    setFile(null);
    setFileName('');
    setCsvRows([]);
    setImportMessage('');
    setImportResult(null);
  }

  function requestTabChange(next: TabName) {
    if (next === activeTab) return;
    if (!isDirty) {
      setActiveTab(next);
      return;
    }
    setPendingTab(next);
  }

  // Aba inicial por query string (?aba=Plano): o card de pagamento da
  // sidebar navega para cá. Vale também quando a página já está aberta
  // (o clique muda só a query). Valor inválido é ignorado (fica a aba
  // inicial, Consultório). Passa por requestTabChange para respeitar o
  // aviso de alterações não salvas, como o clique na aba.
  const searchParams = useSearchParams();
  const abaParam = searchParams?.get('aba');
  useEffect(() => {
    if (
      abaParam &&
      (TABS_MINHAS.some((tab) => tab.name === abaParam) ||
        abaParam === TAB_IMPORTACAO.name)
    ) {
      requestTabChange(abaParam as TabName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abaParam]);

  async function saveSettings() {
    // Validação antes de qualquer loading: fora dos limites, avisa
    // aqui em vez de deixar a API recusar com erro genérico.
    if (
      !Number.isInteger(form.antecedenciaMarcacaoPacienteHoras) ||
      form.antecedenciaMarcacaoPacienteHoras <
        ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS ||
      form.antecedenciaMarcacaoPacienteHoras >
        ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS
    ) {
      toast.error(
        `A antecedência para o paciente marcar pelo aplicativo vai de ${ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS} a ${ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS} horas.`,
      );
      return;
    }
    if (
      !Number.isInteger(form.horizonteMarcacaoPacienteDias) ||
      form.horizonteMarcacaoPacienteDias <
        HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS ||
      form.horizonteMarcacaoPacienteDias >
        HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS
    ) {
      toast.error(
        `O horizonte de marcação pelo aplicativo vai de ${HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS} a ${HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS} dias.`,
      );
      return;
    }
    if (
      !(await confirmarAcaoEmPersona(
        "Estas configurações mudam os dados desse nutricionista",
      ))
    ) {
      return;
    }
    setSaving(true);
    try {
      const response = await apiRequest<{ configuracoes: Settings }>(
        '/me/settings',
        { method: 'PATCH', data: form, schema: settingsResponseSchema },
      );
      setForm(response.configuracoes);
      setSavedForm(response.configuracoes);
      setStoreSettings(response.configuracoes);
      toast.success('Configurações salvas.');
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível salvar as configurações.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile() {
    if (!nome.trim()) {
      toast.error('Informe o seu nome.');
      return;
    }
    // Validação dos dados de cadastro antes de qualquer loading: campo
    // preenchido errado avisa aqui, sem travar o botão em "Salvando...".
    // Campo vazio é válido (todos são opcionais; só o CPF é exigido
    // para assinar, na aba Plano).
    if (!persona && cadastroCarregado) {
      if (cadastro.cpf.trim() && !cpfValido(cadastro.cpf)) {
        toast.error('Informe um CPF válido.');
        return;
      }
      const ano = Number(cadastro.anoNascimento);
      if (
        cadastro.anoNascimento.trim() &&
        (!/^\d{4}$/.test(cadastro.anoNascimento.trim()) ||
          ano < 1900 ||
          ano > new Date().getFullYear())
      ) {
        toast.error('Informe um ano de nascimento válido.');
        return;
      }
      const telefoneDigitos = somenteDigitosCadastro(cadastro.telefone);
      if (
        cadastro.telefone.trim() &&
        telefoneDigitos.length !== 10 &&
        telefoneDigitos.length !== 11
      ) {
        toast.error('Informe um telefone válido, com DDD.');
        return;
      }
      if (
        cadastro.enderecoCep.trim() &&
        somenteDigitosCadastro(cadastro.enderecoCep).length !== 8
      ) {
        toast.error('Informe um CEP válido.');
        return;
      }
    }
    if (
      !(await confirmarAcaoEmPersona(
        "Estes dados mudam os dados desse nutricionista",
      ))
    ) {
      return;
    }
    setSaving(true);
    try {
      const response = await apiRequest<{ nutricionista: User }>('/me', {
        method: 'PATCH',
        data: { nome: nome.trim(), prefixoNome, crn: crn.trim() || null },
      });
      setUser(response.nutricionista);
      // Em persona, o perfil salvo é o do alvo: a identidade do admin
      // na auth-store não muda.
      if (!persona) {
        updateStoreUser({
          nome: response.nutricionista.nome,
          prefixoNome: response.nutricionista.prefixoNome ?? null,
          crn: response.nutricionista.crn,
        });
      }
      setSavedNome(response.nutricionista.nome);
      setPrefixoNome(response.nutricionista.prefixoNome ?? null);
      setSavedPrefixoNome(response.nutricionista.prefixoNome ?? null);
      setSavedCrn(somenteDigitos(response.nutricionista.crn ?? ''));
      // Dados de cadastro salvam junto, no mesmo botão — só fora de
      // persona e só com o cadastro carregado (sem carregar, salvar
      // apagaria o que já está gravado). Se esta parte falhar, o erro
      // aparece e o formulário continua com o que foi digitado.
      if (!persona && cadastroCarregado) {
        const { cadastro: salvo } = await apiRequest('/me/cadastro', {
          method: 'PATCH',
          data: cadastroParaPayload(cadastro),
          schema: cadastroResponseSchema,
        });
        const form = cadastroParaForm(salvo);
        setCadastro(form);
        setSavedCadastro(form);
      }
      toast.success('Dados da conta atualizados.');
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível atualizar os dados da conta.',
      );
    } finally {
      setSaving(false);
    }
  }

  /**
   * Arquivo escolhido para a logo: valida tipo e tamanho e abre o
   * modal de recorte. Nada é enviado antes de confirmar o recorte;
   * cancelar/ESC fecha o modal sem enviar.
   */
  function selectLogoFile(selected: File | null) {
    if (!selected) return;
    const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!validTypes.includes(selected.type)) {
      toast.error('Envie uma imagem PNG, JPEG ou WebP.');
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      toast.error('A logo deve ter no máximo 5 MB.');
      return;
    }
    openModal(
      <LogoRecorteModal
        arquivo={selected}
        nomeConsultorio={
          user ? nomeComPrefixo(user.nome, user.prefixoNome) : undefined
        }
        onCancelar={closeModal}
        onConfirmar={(arquivoRecortado) => {
          closeModal();
          // Guarda o recorte como prévia: se o envio falhar, o botão
          // "Enviar logo" continua ali para tentar de novo sem
          // recortar outra vez.
          if (logoPreview) URL.revokeObjectURL(logoPreview);
          setLogoFile(arquivoRecortado);
          setLogoPreview(URL.createObjectURL(arquivoRecortado));
          void uploadLogo(arquivoRecortado);
        }}
      />,
      'default',
      { title: 'Recortar logo', width: '560px' },
    );
  }

  async function uploadLogo(arquivoParaEnviar?: File) {
    const arquivo = arquivoParaEnviar ?? logoFile;
    if (!arquivo || !user) return;
    setUploadingLogo(true);
    setLogoUploadProgress(0);
    try {
      const formData = new FormData();
      formData.append('arquivo', arquivo);
      const response = await apiRequest<{ logoPath: string }>('/me/logo', {
        method: 'POST',
        data: formData,
        // Upload de até 5 MB em conexão lenta passa dos 15s padrão.
        timeout: 60_000,
        onUploadProgress: (event) => {
          if (!event.total) return;
          const percent = Math.round((event.loaded / event.total) * 100);
          // Segura em 99%: 100% só quando a API confirmar que salvou.
          setLogoUploadProgress(Math.min(99, percent));
        },
      });
      setLogoUploadProgress(100);
      setUser({ ...user, logoPath: response.logoPath });
      updateStoreUser({ logoPath: response.logoPath });
      setLogoVersion((version) => version + 1);
      setLogoFile(null);
      if (logoPreview) URL.revokeObjectURL(logoPreview);
      setLogoPreview(null);
      toast.success('Logo atualizada.');
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : 'Não foi possível enviar a logo.',
      );
    } finally {
      setUploadingLogo(false);
      setLogoUploadProgress(0);
    }
  }

  async function removeLogo() {
    if (!user?.logoPath) return;
    setRemovingLogo(true);
    try {
      await apiRequest('/me/logo', { method: 'DELETE' });
      setUser({ ...user, logoPath: null });
      updateStoreUser({ logoPath: null });
      setLogoVersion((version) => version + 1);
      toast.success('Logo removida.');
    } catch (reason) {
      toast.error(
        reason instanceof Error ? reason.message : 'Não foi possível remover a logo.',
      );
    } finally {
      setRemovingLogo(false);
    }
  }

  async function requestEmailChange() {
    const email = novoEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Informe um e-mail válido.');
      return;
    }
    if (user && email === user.email.toLowerCase()) {
      toast.error('O novo e-mail é igual ao atual.');
      return;
    }
    if (!senhaAtualTrocaEmail) {
      toast.error('Informe a senha atual para pedir a troca de e-mail.');
      return;
    }
    setRequestingEmailChange(true);
    try {
      await apiRequest('/me/email/change-request', {
        method: 'POST',
        data: { novoEmail: email, senhaAtual: senhaAtualTrocaEmail },
      });
      setEmailChangeRequested(email);
      setNovoEmail('');
      setSenhaAtualTrocaEmail('');
      toast.success(
        `Enviamos um e-mail de confirmação para ${email}. A troca só vale depois da confirmação.`,
      );
    } catch (reason) {
      toast.error(
        reason instanceof ApiError && reason.status === 409
          ? 'Já existe uma conta com este e-mail.'
          : reason instanceof ApiError && reason.status === 400
            ? 'A senha atual está incorreta.'
            : reason instanceof Error
              ? reason.message
              : 'Não foi possível pedir a troca de e-mail.',
      );
    } finally {
      setRequestingEmailChange(false);
    }
  }

  async function changePassword() {
    const motivoSenha = avaliarSenhaNova(senhaNova);
    if (motivoSenha) {
      toast.error(mensagemSenhaFraca(motivoSenha, 'A nova senha'));
      return;
    }
    if (senhaNova !== senhaConfirmacao) {
      toast.error('A confirmação não confere com a senha nova.');
      return;
    }
    setChangingPassword(true);
    try {
      await apiRequest('/me/password', {
        method: 'POST',
        data: { senhaAtual, senhaNova },
      });
      setSenhaAtual('');
      setSenhaNova('');
      setSenhaConfirmacao('');
      toast.success(
        'Senha alterada. Suas outras sessões foram encerradas por segurança.',
      );
    } catch (reason) {
      toast.error(
        reason instanceof ApiError && reason.status === 401
          ? 'A senha atual está incorreta.'
          : reason instanceof Error
            ? reason.message
            : 'Não foi possível alterar a senha.',
      );
    } finally {
      setChangingPassword(false);
    }
  }

  // "Encerrar outras sessões" (segurança item 5): mantém este
  // aparelho conectado e desloga os demais.
  async function revokeOtherSessions() {
    setRevokingOtherSessions(true);
    try {
      const response = await apiRequest<{ sessoesEncerradas: number }>(
        '/me/sessions/revoke-others',
        { method: 'POST', data: {} },
      );
      toast.success(
        response.sessoesEncerradas > 0
          ? 'Outras sessões encerradas. Este aparelho continua conectado.'
          : 'Nenhuma outra sessão ativa. Só este aparelho está conectado.',
      );
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível encerrar as outras sessões.',
      );
    } finally {
      setRevokingOtherSessions(false);
    }
  }

  async function deletarConta() {
    if (!senhaDeletar || confirmacaoDeletar !== 'EXCLUIR') return;
    setDeletandoConta(true);
    try {
      await apiRequest('/me/deletar-conta', {
        method: 'POST',
        data: { senhaAtual: senhaDeletar, confirmacao: 'EXCLUIR' },
        schema: deletarContaResponseSchema,
      });
      // Sessões revogadas e cookies limpos pela API: volta ao login
      // com o aviso de conta encerrada.
      window.location.href = '/login/?conta=deletada';
    } catch (reason) {
      // Inclui falha do gateway: a mensagem da API diz que a conta
      // não foi excluída e pede para tentar de novo.
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível excluir a conta. Tente novamente.',
      );
      setDeletandoConta(false);
    }
  }

  async function handleFile(selected?: File) {
    if (!selected) return;
    setFile(selected);
    setFileName(selected.name);
    setImportMessage('');
    setImportResult(null);
    if (!selected.name.toLowerCase().endsWith('.csv')) {
      setCsvRows([]);
      setImportMessage('Selecione um arquivo .csv para continuar.');
      return;
    }
    try {
      const text = await selected.text();
      const rows = parseFoodCsv(text);
      setCsvRows(rows);
      setImportMessage(
        rows.length
          ? `${rows.length} linhas lidas. Confira a prévia antes de confirmar.`
          : 'O arquivo não contém linhas de dados para importar.',
      );
    } catch {
      setCsvRows([]);
      setImportMessage(
        'Não foi possível ler o arquivo. Confira o formato e tente novamente.',
      );
    }
  }

  async function applyImport() {
    if (!file || !validRows.length) return;
    setImporting(true);
    try {
      const formData = new FormData();
      formData.append('arquivo', file);
      formData.append('sobrescrever', String(overwrite));
      const response = await apiRequest<{ importacao: FoodImportSummary }>(
        '/admin/foods/import',
        { method: 'POST', data: formData },
      );
      setImportResult(response.importacao);
      setImportMessage(
        `${response.importacao.importados} importados, ` +
          `${response.importacao.atualizados} atualizados e ` +
          `${response.importacao.ignorados} ignorados.`,
      );
      setCsvRows([]);
      setFileName('');
      setFile(null);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível importar o arquivo.',
      );
    } finally {
      setImporting(false);
    }
  }

  const tabs = isAdmin ? [...TABS_MINHAS, TAB_IMPORTACAO] : TABS_MINHAS;

  return (
    <div className="min-h-screen main">
      <div className="content">
        <div className="mb-6">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
            SISTEMA E DADOS
          </div>
          <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
            Configurações
          </h1>
          <p className="mt-1 max-w-[650px] text-[12px] leading-5 text-[var(--muted)]">
            Personalize o funcionamento do consultório e gerencie a
            importação da sua base de alimentos.
          </p>
        </div>
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
          <aside className="panel p-2">
            <div className="px-3 py-2 text-[9px] font-bold tracking-[1.1px] text-[var(--muted)]">
              MINHAS CONFIGURAÇÕES
            </div>
            {TABS_MINHAS.map(({ name, icon: Icon, desc }) => (
              <button
                key={name}
                onClick={() => requestTabChange(name)}
                className={`flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition ${activeTab === name ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : 'text-[var(--muted)] hover:bg-[var(--panel-soft)]'}`}
              >
                <Icon size={17} className="mt-0.5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-[12px] font-semibold ${activeTab === name ? 'text-[var(--ink-soft)]' : 'text-[var(--ink-soft)]'}`}
                  >
                    {name}
                  </span>
                  <span className="mt-1 block text-[10px] leading-4 text-[var(--muted)]">
                    {desc}
                  </span>
                </span>
                {activeTab === name && (
                  <ChevronRight size={14} className="mt-1" />
                )}
              </button>
            ))}
            {isAdmin && (
              <>
                <div className="px-3 py-2 text-[9px] font-bold tracking-[1.1px] text-[var(--muted)]">
                  ADMINISTRAÇÃO
                </div>
                <button
                  onClick={() => requestTabChange(TAB_IMPORTACAO.name)}
                  className={`flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition ${activeTab === TAB_IMPORTACAO.name ? 'bg-[var(--green-soft)] text-[var(--green-text)]' : 'text-[var(--muted)] hover:bg-[var(--panel-soft)]'}`}
                >
                  <Database size={17} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-[12px] font-semibold ${activeTab === TAB_IMPORTACAO.name ? 'text-[var(--ink-soft)]' : 'text-[var(--ink-soft)]'}`}
                    >
                      {TAB_IMPORTACAO.name}
                    </span>
                    <span className="mt-1 block text-[10px] leading-4 text-[var(--muted)]">
                      {TAB_IMPORTACAO.desc}
                    </span>
                  </span>
                  {activeTab === TAB_IMPORTACAO.name && (
                    <ChevronRight size={14} className="mt-1" />
                  )}
                </button>
              </>
            )}
            <div className="mx-2 mt-3 rounded-xl bg-[var(--panel-soft)] p-3">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--ink-soft)]">
                <ShieldCheck size={14} />
                Seus dados
              </div>
              <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">
                Use apenas dados autorizados e mantenha informações clínicas
                protegidas.
              </p>
            </div>
          </aside>
          <section className="panel min-w-0 overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-[12px] text-[var(--muted)]">
                Carregando configurações...
              </div>
            ) : (
              <>
                {activeTab === 'Consultório' && (
                  <>
                    <div className="border-b border-[var(--line)] p-5">
                      <h2 className="section-title">Consultório</h2>
                      <p className="section-subtitle">
                        Valores, expediente e organização da agenda.
                      </p>
                    </div>
                    <div className="divide-y divide-[var(--line)] px-5">
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Valor base da consulta
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Usado como sugestão ao fechar a consulta. O
                            Financeiro passa a usá-lo na próxima versão.
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)] sm:w-[220px]">
                          R$
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={form.valorConsultaBase ?? ''}
                            onChange={(e) =>
                              handleValorConsultaChange(
                                e.target.value === ''
                                  ? null
                                  : Number(e.target.value),
                              )
                            }
                            placeholder="Ex.: 150,00"
                            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                          />
                        </label>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Valor do retorno
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Valor separado para consultas de retorno.
                          </div>
                        </div>
                        <div className="sm:w-[220px]">
                          <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)]">
                            R$
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={
                                form.valorRetornoUsaBase
                                  ? (form.valorConsultaBase ?? '')
                                  : (form.valorRetornoBase ?? '')
                              }
                              onChange={(e) =>
                                handleValorRetornoChange(
                                  e.target.value === ''
                                    ? null
                                    : Number(e.target.value),
                                )
                              }
                              placeholder="Ex.: 100,00"
                              className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                            />
                          </label>
                          <label className="mt-2 flex items-center gap-2 text-[11px] text-[var(--ink-soft)]">
                            <input
                              type="checkbox"
                              checked={form.valorRetornoUsaBase}
                              onChange={(e) =>
                                handleValorRetornoUsaBaseChange(
                                  e.target.checked,
                                )
                              }
                              className="accent-[var(--green)]"
                            />
                            Usar o mesmo valor da consulta
                          </label>
                        </div>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Horário de expediente
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Agendamentos fora desse horário pedem confirmação
                            antes de serem criados.
                          </div>
                        </div>
                        <div className="sm:w-[220px]">
                          <div className="flex items-center gap-2">
                            <input
                              type="time"
                              aria-label="Início do expediente"
                              value={form.horaInicioExpediente}
                              onChange={(e) =>
                                set('horaInicioExpediente', e.target.value)
                              }
                              className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                            />
                            <span className="text-[11px] text-[var(--muted)]">até</span>
                            <input
                              type="time"
                              aria-label="Fim do expediente"
                              value={form.horaFimExpediente}
                              onChange={(e) =>
                                set('horaFimExpediente', e.target.value)
                              }
                              className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                            />
                          </div>
                          <p
                            className={`mt-2 text-[11px] ${expediente.valido ? 'text-[var(--muted)]' : 'text-[var(--red-text)]'}`}
                          >
                            {expediente.texto}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Dias de atendimento
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Dias em que o consultório atende.
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 sm:w-[220px]">
                          {DIAS_SEMANA_LABELS.map((label, day) => (
                            <label
                              key={day}
                              className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-2.5 py-2 text-[11px] text-[var(--ink-soft)]"
                            >
                              <input
                                type="checkbox"
                                checked={form.diasAtendimento.includes(day)}
                                onChange={(e) =>
                                  set(
                                    'diasAtendimento',
                                    e.target.checked
                                      ? [...form.diasAtendimento, day].sort()
                                      : form.diasAtendimento.filter(
                                          (d) => d !== day,
                                        ),
                                  )
                                }
                                className="accent-[var(--green)]"
                              />
                              {label.slice(0, 3)}
                            </label>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Duração padrão da consulta
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Duração sugerida ao criar um agendamento.
                          </div>
                        </div>
                        <select
                          value={form.duracaoConsultaPadraoMin}
                          onChange={(e) =>
                            set('duracaoConsultaPadraoMin', Number(e.target.value))
                          }
                          className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)] sm:w-[220px]"
                        >
                          {[15, 30, 45, 60, 90, 120].map((min) => (
                            <option key={min} value={min}>
                              {min} minutos
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Intervalo entre consultas
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Pausa sugerida entre um atendimento e o próximo.
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)] sm:w-[220px]">
                          <input
                            type="number"
                            min={0}
                            max={120}
                            step={5}
                            value={form.intervaloEntreConsultasMin}
                            onChange={(e) =>
                              set(
                                'intervaloEntreConsultasMin',
                                Number(e.target.value),
                              )
                            }
                            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                          />
                          minutos
                        </label>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Formas de pagamento aceitas
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Formas oferecidas aos pacientes.
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 sm:w-[220px]">
                          {Object.entries(FORMAS_PAGAMENTO_LABELS).map(
                            ([value, label]) => (
                              <label
                                key={value}
                                className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-2.5 py-2 text-[11px] text-[var(--ink-soft)]"
                              >
                                <input
                                  type="checkbox"
                                  checked={form.formasPagamento.includes(
                                    value as (typeof form.formasPagamento)[number],
                                  )}
                                  onChange={(e) =>
                                    set(
                                      'formasPagamento',
                                      e.target.checked
                                        ? [
                                            ...form.formasPagamento,
                                            value as (typeof form.formasPagamento)[number],
                                          ]
                                        : form.formasPagamento.filter(
                                            (f) => f !== value,
                                          ),
                                    )
                                  }
                                  className="accent-[var(--green)]"
                                />
                                {label}
                              </label>
                            ),
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Primeiro dia da semana
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Define a organização da agenda.
                          </div>
                        </div>
                        <select
                          value={form.primeiroDiaSemana}
                          onChange={(e) =>
                            set(
                              'primeiroDiaSemana',
                              e.target.value as Settings['primeiroDiaSemana'],
                            )
                          }
                          className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)] sm:w-[220px]"
                        >
                          <option value="segunda">Segunda-feira</option>
                          <option value="domingo">Domingo</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Fuso horário
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Fuso usado para horários e lembretes.
                          </div>
                        </div>
                        <select
                          value={form.timezone}
                          onChange={(e) => set('timezone', e.target.value)}
                          className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)] sm:w-[220px]"
                        >
                          {FUSOS_HORARIOS_BRASIL.map((tz) => (
                            <option key={tz} value={tz}>
                              {tz.replace('_', ' ')}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Avisar ao cancelar com menos de X horas
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Cancelamentos próximos da consulta pedem
                            confirmação. No aplicativo, é o prazo para o
                            paciente cancelar ou remarcar. Use 0 para
                            desativar o aviso e liberar até o horário da
                            consulta.
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)] sm:w-[220px]">
                          <input
                            type="number"
                            min={0}
                            max={168}
                            value={form.avisoCancelamentoHoras}
                            onChange={(e) =>
                              set('avisoCancelamentoHoras', Number(e.target.value))
                            }
                            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                          />
                          horas
                        </label>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Antecedência para o paciente marcar pelo
                            aplicativo
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Tempo mínimo entre o pedido no aplicativo e a
                            consulta, para marcar e para remarcar. Use 0
                            para permitir o próximo horário livre. De{' '}
                            {ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS} a{' '}
                            {ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS} horas.
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)] sm:w-[220px]">
                          <input
                            type="number"
                            min={ANTECEDENCIA_MARCACAO_PACIENTE_MIN_HORAS}
                            max={ANTECEDENCIA_MARCACAO_PACIENTE_MAX_HORAS}
                            step={1}
                            aria-label="Antecedência para o paciente marcar pelo aplicativo, em horas"
                            value={form.antecedenciaMarcacaoPacienteHoras}
                            onChange={(e) =>
                              set(
                                'antecedenciaMarcacaoPacienteHoras',
                                Number(e.target.value),
                              )
                            }
                            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                          />
                          horas
                        </label>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Até quantos dias à frente o paciente pode marcar
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Horizonte de marcação pelo aplicativo, para
                            marcar e para remarcar. De{' '}
                            {HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS} a{' '}
                            {HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS} dias.
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)] sm:w-[220px]">
                          <input
                            type="number"
                            min={HORIZONTE_MARCACAO_PACIENTE_MIN_DIAS}
                            max={HORIZONTE_MARCACAO_PACIENTE_MAX_DIAS}
                            step={1}
                            aria-label="Até quantos dias à frente o paciente pode marcar pelo aplicativo"
                            value={form.horizonteMarcacaoPacienteDias}
                            onChange={(e) =>
                              set(
                                'horizonteMarcacaoPacienteDias',
                                Number(e.target.value),
                              )
                            }
                            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                          />
                          dias
                        </label>
                      </div>
                    </div>
                    <div className="flex justify-end border-t border-[var(--line)] bg-[var(--panel-soft)] px-5 py-4">
                      <button
                        className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={saveSettings}
                        disabled={saving}
                      >
                        <Save size={14} />
                        {saving ? 'Salvando...' : 'Salvar preferências'}
                      </button>
                    </div>
                  </>
                )}
                {activeTab === 'Cálculos' && (
                  <>
                    <div className="border-b border-[var(--line)] p-5">
                      <h2 className="section-title">Cálculos</h2>
                      <p className="section-subtitle">
                        Fórmula padrão e fatores de atividade usados no cálculo
                        de TMB e GET.
                      </p>
                    </div>
                    <div className="divide-y divide-[var(--line)] px-5">
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Fórmula padrão
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Fórmula usada para calcular a TMB nas medições.
                          </div>
                        </div>
                        <select
                          value={form.formulaPadrao}
                          onChange={(e) =>
                            set(
                              'formulaPadrao',
                              e.target.value as Settings['formulaPadrao'],
                            )
                          }
                          className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)] sm:w-[220px]"
                        >
                          <option value="mifflin">Mifflin-St Jeor</option>
                          <option value="harris_benedict">
                            Harris-Benedict
                          </option>
                        </select>
                      </div>
                      <div className="py-5">
                        <div className="text-[12px] font-semibold text-[var(--ink)]">
                          Fatores de atividade
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--muted)]">
                          Multiplicadores da TMB para o GET, por nível de
                          atividade.
                        </p>
                        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {(
                            [
                              ['sedentario', 'Sedentário'],
                              ['leve', 'Leve'],
                              ['moderado', 'Moderado'],
                              ['ativo', 'Ativo'],
                              ['muito_ativo', 'Muito ativo'],
                            ] as const
                          ).map(([key, label]) => (
                            <label
                              key={key}
                              className="block text-[11px] text-[var(--ink-soft)]"
                            >
                              {label}
                              <input
                                type="number"
                                min={1}
                                max={3}
                                step="0.001"
                                value={form.fatoresAtividade[key]}
                                onChange={(e) =>
                                  set('fatoresAtividade', {
                                    ...form.fatoresAtividade,
                                    [key]: Number(e.target.value),
                                  })
                                }
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end border-t border-[var(--line)] bg-[var(--panel-soft)] px-5 py-4">
                      <button
                        className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={saveSettings}
                        disabled={saving}
                      >
                        <Save size={14} />
                        {saving ? 'Salvando...' : 'Salvar preferências'}
                      </button>
                    </div>
                  </>
                )}
                {activeTab === 'Conta' && (
                  <>
                    <div className="border-b border-[var(--line)] p-5">
                      <h2 className="section-title">Conta</h2>
                      <p className="section-subtitle">
                        Seus dados de identificação e a senha de acesso.
                      </p>
                    </div>
                    <div className="divide-y divide-[var(--line)] px-5">
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Nome
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Nome exibido nos planos e recibos. Escolha o
                            prefixo para não precisar escrever no nome
                            {nome.trim()
                              ? `: ${nomeComPrefixo(nome, prefixoNome)}`
                              : '.'}
                          </div>
                        </div>
                        <div className="flex gap-2 sm:w-[320px]">
                          <select
                            aria-label="Prefixo do nome"
                            value={prefixoNome ?? ''}
                            onChange={(e) =>
                              setPrefixoNome(
                                e.target.value === ''
                                  ? null
                                  : (e.target.value as PrefixoNome),
                              )
                            }
                            className="w-[92px] shrink-0 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                          >
                            <option value="">Nenhum</option>
                            <option value="dr">Dr.</option>
                            <option value="dra">Dra.</option>
                          </select>
                          <input
                            type="text"
                            aria-label="Nome"
                            value={nome}
                            onChange={(e) => setNome(e.target.value)}
                            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                          />
                        </div>
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            E-mail
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Usado para entrar e para receber e-mails do
                            sistema.
                          </div>
                        </div>
                        <input
                          type="email"
                          value={user?.email ?? ''}
                          disabled
                          className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[11px] text-[var(--muted)] sm:w-[220px]"
                        />
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            CRN
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Registro no Conselho Regional de Nutrição.
                          </div>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={crn}
                          onChange={(e) => setCrn(somenteDigitos(e.target.value))}
                          placeholder="Ex.: 123456"
                          className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)] sm:w-[220px]"
                        />
                      </div>
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Logo do consultório
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Aparece nos recibos e relatórios em PDF. PNG, JPEG
                            ou WebP com até 5 MB — você recorta a imagem antes
                            de enviar.
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {user?.logoPath && !logoPreview ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={`/api/me/logo?v=${logoVersion}`}
                              alt="Logo do consultório"
                              className="h-12 w-12 rounded-lg border border-[var(--line)] bg-[var(--panel)] object-contain"
                            />
                          ) : logoPreview ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={logoPreview}
                              alt="Pré-visualização da logo"
                              className="h-12 w-12 rounded-lg border border-[var(--line)] bg-[var(--panel)] object-contain"
                            />
                          ) : (
                            <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-[var(--line)] text-[10px] text-[var(--muted)]">
                              Sem logo
                            </span>
                          )}
                          {!persona && (
                            <>
                              <label
                                className={`rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-semibold text-[var(--ink-soft)] ${
                                  uploadingLogo
                                    ? 'pointer-events-none opacity-50'
                                    : 'cursor-pointer'
                                }`}
                              >
                                Escolher arquivo
                                <input
                                  type="file"
                                  disabled={uploadingLogo}
                                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                                  className="hidden"
                                  onChange={(e) => {
                                    selectLogoFile(e.target.files?.[0] ?? null);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              {(logoFile || uploadingLogo) && (
                                <button
                                  type="button"
                                  className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                                  onClick={() => void uploadLogo()}
                                  disabled={uploadingLogo}
                                >
                                  <UploadCloud size={14} />
                                  {uploadingLogo
                                    ? `Enviando logo… ${logoUploadProgress}%`
                                    : 'Enviar logo'}
                                </button>
                              )}
                              {user?.logoPath && !logoFile && (
                                <button
                                  type="button"
                                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-semibold text-[var(--ink-soft)] disabled:cursor-not-allowed disabled:opacity-50"
                                  onClick={removeLogo}
                                  disabled={removingLogo}
                                >
                                  {removingLogo ? 'Removendo...' : 'Remover'}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                      <div className="py-5">
                        <div className="text-[12px] font-semibold text-[var(--ink)]">
                          Dados de cadastro
                        </div>
                        <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
                          Usados na cobrança da assinatura. O CPF é
                          obrigatório para assinar; ano de nascimento,
                          telefone e endereço são opcionais.
                        </p>
                        {persona ? (
                          <p className="mt-3 text-[11px] text-[var(--muted)]">
                            CPF, telefone e endereço só o próprio
                            nutricionista vê e altera — em modo persona
                            estes dados não aparecem.
                          </p>
                        ) : cadastroErro && !cadastroCarregado ? (
                          <div className="mt-3 flex flex-wrap items-center gap-3">
                            <span className="text-[11px] text-[var(--red-text)]">
                              Não foi possível carregar os dados de
                              cadastro.
                            </span>
                            <button
                              type="button"
                              className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
                              onClick={() => void carregarCadastro()}
                            >
                              Tentar de novo
                            </button>
                          </div>
                        ) : (
                          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                              CPF
                              <input
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                value={cadastro.cpf}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    cpf: formatarCpf(e.target.value),
                                  }))
                                }
                                placeholder="000.000.000-00"
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                              Ano de nascimento
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={4}
                                value={cadastro.anoNascimento}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    anoNascimento:
                                      somenteDigitosCadastro(
                                        e.target.value,
                                      ).slice(0, 4),
                                  }))
                                }
                                placeholder="Ex.: 1990"
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                              Telefone
                              <input
                                type="tel"
                                inputMode="numeric"
                                autoComplete="tel"
                                value={cadastro.telefone}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    telefone: formatarTelefone(
                                      e.target.value,
                                    ),
                                  }))
                                }
                                placeholder="(00) 00000-0000"
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                              CEP
                              <input
                                type="text"
                                inputMode="numeric"
                                autoComplete="postal-code"
                                value={cadastro.enderecoCep}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    enderecoCep: formatarCep(e.target.value),
                                  }))
                                }
                                placeholder="00000-000"
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)] sm:col-span-2">
                              Rua
                              <input
                                type="text"
                                autoComplete="street-address"
                                value={cadastro.enderecoRua}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    enderecoRua: e.target.value,
                                  }))
                                }
                                placeholder="Ex.: Av. Nazaré"
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                              Número
                              <input
                                type="text"
                                value={cadastro.enderecoNumero}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    enderecoNumero: e.target.value,
                                  }))
                                }
                                placeholder="Ex.: 123"
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                              Complemento
                              <input
                                type="text"
                                value={cadastro.enderecoComplemento}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    enderecoComplemento: e.target.value,
                                  }))
                                }
                                placeholder="Ex.: Sala 4"
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                              Bairro
                              <input
                                type="text"
                                value={cadastro.enderecoBairro}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    enderecoBairro: e.target.value,
                                  }))
                                }
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                              Cidade
                              <input
                                type="text"
                                autoComplete="address-level2"
                                value={cadastro.enderecoCidade}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    enderecoCidade: e.target.value,
                                  }))
                                }
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              />
                            </label>
                            <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                              UF
                              <select
                                aria-label="UF"
                                value={cadastro.enderecoUf}
                                disabled={!cadastroCarregado}
                                onChange={(e) =>
                                  setCadastro((atual) => ({
                                    ...atual,
                                    enderecoUf: e.target.value,
                                  }))
                                }
                                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)] disabled:opacity-50"
                              >
                                <option value="">Selecione</option>
                                {UFS.map((uf) => (
                                  <option key={uf} value={uf}>
                                    {uf}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        )}
                      </div>
                      <div className="flex justify-end py-4">
                        <button
                          className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                          onClick={saveProfile}
                          disabled={saving}
                        >
                          <Save size={14} />
                          {saving ? 'Salvando...' : 'Salvar dados da conta'}
                        </button>
                      </div>
                      {!persona && (
                      <div className="py-5">
                        <div className="text-[12px] font-semibold text-[var(--ink)]">
                          Trocar e-mail
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--muted)]">
                          Informe a senha atual e o endereço novo. Enviamos
                          um link de confirmação para o endereço novo — a
                          troca só vale depois da confirmação, e o link
                          expira em 1 hora. Depois da troca, todas as
                          sessões são encerradas e você entra de novo com o
                          novo e-mail.
                        </p>
                        {emailChangeRequested && (
                          <p className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]">
                            Confirmação enviada para {emailChangeRequested}.
                            Confira a caixa de entrada do novo endereço.
                          </p>
                        )}
                        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                          <input
                            type="email"
                            value={novoEmail}
                            onChange={(e) => setNovoEmail(e.target.value)}
                            placeholder="Novo e-mail"
                            autoComplete="email"
                            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)] sm:max-w-[320px]"
                          />
                          <input
                            type="password"
                            value={senhaAtualTrocaEmail}
                            onChange={(e) =>
                              setSenhaAtualTrocaEmail(e.target.value)
                            }
                            placeholder="Senha atual"
                            autoComplete="current-password"
                            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)] sm:max-w-[200px]"
                          />
                          <button
                            className="btn-primary shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
                            onClick={requestEmailChange}
                            disabled={
                              requestingEmailChange ||
                              !novoEmail.trim() ||
                              !senhaAtualTrocaEmail
                            }
                          >
                            {requestingEmailChange
                              ? 'Enviando...'
                              : 'Enviar confirmação'}
                          </button>
                        </div>
                      </div>
                      )}
                      {!persona && (
                      <div className="py-5">
                        <div className="text-[12px] font-semibold text-[var(--ink)]">
                          Trocar senha
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--muted)]">
                          {SENHA_REGRA_TEXTO} Ao trocar, suas outras
                          sessões são encerradas.
                        </p>
                        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                            Senha atual
                            <input
                              type="password"
                              value={senhaAtual}
                              onChange={(e) => setSenhaAtual(e.target.value)}
                              autoComplete="current-password"
                              className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)]"
                            />
                          </label>
                          <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                            Senha nova
                            <input
                              type="password"
                              value={senhaNova}
                              onChange={(e) => setSenhaNova(e.target.value)}
                              autoComplete="new-password"
                              className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)]"
                            />
                          </label>
                          <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                            Confirmar senha nova
                            <input
                              type="password"
                              value={senhaConfirmacao}
                              onChange={(e) =>
                                setSenhaConfirmacao(e.target.value)
                              }
                              autoComplete="new-password"
                              className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)]"
                            />
                          </label>
                        </div>
                        <div className="mt-4 flex justify-end">
                          <button
                            className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                            onClick={changePassword}
                            disabled={
                              changingPassword ||
                              !senhaAtual ||
                              !senhaNova ||
                              !senhaConfirmacao
                            }
                          >
                            <LockKeyhole size={14} />
                            {changingPassword ? 'Alterando...' : 'Alterar senha'}
                          </button>
                        </div>
                      </div>
                      )}
                      {!persona && (
                      <div className="py-5">
                        <div className="text-[12px] font-semibold text-[var(--ink)]">
                          Sessões
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--muted)]">
                          Encerra o acesso em todos os outros aparelhos e
                          navegadores. Este aparelho continua conectado.
                          Use se você entrou em um computador que não é
                          seu ou suspeita de acesso indevido.
                        </p>
                        <div className="mt-4 flex justify-end">
                          <button
                            type="button"
                            className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
                            onClick={revokeOtherSessions}
                            disabled={revokingOtherSessions}
                          >
                            <ShieldCheck size={14} />
                            {revokingOtherSessions
                              ? 'Encerrando...'
                              : 'Encerrar outras sessões'}
                          </button>
                        </div>
                      </div>
                      )}
                      {!persona && (
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Tour de boas-vindas
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Passeio rápido pelas áreas principais do
                            SalgaApp, como no primeiro acesso.
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary shrink-0"
                          onClick={() => setTourAberto(true)}
                        >
                          Ver tour de novo
                        </button>
                      </div>
                      )}
                      {!persona && !isAdmin && (
                      <div className="py-5">
                        <div className="text-[12px] font-semibold text-[var(--red-text)]">
                          Deletar conta
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--muted)]">
                          Encerra sua conta e desconecta todas as sessões.
                          Seus dados não são apagados agora: você tem 1
                          ano para voltar, cadastrando-se de novo com o
                          mesmo e-mail e escolhendo restaurar como estava
                          ou começar do zero. Passado esse prazo, os
                          dados são apagados de verdade.
                          {assinatura &&
                          (assinatura.status === 'ativa' ||
                            assinatura.status === 'inadimplente')
                            ? ` A renovação da assinatura será cancelada, sem reembolso${
                                assinatura.renovacaoEm
                                  ? `; o período já pago vale até ${formatarData(assinatura.renovacaoEm)}`
                                  : ''
                              }.`
                            : assinatura?.status === 'vip'
                              ? ' Seu acesso VIP será encerrado.'
                              : assinatura?.status === 'teste'
                                ? ' O período de teste não é prorrogado.'
                                : ''}
                        </p>
                        <div className="mt-4 flex justify-end">
                          <button
                            type="button"
                            className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
                            onClick={() => {
                              setSenhaDeletar('');
                              setConfirmacaoDeletar('');
                              setDeletarAberto(true);
                            }}
                          >
                            <ShieldAlert size={14} />
                            Deletar conta
                          </button>
                        </div>
                      </div>
                      )}
                    </div>
                  </>
                )}
                {activeTab === 'Plano' && (
                  <>
                    <div className="border-b border-[var(--line)] p-5">
                      <h2 className="section-title">Plano</h2>
                      <p className="section-subtitle">
                        Seu plano e as cobranças.
                      </p>
                    </div>
                    <div className="divide-y divide-[var(--line)] px-5">
                      {avisoPagamento && (
                        <div className="py-5">
                          <div
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-4 ${
                              avisoPagamento.tipo === 'bloqueada'
                                ? 'bg-[var(--amber-soft)]'
                                : 'bg-[var(--green-soft)]'
                            }`}
                            role="status"
                          >
                            <div className="flex items-start gap-2">
                              {avisoPagamento.tipo === 'bloqueada' ? (
                                <CircleAlert
                                  size={15}
                                  className="mt-0.5 shrink-0 text-[var(--amber-text)]"
                                />
                              ) : (
                                <CheckCircle2
                                  size={15}
                                  className="mt-0.5 shrink-0 text-[var(--green-text)]"
                                />
                              )}
                              <div>
                                <div className="text-[12px] font-semibold text-[var(--ink)]">
                                  {avisoPagamento.tipo === 'bloqueada'
                                    ? 'O navegador bloqueou a nova aba'
                                    : 'Pagamento aberto em outra aba'}
                                </div>
                                <p className="mt-1 text-[11px] leading-5 text-[var(--ink-soft)]">
                                  {avisoPagamento.tipo === 'bloqueada'
                                    ? avisoPagamento.acao === 'assinatura'
                                      ? 'Sua assinatura já foi preparada — não clique em assinar de novo. Abra a página de pagamento pelo botão ao lado, conclua por lá e volte para esta aba do SalgaApp ao terminar.'
                                      : 'Abra a página de pagamento pelo botão ao lado, conclua por lá e volte para esta aba do SalgaApp ao terminar.'
                                    : 'Conclua o pagamento na outra aba e volte para esta aba do SalgaApp ao terminar. Esta página continua aberta aqui.'}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              <a
                                href={avisoPagamento.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-primary"
                              >
                                {avisoPagamento.tipo === 'bloqueada'
                                  ? 'Abrir página de pagamento'
                                  : 'Abrir de novo'}
                              </a>
                              <button
                                type="button"
                                className="btn-secondary text-[11px]"
                                onClick={() => setAvisoPagamento(null)}
                              >
                                Fechar aviso
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                      {planoLoading ? (
                        <div className="py-8 text-center text-[12px] text-[var(--muted)]">
                          Carregando plano...
                        </div>
                      ) : planoError || !assinatura ? (
                        <>
                          <div className="py-5">
                            <div className="flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--red-soft)] p-3 text-[11px] text-[var(--red-text)]">
                              <CircleAlert
                                size={15}
                                className="mt-0.5 shrink-0 text-[var(--red-text)]"
                              />
                              <span>
                                Não foi possível carregar o plano. Tente
                                novamente mais tarde.
                              </span>
                            </div>
                          </div>
                          <CatalogoPlanos
                            planos={planosEstaticos()}
                            assinatura={null}
                            planoAction={planoAction}
                            emPersona={!!persona}
                            metodoAssinatura={metodoAssinatura}
                            onMetodoAssinaturaChange={setMetodoAssinatura}
                            onCheckout={(planoId) =>
                              void handleCheckout(planoId)
                            }
                          />
                        </>
                      ) : (
                        <>
                          <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="text-[12px] font-semibold text-[var(--ink)]">
                                Plano ativo
                              </div>
                              <div className="mt-1 text-[11px] text-[var(--muted)]">
                                {assinatura.planoNome
                                  ? `${assinatura.planoNome} — ${assinatura.tipoPlano ? TIPO_PLANO_LABELS[assinatura.tipoPlano] : 'Assinatura'}`
                                  : 'Você ainda não tem um plano ativo.'}
                              </div>
                              {assinatura.tipoPlano === 'vip' && (
                                <div className="mt-1 text-[11px] text-[var(--muted)]">
                                  Sem cobrança — acesso liberado pelo
                                  administrador.
                                </div>
                              )}
                              {assinatura.tipoPlano === 'assinatura' && (
                                <div className="mt-1 text-[11px] text-[var(--muted)]">
                                  R$ 35/mês
                                </div>
                              )}
                              {assinatura.inicioEm && (
                                <div className="mt-1 text-[11px] text-[var(--muted)]">
                                  Desde {formatarData(assinatura.inicioEm)}
                                </div>
                              )}
                              {assinatura.renovacaoEm &&
                                assinatura.tipoPlano === 'assinatura' && (
                                  <div className="mt-1 text-[11px] text-[var(--muted)]">
                                    {assinatura.cancelamentoAgendado
                                      ? 'Encerra em '
                                      : 'Renova em '}
                                    {formatarData(assinatura.renovacaoEm)}
                                  </div>
                                )}
                              {assinatura.proximaCobranca && (
                                <div className="mt-1 text-[11px] text-[var(--muted)]">
                                  Próxima cobrança:{' '}
                                  {formatarData(assinatura.proximaCobranca.data)}{' '}
                                  ·{' '}
                                  {formatarReais(assinatura.proximaCobranca.valor)}
                                </div>
                              )}
                              {assinatura.proximaCobranca &&
                                diasAte(assinatura.proximaCobranca.data) >= 0 &&
                                diasAte(assinatura.proximaCobranca.data) <= 5 && (
                                  <div className="mt-1 text-[11px] text-[var(--amber-text)]">
                                    {diasAte(assinatura.proximaCobranca.data) ===
                                    0
                                      ? 'A próxima cobrança é hoje.'
                                      : diasAte(assinatura.proximaCobranca.data) ===
                                          1
                                        ? 'A próxima cobrança é amanhã.'
                                        : `A próxima cobrança é em ${diasAte(assinatura.proximaCobranca.data)} dias.`}
                                  </div>
                                )}
                              {assinatura.status === 'teste' &&
                                assinatura.trialFimEm && (
                                  <div className="mt-1 text-[11px] text-[var(--muted)]">
                                    Teste gratuito até{' '}
                                    {formatarData(assinatura.trialFimEm)}
                                    {diasAte(assinatura.trialFimEm) > 0 &&
                                      ` · faltam ${diasAte(assinatura.trialFimEm)} dia${diasAte(assinatura.trialFimEm) === 1 ? '' : 's'}`}
                                    {diasAte(assinatura.trialFimEm) === 0 &&
                                      ' · termina hoje'}
                                  </div>
                                )}
                              {assinatura.testeExpirado &&
                                assinatura.trialFimEm && (
                                  <div className="mt-1 text-[11px] text-[var(--muted)]">
                                    Seu teste gratuito terminou em{' '}
                                    {formatarData(assinatura.trialFimEm)}.
                                    Assine o plano para continuar com acesso a
                                    tudo no sistema.
                                  </div>
                                )}
                              {assinatura.status === 'inadimplente' &&
                                !assinatura.cancelamentoAgendado && (
                                  <div className="mt-1 text-[11px] text-[var(--red-text)]">
                                    O pagamento está em atraso. Regularize
                                    em Gerenciar cobrança para não perder o
                                    acesso.
                                  </div>
                                )}
                            </div>
                            <span
                              className={`pill ${
                                assinatura.cancelamentoAgendado &&
                                (assinatura.status === 'ativa' ||
                                  assinatura.status === 'inadimplente')
                                  ? 'bg-[var(--amber-soft)] text-[var(--amber-text)]'
                                  : STATUS_ASSINATURA_LABELS[
                                      assinatura.status
                                    ].className
                              }`}
                            >
                              {assinatura.cancelamentoAgendado &&
                              (assinatura.status === 'ativa' ||
                                assinatura.status === 'inadimplente')
                                ? 'Renovação cancelada'
                                : STATUS_ASSINATURA_LABELS[assinatura.status]
                                    .label}
                            </span>
                          </div>
                          {!assinatura.cobrancaConfigurada && (
                            <div className="py-5">
                              <div className="flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[11px] text-[var(--ink-soft)]">
                                <Info
                                  size={15}
                                  className="mt-0.5 shrink-0 text-[var(--green-text)]"
                                />
                                <span>
                                  A cobrança ainda não foi configurada. A
                                  assinatura ficará disponível quando a
                                  cobrança for configurada.
                                </span>
                              </div>
                            </div>
                          )}
                          {assinatura.cobrancaConfigurada &&
                            (assinatura.status === 'ativa' ||
                              assinatura.status === 'inadimplente') &&
                            !assinatura.cancelamentoAgendado &&
                            !persona && (
                              <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                  <div className="text-[12px] font-semibold text-[var(--ink)]">
                                    Cobrança
                                  </div>
                                  <div className="mt-1 text-[11px] text-[var(--muted)]">
                                    Veja e pague a fatura atual. Abre em outra aba e o SalgaApp continua aberto aqui.
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                                  onClick={() => void handlePortal()}
                                  disabled={planoAction !== null}
                                >
                                  {planoAction === 'portal'
                                    ? 'Abrindo...'
                                    : 'Gerenciar cobrança'}
                                </button>
                              </div>
                            )}
                          {(assinatura.status === 'ativa' ||
                            assinatura.status === 'inadimplente') &&
                            !assinatura.cancelamentoAgendado &&
                            !persona && (
                              <div className="py-5">
                                <div className="text-[12px] font-semibold text-[var(--ink)]">
                                  Forma de pagamento
                                </div>
                                <p className="mt-1 text-[11px] text-[var(--muted)]">
                                  {assinatura.status === 'inadimplente'
                                    ? 'Vale para as próximas cobranças. A cobrança vencida continua na forma original: pague-a em Gerenciar cobrança para regularizar.'
                                    : 'Vale para a próxima cobrança.'}
                                </p>
                                <div className="mt-3 flex flex-wrap gap-2">
                                  {(['cartao', 'pix', 'boleto'] as const).map(
                                    (metodo) => {
                                      const isCurrent =
                                        assinatura.proximaFormaPagamento ===
                                        metodo;
                                      return (
                                        <button
                                          key={metodo}
                                          type="button"
                                          onClick={() =>
                                            void handleMetodoPagamento(metodo)
                                          }
                                          disabled={
                                            planoAction !== null || isCurrent
                                          }
                                          className={`rounded-lg border px-3 py-2 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                                            isCurrent
                                              ? 'border-[var(--green)] bg-[var(--green-soft)] text-[var(--green-text)]'
                                              : 'border-[var(--line)] bg-[var(--panel)] text-[var(--ink-soft)]'
                                          }`}
                                        >
                                          {FORMA_PAGAMENTO_LABELS[metodo]}
                                          {isCurrent &&
                                            ' · para a próxima cobrança'}
                                        </button>
                                      );
                                    },
                                  )}
                                </div>
                                {!assinatura.proximaFormaPagamento && (
                                  <p className="mt-2 text-[11px] text-[var(--muted)]">
                                    Nenhuma forma de pagamento definida para a
                                    próxima cobrança.
                                  </p>
                                )}
                              </div>
                            )}
                          {assinatura.cancelamentoAgendado &&
                            (assinatura.status === 'ativa' ||
                              assinatura.status === 'inadimplente' ||
                              assinatura.status === 'cancelada') && (
                              <div className="py-5">
                                <div
                                  className="flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--amber-soft)] p-4"
                                  role="status"
                                >
                                  <Info
                                    size={15}
                                    className="mt-0.5 shrink-0 text-[var(--amber-text)]"
                                  />
                                  <div>
                                    <div className="text-[12px] font-semibold text-[var(--ink)]">
                                      {assinatura.renovacaoEm &&
                                      diasAte(assinatura.renovacaoEm) >= 0
                                        ? 'Renovação cancelada'
                                        : 'Assinatura encerrada'}
                                    </div>
                                    <p className="mt-1 text-[11px] leading-5 text-[var(--ink-soft)]">
                                      {assinatura.renovacaoEm &&
                                      diasAte(assinatura.renovacaoEm) >= 0
                                        ? `Nenhuma cobrança nova será feita. Você continua usando tudo normalmente até ${formatarData(assinatura.renovacaoEm)}, sem reembolso do período já pago. Depois dessa data a conta fica somente para conferência, com seus dados preservados. Para voltar, assine novamente nesta aba depois dessa data.`
                                        : `O período já pago terminou${assinatura.renovacaoEm ? ` em ${formatarData(assinatura.renovacaoEm)}` : ''} e nenhuma cobrança nova será feita. A conta está somente para conferência, com seus dados preservados. Para voltar a usar tudo no sistema, assine novamente nesta aba.`}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            )}
                          {(assinatura.status === 'ativa' ||
                            assinatura.status === 'inadimplente') &&
                            !assinatura.cancelamentoAgendado &&
                            !persona && (
                              <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                  <div className="text-[12px] font-semibold text-[var(--ink)]">
                                    Cancelar assinatura
                                  </div>
                                  <div className="mt-1 text-[11px] text-[var(--muted)]">
                                    Cancela a renovação: nenhuma cobrança
                                    nova é feita e você continua usando até
                                    o fim do período já pago.
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="shrink-0 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] font-semibold text-[var(--red-text)] disabled:cursor-not-allowed disabled:opacity-50"
                                  onClick={() =>
                                    setConfirmarCancelamento(true)
                                  }
                                  disabled={planoAction !== null}
                                >
                                  Cancelar assinatura
                                </button>
                              </div>
                            )}
                          {assinatura.status !== 'sem_plano' && (
                            <div className="py-5">
                              <div className="text-[12px] font-semibold text-[var(--ink)]">
                                Histórico de cobranças
                              </div>
                              {assinatura.cobrancas.length === 0 ? (
                                <p className="mt-1 text-[11px] text-[var(--muted)]">
                                  Nenhuma cobrança registrada ainda.
                                </p>
                              ) : (
                                <ul className="mt-3 divide-y divide-[var(--line)]">
                                  {assinatura.cobrancas.map((cobranca) => (
                                    <li
                                      key={cobranca.id}
                                      className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
                                    >
                                      <span className="font-semibold text-[var(--ink)]">
                                        {formatarData(cobranca.vencimento)}
                                      </span>
                                      <span className="text-[var(--muted)]">
                                        {cobranca.formaPagamento
                                          ? FORMA_PAGAMENTO_LABELS[
                                              cobranca.formaPagamento
                                            ]
                                          : '—'}
                                      </span>
                                      {cobranca.pagoEm && (
                                        <span className="text-[var(--muted)]">
                                          Pago em{' '}
                                          {formatarData(cobranca.pagoEm)}
                                        </span>
                                      )}
                                      <span className="ml-auto flex items-center gap-2">
                                        <span className="text-[12px] font-semibold text-[var(--ink)]">
                                          {formatarReais(cobranca.valor)}
                                        </span>
                                        <span
                                          className={`pill ${STATUS_COBRANCA_LABELS[cobranca.status].className}`}
                                        >
                                          {
                                            STATUS_COBRANCA_LABELS[
                                              cobranca.status
                                            ].label
                                          }
                                        </span>
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                          {!persona &&
                            cadastroCarregado &&
                            !somenteDigitosCadastro(savedCadastro.cpf) &&
                            assinatura.tipoPlano !== 'vip' &&
                            assinatura.status !== 'ativa' &&
                            assinatura.status !== 'inadimplente' && (
                              <div className="py-5">
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--amber-soft)] p-4">
                                  <div className="flex items-start gap-2">
                                    <CircleAlert
                                      size={15}
                                      className="mt-0.5 shrink-0 text-[var(--amber-text)]"
                                    />
                                    <div>
                                      <div className="text-[12px] font-semibold text-[var(--ink)]">
                                        Falta cadastrar seu CPF para assinar
                                      </div>
                                      <p className="mt-1 text-[11px] leading-5 text-[var(--ink-soft)]">
                                        A cobrança exige o CPF. Cadastre em
                                        Configurações &gt; Conta, no bloco
                                        Dados de cadastro, e volte aqui para
                                        assinar.
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    className="btn-primary shrink-0"
                                    onClick={() => setActiveTab('Conta')}
                                  >
                                    Cadastrar CPF
                                  </button>
                                </div>
                              </div>
                            )}
                          {assinatura.tipoPlano === 'vip' ? (
                            <BannerPlanoAtual assinatura={assinatura} />
                          ) : assinatura.tipoPlano === 'teste' ? (
                            <>
                              <BannerPlanoAtual assinatura={assinatura} />
                              <CatalogoPlanos
                                planos={planosAssinatura}
                                assinatura={assinatura}
                                planoAction={planoAction}
                                emPersona={!!persona}
                                metodoAssinatura={metodoAssinatura}
                                onMetodoAssinaturaChange={setMetodoAssinatura}
                                onCheckout={(planoId) =>
                                  void handleCheckout(planoId)
                                }
                              />
                            </>
                          ) : (
                            <CatalogoPlanos
                              planos={planosAssinatura}
                              assinatura={assinatura}
                              planoAction={planoAction}
                              emPersona={!!persona}
                              metodoAssinatura={metodoAssinatura}
                              onMetodoAssinaturaChange={setMetodoAssinatura}
                              onCheckout={(planoId) =>
                                void handleCheckout(planoId)
                              }
                            />
                          )}
                        </>
                      )}
                    </div>
                  </>
                )}
                {activeTab === 'Lembretes' && (
                  <>
                    <div className="border-b border-[var(--line)] p-5">
                      <h2 className="section-title">Lembretes</h2>
                      <p className="section-subtitle">
                        Escolha quais avisos receber e com quanta antecedência.
                      </p>
                    </div>
                    <div className="divide-y divide-[var(--line)] px-5">
                      {LEMBRETE_TIPOS.map(({ key, title, desc, comAntecedencia }) => {
                        const lembrete = form.lembretes[key];
                        return (
                          <div key={key} className="py-5">
                            <div className="flex items-center justify-between gap-4">
                              <div>
                                <div className="text-[12px] font-semibold text-[var(--ink)]">
                                  {title}
                                </div>
                                <div className="mt-1 text-[11px] text-[var(--muted)]">
                                  {desc}
                                </div>
                              </div>
                              <Toggle
                                value={lembrete.ativo}
                                onChange={(value) =>
                                  set('lembretes', {
                                    ...form.lembretes,
                                    [key]: { ...lembrete, ativo: value },
                                  })
                                }
                                label={title}
                              />
                            </div>
                            {lembrete.ativo && (
                              <div className="mt-4 flex flex-wrap items-end gap-3">
                                <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                                  Canal
                                  <select
                                    value={lembrete.canal}
                                    onChange={(e) =>
                                      set('lembretes', {
                                        ...form.lembretes,
                                        [key]: {
                                          ...lembrete,
                                          canal: e.target
                                            .value as LembreteCanal,
                                        },
                                      })
                                    }
                                    className="mt-1.5 block rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] font-normal text-[var(--ink-soft)]"
                                  >
                                    {Object.entries(LEMBRETE_CANAL_LABELS).map(
                                      ([value, label]) => (
                                        <option key={value} value={value}>
                                          {label}
                                        </option>
                                      ),
                                    )}
                                  </select>
                                </label>
                                {comAntecedencia &&
                                  'antecedenciaHoras' in lembrete && (
                                  <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                                    Antecedência
                                    <span className="mt-1.5 flex items-center gap-2 font-normal">
                                      <input
                                        type="number"
                                        min={1}
                                        max={720}
                                        value={
                                          lembrete.antecedenciaHoras ?? 24
                                        }
                                        onChange={(e) =>
                                          set('lembretes', {
                                            ...form.lembretes,
                                            [key]: {
                                              ...lembrete,
                                              antecedenciaHoras: Number(
                                                e.target.value,
                                              ),
                                            },
                                          })
                                        }
                                        className="w-[90px] rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                                      />
                                      horas antes
                                    </span>
                                  </label>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            Intervalo padrão de retorno
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--muted)]">
                            Dias sugeridos entre uma consulta e o retorno.
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)] sm:w-[220px]">
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={form.intervaloRetornoPadraoDias}
                            onChange={(e) =>
                              set(
                                'intervaloRetornoPadraoDias',
                                Number(e.target.value),
                              )
                            }
                            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[11px] text-[var(--ink-soft)]"
                          />
                          dias
                        </label>
                      </div>
                    </div>
                    <div className="flex justify-end border-t border-[var(--line)] bg-[var(--panel-soft)] px-5 py-4">
                      <button
                        className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={saveSettings}
                        disabled={saving}
                      >
                        <Save size={14} />
                        {saving ? 'Salvando...' : 'Salvar preferências'}
                      </button>
                    </div>
                  </>
                )}
                {activeTab === 'Termos e direitos' && <TermosDireitos />}
                {activeTab === 'Importação de dados' && (
                  <>
                    {!isAdmin ? (
                      <div className="flex flex-col items-center px-6 py-14 text-center">
                        <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--red-soft)] text-[var(--red-text)]">
                          <ShieldAlert size={20} />
                        </div>
                        <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                          Acesso restrito
                        </h3>
                        <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                          Esta área é exclusiva para administradores do
                          sistema. Se você deveria ter acesso, peça a um
                          administrador para verificar o seu perfil.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="border-b border-[var(--line)] p-5">
                          <div className="flex items-center gap-3">
                            <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                              <Database size={19} />
                            </div>
                            <div>
                              <h2 className="section-title">
                                Importar alimentos por CSV
                              </h2>
                              <p className="section-subtitle">
                                Adicione vários alimentos de uma vez à sua
                                biblioteca.
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="space-y-5 p-5">
                          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4">
                            <div className="flex items-start gap-3">
                              <Info
                                size={16}
                                className="mt-0.5 shrink-0 text-[var(--muted)]"
                              />
                              <div>
                                <div className="text-[11px] font-semibold text-[var(--ink-soft)]">
                                  Formato esperado do arquivo
                                </div>
                                <p className="mt-1 text-[10px] leading-5 text-[var(--muted)]">
                                  O CSV deve conter cabeçalhos para nome, kcal,
                                  proteína, carboidrato e gordura. Categoria,
                                  porção e fibra são opcionais. São aceitos
                                  separadores vírgula, ponto e vírgula ou
                                  tabulação.
                                </p>
                                <button
                                  onClick={() => {
                                    const csv =
                                      'nome,categoria,porcao,kcal,proteina,carboidrato,gordura,fibra\nBanana-prata,Frutas,100 g,98,1.3,26,0.1,2\nAveia em flocos,Cereais e derivados,100 g,394,13.9,66.6,8.5,9.1';
                                    const url = URL.createObjectURL(
                                      new Blob([csv], {
                                        type: 'text/csv;charset=utf-8',
                                      }),
                                    );
                                    const a = document.createElement('a');
                                    a.href = url;
                                    a.download = 'modelo-alimentos.csv';
                                    a.click();
                                    URL.revokeObjectURL(url);
                                  }}
                                  className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-semibold text-[var(--green-text)]"
                                >
                                  <Download size={12} />
                                  Baixar modelo CSV
                                </button>
                              </div>
                            </div>
                          </div>
                          <label className="flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed border-[var(--line)] bg-[var(--panel)] px-5 py-8 text-center transition hover:border-[var(--line-strong)] hover:bg-[var(--panel-soft)]">
                            <div className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                              <UploadCloud size={21} />
                            </div>
                            <span className="text-[13px] font-semibold text-[var(--ink)]">
                              Selecione seu arquivo CSV
                            </span>
                            <span className="mt-1 text-[11px] text-[var(--muted)]">
                              ou arraste e solte aqui · máximo recomendado: 10 MB
                            </span>
                            <span className="mt-3 rounded-lg border border-[var(--line)] px-3 py-2 text-[11px] font-semibold text-[var(--ink-soft)]">
                              Escolher arquivo
                            </span>
                            <input
                              type="file"
                              accept=".csv,text/csv"
                              className="sr-only"
                              onChange={(e) =>
                                void handleFile(e.target.files?.[0])
                              }
                            />
                          </label>
                          {fileName && (
                            <div className="flex items-center gap-3 rounded-xl border border-[var(--line)] p-3">
                              <div className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--blue-soft)] text-[var(--blue-text)]">
                                <FileSpreadsheet size={17} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[11px] font-semibold text-[var(--ink)]">
                                  {fileName}
                                </div>
                                <div className="mt-1 text-[10px] text-[var(--muted)]">
                                  {csvRows.length} linhas identificadas ·{' '}
                                  {validRows.length} válidas · {invalidRows.length}{' '}
                                  com problema
                                </div>
                              </div>
                              <button
                                onClick={() => {
                                  setFileName('');
                                  setFile(null);
                                  setCsvRows([]);
                                  setImportMessage('');
                                  setImportResult(null);
                                }}
                                className="p-2 text-[var(--muted)]"
                                aria-label="Remover arquivo"
                              >
                                <X size={15} />
                              </button>
                            </div>
                          )}
                          {importMessage && (
                            <div
                              role="status"
                              className="flex items-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[11px] text-[var(--ink-soft)]"
                            >
                              <CircleAlert
                                size={15}
                                className="mt-0.5 shrink-0 text-[var(--muted)]"
                              />
                              <span>{importMessage}</span>
                            </div>
                          )}
                          {importResult && importResult.erros.length > 0 && (
                            <div className="rounded-xl border border-[var(--line)] bg-[var(--red-soft)] p-3">
                              <div className="text-[11px] font-semibold text-[var(--red-text)]">
                                Linhas ignoradas
                              </div>
                              <ul className="mt-2 space-y-1 text-[10px] leading-4 text-[var(--red-text)]">
                                {importResult.erros.slice(0, 10).map((erro) => (
                                  <li key={`${erro.linha}-${erro.nome}`}>
                                    Linha {erro.linha} ({erro.nome}): {erro.motivo}
                                  </li>
                                ))}
                                {importResult.erros.length > 10 && (
                                  <li>
                                    E mais {importResult.erros.length - 10}{' '}
                                    linhas ignoradas.
                                  </li>
                                )}
                              </ul>
                            </div>
                          )}
                          {csvRows.length > 0 && (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h3 className="text-[12px] font-bold text-[var(--ink)]">
                                    Prévia dos dados
                                  </h3>
                                  <p className="mt-1 text-[10px] text-[var(--muted)]">
                                    Confira os valores antes de confirmar a
                                    importação.
                                  </p>
                                </div>
                                <label className="flex items-center gap-2 text-[10px] text-[var(--ink-soft)]">
                                  <input
                                    type="checkbox"
                                    checked={overwrite}
                                    onChange={(e) =>
                                      setOverwrite(e.target.checked)
                                    }
                                    className="accent-[var(--green)]"
                                  />
                                  Atualizar alimentos com mesmo nome
                                </label>
                              </div>
                              <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
                                <table className="w-full min-w-[650px] text-left">
                                  <thead className="bg-[var(--panel-soft)] text-[9px] uppercase tracking-wide text-[var(--muted)]">
                                    <tr>
                                      <th className="px-3 py-2.5">Nome</th>
                                      <th className="px-3 py-2.5">Categoria</th>
                                      <th className="px-3 py-2.5">Kcal</th>
                                      <th className="px-3 py-2.5">Proteína</th>
                                      <th className="px-3 py-2.5">Carboidrato</th>
                                      <th className="px-3 py-2.5">Validação</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[var(--line)]">
                                    {csvRows.slice(0, 8).map((row, i) => (
                                      <tr key={i}>
                                        <td className="px-3 py-2.5 text-[11px] text-[var(--ink)]">
                                          {row.name || '—'}
                                        </td>
                                        <td className="px-3 py-2.5 text-[10px] text-[var(--muted)]">
                                          {row.category}
                                        </td>
                                        <td className="px-3 py-2.5 text-[11px]">
                                          {row.kcal}
                                        </td>
                                        <td className="px-3 py-2.5 text-[11px]">
                                          {row.protein} g
                                        </td>
                                        <td className="px-3 py-2.5 text-[11px]">
                                          {row.carbs} g
                                        </td>
                                        <td className="px-3 py-2.5">
                                          {row.valid ? (
                                            <span className="pill bg-[var(--green-soft)] text-[var(--green-text)]">
                                              <Check size={10} />
                                              Válido
                                            </span>
                                          ) : (
                                            <span
                                              className="pill bg-[var(--red-soft)] text-[var(--red-text)]"
                                              title={row.error}
                                            >
                                              Inválido
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                                {csvRows.length > 8 && (
                                  <div className="border-t border-[var(--line)] px-3 py-2 text-[10px] text-[var(--muted)]">
                                    Mostrando 8 de {csvRows.length} linhas na prévia.
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="text-[10px] text-[var(--muted)]">
                                  {validRows.length} linhas prontas para importar;{' '}
                                  {invalidRows.length} serão ignoradas.
                                </p>
                                <button
                                  disabled={!validRows.length || importing}
                                  onClick={applyImport}
                                  className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <UploadCloud size={14} />
                                  {importing
                                    ? 'Importando...'
                                    : `Confirmar ${validRows.length} alimentos`}
                                </button>
                              </div>
                            </>
                          )}
                          <p className="text-[10px] leading-5 text-[var(--muted)]">
                            Os alimentos importados entram na biblioteca com
                            fonte manual e podem ser usados nos planos
                            alimentares. Linhas com o mesmo nome de um alimento
                            existente são ignoradas, a menos que a opção de
                            atualizar esteja marcada.
                          </p>
                        </div>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </section>
        </div>
      </div>
      {confirmarAssinaturaPlanoId !== null && assinatura && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Assinar durante o teste gratuito"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--blue-soft)] text-[var(--blue-text)]">
                <Clock size={18} />
              </span>
              <div>
                <h2 className="text-[13px] font-semibold text-[var(--ink)]">
                  Iniciar a assinatura agora?
                </h2>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                  {assinatura.trialFimEm &&
                  diasAte(assinatura.trialFimEm) > 0
                    ? `Você ainda tem ${diasAte(assinatura.trialFimEm)} dia${diasAte(assinatura.trialFimEm) === 1 ? '' : 's'} de teste gratuito, válido até ${formatarData(assinatura.trialFimEm)} sem cobrança. `
                    : assinatura.trialFimEm &&
                        diasAte(assinatura.trialFimEm) === 0
                      ? `Seu teste gratuito termina hoje (${formatarData(assinatura.trialFimEm)}). `
                      : 'Você ainda está no período de teste gratuito. '}
                  Se assinar agora, a assinatura paga começa já e
                  substitui o teste: os dias restantes de teste não
                  são somados ao período pago. Se preferir, continue
                  usando o teste e assine quando ele terminar.
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="btn-secondary justify-center text-[11px]"
                onClick={() => setConfirmarAssinaturaPlanoId(null)}
                disabled={planoAction !== null}
              >
                Continuar no teste
              </button>
              <button
                type="button"
                className="btn-primary justify-center text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() =>
                  void handleCheckout(confirmarAssinaturaPlanoId, true)
                }
                disabled={planoAction !== null}
              >
                {planoAction !== null ? 'Abrindo...' : 'Assinar agora'}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmarCancelamento && assinatura && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Cancelar a renovação da assinatura"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--amber-soft)] text-[var(--amber-text)]">
                <CircleAlert size={18} />
              </span>
              <div>
                <h2 className="text-[13px] font-semibold text-[var(--ink)]">
                  Cancelar a renovação da assinatura?
                </h2>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                  {assinatura.status === 'inadimplente'
                    ? 'A cobrança em atraso é encerrada junto com a assinatura e nenhuma cobrança nova será feita. '
                    : 'Nenhuma cobrança nova será feita. '}
                  {assinatura.renovacaoEm &&
                  diasAte(assinatura.renovacaoEm) >= 0
                    ? `Você continua usando tudo normalmente até ${formatarData(assinatura.renovacaoEm)}, o fim do período já pago, sem reembolso. Depois dessa data a conta fica somente para conferência — seus dados ficam preservados e você pode assinar de novo quando quiser.`
                    : 'O período já pago terminou, então a conta fica somente para conferência — seus dados ficam preservados e você pode assinar de novo quando quiser, sem reembolso do que já foi pago.'}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="btn-secondary justify-center text-[11px]"
                onClick={() => setConfirmarCancelamento(false)}
                disabled={planoAction !== null}
              >
                Manter assinatura
              </button>
              <button
                type="button"
                className="justify-center rounded-lg bg-[var(--red)] px-3 py-2 text-[11px] font-semibold text-[var(--on-red)] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => void handleCancelarAssinatura()}
                disabled={planoAction !== null}
              >
                {planoAction === 'cancelar'
                  ? 'Cancelando...'
                  : 'Cancelar renovação'}
              </button>
            </div>
          </div>
        </div>
      )}
      {deletarAberto && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Deletar conta"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--red-soft)] text-[var(--red-text)]">
                <ShieldAlert size={18} />
              </span>
              <div>
                <h2 className="text-[13px] font-semibold text-[var(--ink)]">
                  Deletar sua conta?
                </h2>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                  Todas as sessões serão desconectadas e o login ficará
                  bloqueado. Seus dados não são apagados agora: você
                  tem 1 ano para voltar, cadastrando-se de novo com o
                  mesmo e-mail e escolhendo restaurar como estava ou
                  começar do zero. Passado esse prazo, os dados são
                  apagados de verdade.
                  {assinatura &&
                  (assinatura.status === 'ativa' ||
                    assinatura.status === 'inadimplente') &&
                  assinatura.cancelamentoAgendado
                    ? ` A renovação da assinatura já está cancelada, sem reembolso${
                        assinatura.renovacaoEm
                          ? `; o período já pago vale até ${formatarData(assinatura.renovacaoEm)}`
                          : ''
                      }.`
                    : assinatura &&
                        (assinatura.status === 'ativa' ||
                          assinatura.status === 'inadimplente')
                      ? ` A renovação da assinatura será cancelada, sem reembolso${
                        assinatura.renovacaoEm
                          ? `; o período já pago vale até ${formatarData(assinatura.renovacaoEm)}`
                          : ''
                      }.`
                    : assinatura?.status === 'vip'
                      ? ' Seu acesso VIP será encerrado.'
                      : assinatura?.status === 'teste'
                        ? ' O período de teste não é prorrogado.'
                        : ''}
                </p>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="text-[11px] font-semibold text-[var(--ink)]">
                  Senha atual
                </span>
                <input
                  type="password"
                  className="input mt-1"
                  value={senhaDeletar}
                  onChange={(event) => setSenhaDeletar(event.target.value)}
                  autoComplete="current-password"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-[var(--ink)]">
                  Digite EXCLUIR para confirmar
                </span>
                <input
                  type="text"
                  className="input mt-1"
                  value={confirmacaoDeletar}
                  onChange={(event) =>
                    setConfirmacaoDeletar(event.target.value)
                  }
                  autoComplete="off"
                />
              </label>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="btn-secondary justify-center text-[11px]"
                onClick={() => setDeletarAberto(false)}
                disabled={deletandoConta}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary justify-center text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={deletarConta}
                disabled={
                  deletandoConta ||
                  !senhaDeletar ||
                  confirmacaoDeletar !== 'EXCLUIR'
                }
              >
                {deletandoConta ? 'Excluindo...' : 'Deletar minha conta'}
              </button>
            </div>
          </div>
        </div>
      )}
      {tourAberto && (
        <TourOnboarding onFechar={() => setTourAberto(false)} />
      )}
      {pendingTab !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Alterações não salvas"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[var(--panel)] p-5 shadow-lg">
            <h2 className="text-[14px] font-semibold text-[var(--ink)]">
              Alterações não salvas
            </h2>
            <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
              Você alterou as configurações e ainda não salvou. Se trocar de
              aba agora, as alterações serão descartadas.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingTab(null)}
                className="rounded-lg border border-[var(--line)] px-4 py-2 text-[11px] font-semibold text-[var(--ink-soft)]"
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={() => {
                  discardChanges();
                  setActiveTab(pendingTab);
                  setPendingTab(null);
                }}
                className="rounded-lg bg-[var(--red)] px-4 py-2 text-[11px] font-semibold text-[var(--on-red)]"
              >
                Descartar alterações
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// O `useSearchParams()` da página exige um Suspense boundary para o
// `next build` com `output: 'export'` conseguir pré-renderizar a página
// estática (a aba vem por query string, sem valor em build) — mesmo
// padrão da ficha do paciente.
export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsPageContent />
    </Suspense>
  );
}
