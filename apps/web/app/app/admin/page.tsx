'use client';

import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Mail,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useHeaderStore } from '../../../stores/header-store';
import { useAuthStore } from '../../../stores/auth-store';
import { usePersonaStore } from '../../../stores/persona-store';
import { ApiError, apiRequest } from '../../../lib/api';
import { iniciarPersona, encerrarPersona } from '../../../lib/persona';
import { toast } from 'sonner';
import {
  adminBroadcastCreateResponseSchema,
  adminContasApagadasResponseSchema,
  adminContasInativasResponseSchema,
  avaliarSenhaNova,
  mensagemSenhaFraca,
  SENHA_REGRA_TEXTO,
  adminBroadcastDeleteResponseSchema,
  adminBroadcastListResponseSchema,
  adminEmailStatusResponseSchema,
  adminMetricasResponseSchema,
  adminUsuariosResponseSchema,
  atualizarPapelResponseSchema,
  bloquearUsuarioResponseSchema,
  cancelarAssinaturaResponseSchema,
  concederVipResponseSchema,
  desbloquearUsuarioResponseSchema,
  emailBroadcastCreateResponseSchema,
  emailBroadcastListResponseSchema,
  resetarSenhaResponseSchema,
  revogarVipResponseSchema,
  senhaPadraoResponseSchema,
  type AdminAviso,
  type AdminContaApagada,
  type AdminContaInativa,
  type AdminMetricasResponse,
  type AdminUsuario,
  type EmailBroadcast,
  type User,
} from '@salgaapp/shared';
import { TablePagination } from '../../../components/ui/table/table-pagination';
import { Autocomplete } from '../../../components/ui/autocomplete';
import { UserDetailModal } from '../../../components/admin/user-detail-modal';
import { CuradoriaMedidasAdmin } from '../../../components/medidas/medidas-caseiras';
import { PedidosLgpdAdmin } from '../../../components/admin/pedidos-lgpd';

type Filters = {
  busca: string;
  statusPagamento: string;
  papel: string;
};

const EMPTY_FILTERS: Filters = {
  busca: '',
  statusPagamento: '',
  papel: '',
};

type AdminTab =
  | 'Usuários'
  | 'Contas'
  | 'Medidas caseiras'
  | 'Notificações'
  | 'E-mail'
  | 'Pedidos LGPD';

/** Abas da tela: cada seção nova do admin é uma aba nova (ver docs/decisoes.md). */
const adminTabs: AdminTab[] = [
  'Usuários',
  'Contas',
  'Medidas caseiras',
  'Notificações',
  'E-mail',
  'Pedidos LGPD',
];

/** Rótulo e cor do status de pagamento (mesmo mapa da aba Plano). */
const STATUS_PAGAMENTO_LABELS: Record<
  AdminUsuario['statusPagamento'],
  { label: string; className: string }
> = {
  sem_plano: { label: 'Sem plano ativo', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  ativa: { label: 'Ativa', className: 'bg-[var(--green-soft)] text-[var(--green-text)]' },
  inadimplente: { label: 'Inadimplente', className: 'bg-[var(--red-soft)] text-[var(--red-text)]' },
  cancelada: { label: 'Cancelada', className: 'bg-[var(--panel-soft)] text-[var(--muted)]' },
  teste: { label: 'Em teste', className: 'bg-[var(--blue-soft)] text-[var(--blue-text)]' },
  vip: { label: 'VIP', className: 'bg-[var(--purple-soft)] text-[var(--purple-text)]' },
};

const PAPEL_LABELS: Record<AdminUsuario['papel'], string> = {
  ADMINISTRADOR: 'Administrador',
  NUTRICIONISTA: 'Nutricionista',
};

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export default function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [metricas, setMetricas] = useState<AdminMetricasResponse['metricas'] | null>(null);
  const [items, setItems] = useState<AdminUsuario[]>([]);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [totalItems, setTotalItems] = useState(0);
  const [loading, setLoading] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  // Modal de usuário: a listagem fica só com a identificação (nome,
  // e-mail, status) e o clique na linha abre o modal com as informações
  // e as ações. Guarda só o id — o usuário é derivado de `items`, então
  // o modal reflete cada ação aplicada (bloqueio, VIP, papel, reset).
  const [usuarioSelecionadoId, setUsuarioSelecionadoId] = useState<
    string | null
  >(null);
  const usuarioSelecionado =
    items.find((item) => item.id === usuarioSelecionadoId) ?? null;

  function fecharModalUsuario() {
    setUsuarioSelecionadoId(null);
    setConfirmingId(null);
  }

  // Cancelar assinatura / VIP / bloquear / desbloquear (ver
  // docs/decisoes.md): ações independentes, cada uma com o campo de
  // observações (motivo) obrigatório, confirmado num modal próprio.
  type AcaoUsuario =
    | 'cancelar'
    | 'concederVip'
    | 'revogarVip'
    | 'bloquear'
    | 'desbloquear';
  const [acaoAlvo, setAcaoAlvo] = useState<{
    usuario: AdminUsuario;
    tipo: AcaoUsuario;
  } | null>(null);
  const [observacoes, setObservacoes] = useState('');
  const [enviandoAcao, setEnviandoAcao] = useState(false);

  // Central de notificações (admin): aviso rápido + enviados + e-mail.
  const [avisos, setAvisos] = useState<AdminAviso[]>([]);
  const [carregandoAvisos, setCarregandoAvisos] = useState(false);
  const [tituloAviso, setTituloAviso] = useState('');
  const [mensagemAviso, setMensagemAviso] = useState('');
  const [destinoAviso, setDestinoAviso] = useState('');
  const [enviandoAviso, setEnviandoAviso] = useState(false);
  const [emailConfigurado, setEmailConfigurado] = useState<boolean | null>(null);
  const [assuntoEmail, setAssuntoEmail] = useState('');
  const [textoEmail, setTextoEmail] = useState('');
  // Destino do e-mail, igual ao aviso: '' = todos os nutricionistas
  // ativos; um id = e-mail individual para aquele nutricionista.
  const [destinoEmail, setDestinoEmail] = useState('');
  // Confirmação antes de enviar (o e-mail não pode ser desfeito).
  const [confirmandoEmail, setConfirmandoEmail] = useState(false);
  const [broadcastsEmail, setBroadcastsEmail] = useState<EmailBroadcast[]>([]);
  const [carregandoBroadcastsEmail, setCarregandoBroadcastsEmail] =
    useState(false);
  const [enviandoEmail, setEnviandoEmail] = useState(false);
  const [tab, setTab] = useState<AdminTab>('Usuários');

  // Aba Contas (2026-12-15): apagadas (soft-delete, sem exclusão
  // permanente) e inativas há 10 dias ou mais. Carrega ao abrir a aba.
  const [contasApagadas, setContasApagadas] = useState<AdminContaApagada[]>([]);
  const [contasInativas, setContasInativas] = useState<AdminContaInativa[]>([]);
  const [carregandoContas, setCarregandoContas] = useState(false);
  const [erroContas, setErroContas] = useState('');

  useEffect(() => {
    if (tab !== 'Contas') return;
    let ativo = true;
    setCarregandoContas(true);
    setErroContas('');
    Promise.all([
      apiRequest('/admin/contas/apagadas', {
        schema: adminContasApagadasResponseSchema,
      }),
      apiRequest('/admin/contas/inativas', {
        schema: adminContasInativasResponseSchema,
      }),
    ])
      .then(([apagadas, inativas]) => {
        if (!ativo) return;
        setContasApagadas(apagadas.contas);
        setContasInativas(inativas.contas);
      })
      .catch((reason) => {
        if (!ativo) return;
        setErroContas(
          reason instanceof Error
            ? reason.message
            : 'Não foi possível carregar as contas.',
        );
      })
      .finally(() => {
        if (ativo) setCarregandoContas(false);
      });
    return () => {
      ativo = false;
    };
  }, [tab]);

  // Todo modal fecha com ESC (regra do usuário): o de confirmação do
  // e-mail fecha sem enviar, exceto durante o envio.
  useEffect(() => {
    if (!confirmandoEmail) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !enviandoEmail) {
        setConfirmandoEmail(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmandoEmail, enviandoEmail]);

  // Excluir aviso: apaga o lote inteiro (todas as cópias nos sinos).
  // Só avisos produzidos pelo admin entram aqui — as notificações
  // automáticas do motor de eventos não aparecem nesta lista.
  const [avisoParaExcluir, setAvisoParaExcluir] = useState<AdminAviso | null>(null);
  const [excluindoAviso, setExcluindoAviso] = useState(false);

  // Senha padrão do reset (ver docs/decisoes.md): configuração do
  // sistema, persistida no banco. O reset de um usuário volta a senha
  // dele para esta senha e exige a troca no próximo login. `null` =
  // nenhuma definida (o reset fica bloqueado até definir uma).
  const [senhaPadrao, setSenhaPadrao] = useState<string | null>(null);
  const [senhaPadraoCarregada, setSenhaPadraoCarregada] = useState(false);
  const [senhaPadraoEditada, setSenhaPadraoEditada] = useState('');
  const [mostrarSenhaPadrao, setMostrarSenhaPadrao] = useState(false);
  const [salvandoSenhaPadrao, setSalvandoSenhaPadrao] = useState(false);

  // Reset de senha de um usuário: confirmação no modal próprio (sem
  // campo de motivo — o reset não é uma punição; a auditoria registra
  // quem resetou e de quem era a conta).
  const [resetAlvo, setResetAlvo] = useState<AdminUsuario | null>(null);
  const [resetandoSenha, setResetandoSenha] = useState(false);

  // Modo persona: o admin escolhe um nutricionista e passa a agir em
  // nome dele (ver docs/decisoes.md). A seleção fica no topo da tela,
  // acima das abas, porque a persona é um modo que afeta outras telas
  // (a agenda), não uma seção do admin.
  //
  // A escolha é um Autocomplete (o mesmo componente da busca de
  // pacientes na agenda e de alimentos nas refeições): o texto digitado
  // busca no backend por nome ou e-mail e o alvo só é fixado quando o
  // admin clica numa sugestão — digitar sem selecionar, ou editar o
  // texto depois de selecionar, limpa o alvo e desabilita o botão.
  const [personaBusca, setPersonaBusca] = useState('');
  const [personaAlvo, setPersonaAlvo] = useState<AdminUsuario | null>(null);
  const persona = usePersonaStore((state) => state.persona);
  const router = useRouter();

  /** Rótulo da sugestão: o mesmo texto que o select antigo mostrava. */
  function rotuloPersona(usuario: AdminUsuario): string {
    return `${usuario.nome} (${usuario.email})`;
  }

  // Busca no backend (GET /admin/usuarios?busca=&papel=): a lista da
  // aba Usuários é paginada, então filtrar só a página carregada no
  // frontend deixaria de fora nutricionistas de outras páginas. O
  // `busca` da API já casa nome ou e-mail, sem diferenciar maiúsculas
  // de minúsculas (ver docs/decisoes.md).
  const buscarNutricionistas = useCallback(
    async (termo: string, signal: AbortSignal) => {
      const response = await apiRequest('/admin/usuarios', {
        schema: adminUsuariosResponseSchema,
        params: {
          page: 1,
          pageSize: 10,
          busca: termo,
          papel: 'NUTRICIONISTA',
        },
        signal,
      });
      // O próprio admin nunca é alvo de persona (mesma regra do select
      // antigo, que excluía o usuário logado da lista).
      return response.usuarios.items.filter((item) => item.id !== user?.id);
    },
    [user?.id]
  );

  async function entrarEmPersona() {
    const alvo = personaAlvo;
    if (!alvo) return;
    try {
      await iniciarPersona({
        nutricionistaId: alvo.id,
        nome: alvo.nome,
        email: alvo.email,
      });
      toast.success(`Modo persona ativado: você está agindo como ${alvo.nome}.`);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível entrar no modo persona.'
      );
    }
  }

  // Entrar em persona a partir do modal do usuário: mesmo fluxo da
  // seleção no topo da tela; fecha o modal quando a persona ativa.
  async function entrarEmPersonaCom(alvo: AdminUsuario) {
    try {
      await iniciarPersona({
        nutricionistaId: alvo.id,
        nome: alvo.nome,
        email: alvo.email,
      });
      toast.success(`Modo persona ativado: você está agindo como ${alvo.nome}.`);
      fecharModalUsuario();
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível entrar no modo persona.'
      );
    }
  }

  async function sairDaPersona() {
    await encerrarPersona();
    toast.info('Modo persona encerrado.');
  }

  const setConfig = useHeaderStore((state) => state.setConfig);
  const reset = useHeaderStore((state) => state.reset);
  const storeUser = useAuthStore((state) => state.user);
  const setStoreUser = useAuthStore((state) => state.setUser);

  // Quem pode receber o e-mail individual: nutricionista não
  // bloqueado, diferente do próprio admin (mesmas regras da API). A
  // lista vem da página de usuários carregada, igual ao select do aviso.
  const destinatariosEmail = items.filter(
    (item) =>
      item.papel === 'NUTRICIONISTA' && !item.bloqueado && item.id !== user?.id,
  );
  const destinatarioEmailSelecionado =
    destinatariosEmail.find((item) => item.id === destinoEmail) ?? null;

  const isAdmin = user?.role === 'ADMINISTRADOR';
  const accessDenied = !loadingUser && (!user || !isAdmin || forbidden);

  useEffect(() => {
    setConfig({ title: 'Administração' });
    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setConfig, reset]);

  // A store é alimentada pelo dashboard; quem entra direto aqui (refresh)
  // precisa do /me antes de decidir se pode ver a tela.
  useEffect(() => {
    if (storeUser) {
      setUser(storeUser);
      setLoadingUser(false);
      return;
    }
    let ignore = false;
    setLoadingUser(true);
    // Identidade de quem está logado (não do alvo em persona): a tela
    // só abre para administradores (ver lib/api.ts).
    apiRequest<{ nutricionista: User }>('/me', { skipPersona: true })
      .then(({ nutricionista }) => {
        if (ignore) return;
        setStoreUser(nutricionista);
        setUser(nutricionista);
      })
      .catch((reason) => {
        if (ignore) return;
        setForbidden(true);
        toast.error(
          reason instanceof Error
            ? reason.message
            : 'Faça login para acessar a administração.'
        );
      })
      .finally(() => {
        if (!ignore) setLoadingUser(false);
      });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isAdmin || loadingUser) return;
    void loadMetricas();
    void loadAvisos();
    void loadEmailStatus();
    void loadBroadcastsEmail();
    void loadSenhaPadrao();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, loadingUser]);

  async function loadAvisos() {
    setCarregandoAvisos(true);
    try {
      const response = await apiRequest('/admin/notificacoes', {
        schema: adminBroadcastListResponseSchema,
      });
      setAvisos(response.avisos.items);
    } catch {
      // A lista de avisos é secundária: falha silenciosa, sem bloquear a tela.
    } finally {
      setCarregandoAvisos(false);
    }
  }

  async function loadEmailStatus() {
    try {
      const response = await apiRequest('/admin/email/status', {
        schema: adminEmailStatusResponseSchema,
      });
      setEmailConfigurado(response.configurado);
    } catch {
      setEmailConfigurado(null);
    }
  }

  async function loadBroadcastsEmail() {
    setCarregandoBroadcastsEmail(true);
    try {
      const response = await apiRequest('/admin/email/broadcasts', {
        schema: emailBroadcastListResponseSchema,
      });
      setBroadcastsEmail(response.broadcasts.items);
    } catch {
      // A lista de broadcasts é secundária: falha silenciosa, sem bloquear a tela.
    } finally {
      setCarregandoBroadcastsEmail(false);
    }
  }

  // O formulário só abre a confirmação; quem envia é o botão do modal.
  function enviarBroadcastEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviandoEmail) return;
    setConfirmandoEmail(true);
  }

  async function confirmarEnvioEmail() {
    if (enviandoEmail) return;
    setEnviandoEmail(true);
    try {
      const response = await apiRequest('/admin/email/broadcasts', {
        method: 'POST',
        data: {
          assunto: assuntoEmail,
          texto: textoEmail,
          destino:
            destinoEmail === ''
              ? { tipo: 'todos' }
              : { tipo: 'nutricionista', nutricionistaId: destinoEmail },
        },
        schema: emailBroadcastCreateResponseSchema,
      });
      const broadcast = response.broadcast;
      const unico = broadcast.destinatarios[0];
      if (broadcast.totalDestinatarios === 1 && unico) {
        toast.success(
          broadcast.falhas === 0
            ? `E-mail enviado para ${unico.nome}.`
            : `Não foi possível enviar o e-mail para ${unico.nome}.`,
        );
      } else {
        toast.success(
          broadcast.falhas === 0
            ? `E-mail enviado para ${broadcast.totalDestinatarios} nutricionistas.`
            : `E-mail enviado para ${broadcast.enviados} de ${broadcast.totalDestinatarios} nutricionistas (${broadcast.falhas} ${
                broadcast.falhas === 1 ? 'falha' : 'falhas'
              }).`,
        );
      }
      setAssuntoEmail('');
      setTextoEmail('');
      setDestinoEmail('');
      setConfirmandoEmail(false);
      void loadBroadcastsEmail();
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível enviar o e-mail.',
      );
    } finally {
      setEnviandoEmail(false);
    }
  }

  async function loadSenhaPadrao() {
    try {
      const response = await apiRequest('/admin/configuracoes/senha-padrao', {
        schema: senhaPadraoResponseSchema,
      });
      setSenhaPadrao(response.senhaPadrao);
      setSenhaPadraoEditada(response.senhaPadrao ?? '');
    } catch {
      setSenhaPadrao(null);
    } finally {
      setSenhaPadraoCarregada(true);
    }
  }

  async function salvarSenhaPadrao() {
    const nova = senhaPadraoEditada.trim();
    const motivoSenha = avaliarSenhaNova(nova);
    if (motivoSenha) {
      toast.error(mensagemSenhaFraca(motivoSenha, 'A senha padrão'));
      return;
    }
    if (salvandoSenhaPadrao) return;
    setSalvandoSenhaPadrao(true);
    try {
      const response = await apiRequest('/admin/configuracoes/senha-padrao', {
        method: 'PATCH',
        data: { senhaPadrao: nova },
        schema: senhaPadraoResponseSchema,
      });
      setSenhaPadrao(response.senhaPadrao);
      setSenhaPadraoEditada(response.senhaPadrao ?? '');
      toast.success('Senha padrão atualizada.');
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível salvar a senha padrão.',
      );
    } finally {
      setSalvandoSenhaPadrao(false);
    }
  }

  async function confirmarResetSenha() {
    if (!resetAlvo || resetandoSenha) return;
    setResetandoSenha(true);
    try {
      const response = await apiRequest(
        `/admin/usuarios/${resetAlvo.id}/senha/reset`,
        {
          method: 'POST',
          schema: resetarSenhaResponseSchema,
        },
      );
      setItems((current) =>
        current.map((currentItem) =>
          currentItem.id === resetAlvo.id ? response.usuario : currentItem,
        ),
      );
      toast.success(
        `Senha de ${resetAlvo.nome} redefinida para a senha padrão. Ele precisará criar uma senha própria no próximo login.`,
      );
      setResetAlvo(null);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível resetar a senha.',
      );
    } finally {
      setResetandoSenha(false);
    }
  }

  async function criarAviso(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviandoAviso) return;
    setEnviandoAviso(true);
    try {
      const response = await apiRequest('/admin/notificacoes', {
        method: 'POST',
        data: {
          titulo: tituloAviso,
          mensagem: mensagemAviso,
          destino:
            destinoAviso === ''
              ? { tipo: 'todos' }
              : { tipo: 'nutricionista', nutricionistaId: destinoAviso },
        },
        schema: adminBroadcastCreateResponseSchema,
      });
      toast.success(
        `Aviso enviado para ${response.aviso.total} ${
          response.aviso.total === 1 ? 'nutricionista' : 'nutricionistas'
        }.`
      );
      setTituloAviso('');
      setMensagemAviso('');
      setDestinoAviso('');
      void loadAvisos();
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível enviar o aviso.'
      );
    } finally {
      setEnviandoAviso(false);
    }
  }

  async function excluirAviso(aviso: AdminAviso) {
    if (excluindoAviso) return;
    setExcluindoAviso(true);
    try {
      await apiRequest(`/admin/notificacoes/${aviso.loteId}`, {
        method: 'DELETE',
        schema: adminBroadcastDeleteResponseSchema,
      });
      setAvisos((current) =>
        current.filter((item) => item.loteId !== aviso.loteId)
      );
      toast.success('Aviso excluído.');
      setAvisoParaExcluir(null);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível excluir o aviso.'
      );
    } finally {
      setExcluindoAviso(false);
    }
  }

  useEffect(() => {
    if (!isAdmin || loadingUser) return;
    void loadUsuarios(page, filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, loadingUser, page, filters]);

  async function loadMetricas() {
    try {
      const response = await apiRequest<AdminMetricasResponse>(
        '/admin/metricas',
        { schema: adminMetricasResponseSchema }
      );
      setMetricas(response.metricas);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 403) {
        setForbidden(true);
        return;
      }
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao buscar métricas.'
      );
    }
  }

  async function loadUsuarios(currentPage: number, currentFilters: Filters) {
    setLoading(true);
    try {
      const response = await apiRequest(
        '/admin/usuarios',
        {
          schema: adminUsuariosResponseSchema,
          params: {
            page: currentPage,
            pageSize,
            ...(currentFilters.busca
              ? { busca: currentFilters.busca }
              : {}),
            ...(currentFilters.statusPagamento
              ? { statusPagamento: currentFilters.statusPagamento }
              : {}),
            ...(currentFilters.papel ? { papel: currentFilters.papel } : {}),
          },
        }
      );
      setItems(response.usuarios.items);
      setPage(response.usuarios.page);
      setTotalItems(response.usuarios.total);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 403) {
        setForbidden(true);
        return;
      }
      toast.error(
        reason instanceof Error ? reason.message : 'Erro ao buscar usuários.'
      );
    } finally {
      setLoading(false);
    }
  }

  function changeFilters(next: Filters) {
    setFilters(next);
    setPage(1);
  }

  function resetFilters() {
    changeFilters(EMPTY_FILTERS);
  }

  const hasFilters = Object.values(filters).some((value) => value !== '');

  async function changeRole(item: AdminUsuario) {
    if (confirmingId !== item.id) {
      setConfirmingId(item.id);
      return;
    }
    setConfirmingId(null);
    const novoPapel =
      item.papel === 'ADMINISTRADOR' ? 'NUTRICIONISTA' : 'ADMINISTRADOR';
    try {
      const response = await apiRequest(
        `/admin/usuarios/${item.id}/papel`,
        {
          method: 'PATCH',
          data: { papel: novoPapel },
          schema: atualizarPapelResponseSchema,
        }
      );
      setItems((current) =>
        current.map((currentItem) =>
          currentItem.id === item.id
            ? { ...currentItem, papel: response.usuario.papel }
            : currentItem
        )
      );
      toast.info(
        `${item.nome} agora é ${PAPEL_LABELS[novoPapel].toLowerCase()}.`
      );
      void loadMetricas();
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível alterar o papel.'
      );
    }
  }

  const ACAO_CONFIG: Record<
    AcaoUsuario,
    {
      titulo: string;
      descricao: string;
      confirmar: string;
      sucesso: string;
      erro: string;
    }
  > = {
    cancelar: {
      titulo: 'Cancelar assinatura',
      descricao:
        'A assinatura será cancelada no sistema e o usuário verá um aviso ao entrar, com um atalho para a tela de assinatura. A cobrança é demonstrativa — nada muda fora do sistema.',
      confirmar: 'Cancelar assinatura',
      sucesso: 'Assinatura cancelada.',
      erro: 'Não foi possível cancelar a assinatura.',
    },
    concederVip: {
      titulo: 'Conceder assinatura VIP',
      descricao:
        'O usuário passa a ter acesso a tudo no sistema sem cobrança. O VIP não gera cobrança e só pode ser revogado por um administrador, aqui mesmo.',
      confirmar: 'Conceder VIP',
      sucesso: 'Assinatura VIP concedida.',
      erro: 'Não foi possível conceder o VIP.',
    },
    revogarVip: {
      titulo: 'Revogar assinatura VIP',
      descricao:
        'O acesso VIP termina e a assinatura fica cancelada. O usuário pode assinar o plano pago na aba Plano, em Configurações.',
      confirmar: 'Revogar VIP',
      sucesso: 'Assinatura VIP revogada.',
      erro: 'Não foi possível revogar o VIP.',
    },
    bloquear: {
      titulo: 'Bloquear usuário',
      descricao:
        'O usuário não consegue mais usar o sistema enquanto bloqueado e as sessões dele são encerradas na hora. O desbloqueio é feito aqui mesmo, nesta tela.',
      confirmar: 'Bloquear usuário',
      sucesso: 'Usuário bloqueado.',
      erro: 'Não foi possível bloquear o usuário.',
    },
    desbloquear: {
      titulo: 'Desbloquear usuário',
      descricao:
        'O usuário volta a poder usar o sistema. As sessões encerradas no bloqueio não voltam — ele entra novamente com e-mail e senha.',
      confirmar: 'Desbloquear usuário',
      sucesso: 'Usuário desbloqueado.',
      erro: 'Não foi possível desbloquear o usuário.',
    },
  };

  async function confirmarAcao() {
    if (!acaoAlvo || enviandoAcao) return;
    const motivo = observacoes.trim();
    if (!motivo) return;
    setEnviandoAcao(true);
    try {
      const { usuario, tipo } = acaoAlvo;
      const rota =
        tipo === 'cancelar'
          ? `/admin/usuarios/${usuario.id}/assinatura/cancelar`
          : tipo === 'concederVip'
            ? `/admin/usuarios/${usuario.id}/assinatura/vip`
            : tipo === 'revogarVip'
              ? `/admin/usuarios/${usuario.id}/assinatura/vip/revogar`
              : tipo === 'bloquear'
                ? `/admin/usuarios/${usuario.id}/bloquear`
                : `/admin/usuarios/${usuario.id}/desbloquear`;
      const schema =
        tipo === 'cancelar'
          ? cancelarAssinaturaResponseSchema
          : tipo === 'concederVip'
            ? concederVipResponseSchema
            : tipo === 'revogarVip'
              ? revogarVipResponseSchema
              : tipo === 'bloquear'
                ? bloquearUsuarioResponseSchema
                : desbloquearUsuarioResponseSchema;
      const response = await apiRequest(rota, {
        method: 'POST',
        data: { observacoes: motivo },
        schema,
      });
      setItems((current) =>
        current.map((currentItem) =>
          currentItem.id === usuario.id ? response.usuario : currentItem
        )
      );
      toast.success(ACAO_CONFIG[tipo].sucesso);
      setAcaoAlvo(null);
      setObservacoes('');
      void loadMetricas();
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : ACAO_CONFIG[acaoAlvo.tipo].erro
      );
    } finally {
      setEnviandoAcao(false);
    }
  }

  if (accessDenied) {
    return (
      <div className="min-h-screen">
        <main className="main">
          <div className="content">
            <div className="panel flex flex-col items-center px-6 py-14 text-center">
              <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--red-soft)] text-[var(--red-text)]">
                <ShieldAlert size={20} />
              </div>
              <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                Acesso restrito
              </h3>
              <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                Esta área é exclusiva para administradores do sistema. Se
                você deveria ter acesso, peça a um administrador para
                verificar o seu perfil.
              </p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const porPlano = (metricas?.porPlano ?? []).map(
    (plano) => `${plano.planoNome}: ${plano.total}`
  );
  const semPlano =
    metricas?.porStatus.find((status) => status.status === 'sem_plano')
      ?.total ?? 0;
  if (semPlano > 0) porPlano.push(`Sem plano: ${semPlano}`);

  return (
    <div className="min-h-screen">
      <main className="main">
        <div className="content">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[1.1px] text-[var(--muted)]">
                ADMINISTRAÇÃO
              </div>
              <h1 className="text-[26px] font-bold tracking-[-1px] text-[var(--ink)]">
                Administração
              </h1>
              <p className="mt-1 max-w-[620px] text-[12px] leading-5 text-[var(--muted)]">
                Gerencie os usuários e as assinaturas, envie avisos aos
                nutricionistas e configure o e-mail — cada área numa aba.
              </p>
            </div>
          </div>

          <section className="panel mb-5 p-4 sm:p-5">
            <h2 className="section-title">Modo persona</h2>
            <p className="section-subtitle">
              Veja a agenda de um nutricionista como se fosse ele — por
              exemplo, para excluir uma consulta que não está cancelada.
              Tudo o que você fizer nesse modo é registrado em auditoria
              em seu nome.
            </p>
            {persona ? (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-[12px] leading-5 text-[var(--amber-text)]">
                <UserCog size={16} className="shrink-0" />
                <span>
                  Você está agindo como{' '}
                  <span className="font-semibold">{persona.nome}</span> (
                  {persona.email}).
                </span>
                <span className="ml-auto flex gap-2">
                  <button
                    onClick={() => router.push('/app/agenda')}
                    className="rounded-lg bg-[var(--green)] px-2.5 py-1 text-[11px] font-semibold text-[var(--on-green)]"
                  >
                    Ver agenda de {persona.nome}
                  </button>
                  <button
                    onClick={() => void sairDaPersona()}
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)]"
                  >
                    Sair do modo persona
                  </button>
                </span>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-end gap-2">
                <label className="block w-full sm:w-80">
                  <span className="mb-1 block text-[11px] font-semibold text-[var(--ink)]">
                    Nutricionista
                  </span>
                  <Autocomplete<AdminUsuario>
                    value={personaBusca}
                    onChange={(value) => {
                      setPersonaBusca(value);
                      // O Autocomplete chama onChange com o rótulo logo
                      // depois de onSelect: a atualização funcional lê o
                      // alvo já fixado e o mantém quando o texto é o
                      // rótulo dele; qualquer outro texto limpa o alvo.
                      setPersonaAlvo((alvo) =>
                        alvo && value !== rotuloPersona(alvo) ? null : alvo
                      );
                    }}
                    onSelect={(usuario) => setPersonaAlvo(usuario)}
                    fetchSuggestions={buscarNutricionistas}
                    getOptionLabel={rotuloPersona}
                    getOptionValue={(usuario) => usuario.id}
                    placeholder="Busque por nome ou e-mail"
                    minChars={3}
                    debounce={300}
                    emptyMessage="Nenhum nutricionista encontrado."
                  />
                </label>
                <button
                  onClick={() => void entrarEmPersona()}
                  disabled={!personaAlvo}
                  className="btn-primary disabled:opacity-50"
                >
                  Entrar no modo persona
                </button>
              </div>
            )}
          </section>

          <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue-text)]">
                <Users size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Total de usuários
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {metricas ? metricas.totalUsuarios : '—'}
                </div>
              </div>
              <div className="ml-auto text-right text-[10px] leading-4 text-[var(--muted)]">
                {porPlano.join(' · ') || '—'}
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <CheckCircle2 size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Usuários ativos
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {metricas ? metricas.usuariosAtivos : '—'}
                </div>
              </div>
              <div className="ml-auto text-[10px] text-[var(--muted)]">
                assinatura ativa ou em teste
              </div>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
                <AlertTriangle size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">Inadimplentes</div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {metricas ? metricas.inadimplentes.total : '—'}
                </div>
              </div>
              <button
                onClick={() => {
                  setTab('Usuários');
                  changeFilters({
                    ...filters,
                    statusPagamento: 'inadimplente',
                  });
                }}
                className="ml-auto text-[11px] font-semibold text-[var(--green-text)]"
              >
                Ver inadimplentes
              </button>
            </div>
            <div className="panel flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                <UserCog size={18} />
              </div>
              <div>
                <div className="text-[11px] text-[var(--muted)]">
                  Novos neste mês
                </div>
                <div className="mt-1 text-[24px] font-bold tracking-[-.8px]">
                  {metricas ? metricas.novosNoMes : '—'}
                </div>
              </div>
              <div className="ml-auto text-[10px] text-[var(--muted)]">
                desde o dia 1º
              </div>
            </div>
          </section>

          {/* Abas: mesmo padrão da ficha do paciente (border-b-2, 12px).
              O estado vive no componente, então trocar de aba não perde
              filtros, paginação nem o que foi digitado nos formulários. */}
          <div className="mb-5 flex gap-1 overflow-x-auto border-b border-[var(--line)]">
            {adminTabs.map((item) => (
              <button
                key={item}
                onClick={() => setTab(item)}
                className={`whitespace-nowrap border-b-2 px-4 py-3 text-[12px] font-semibold transition ${tab === item ? 'border-[var(--line-strong)] text-[var(--green-text)]' : 'border-transparent text-[var(--muted)] hover:text-[var(--ink-soft)]'}`}
              >
                {item === 'Usuários' && (
                  <Users size={14} className="mr-1.5 inline" />
                )}
                {item === 'Contas' && (
                  <Trash2 size={14} className="mr-1.5 inline" />
                )}
                {item === 'Notificações' && (
                  <BellRing size={14} className="mr-1.5 inline" />
                )}
                {item === 'E-mail' && (
                  <Mail size={14} className="mr-1.5 inline" />
                )}
                {item}
              </button>
            ))}
          </div>

          {tab === 'Usuários' && (
            <>
          {/* Senha padrão do reset (ver docs/decisoes.md): fica nesta aba
              porque o botão de reset vive no modal do usuário — o admin vê
              e altera a senha aqui e reseta logo em seguida, sem trocar de
              aba. A senha é exibida porque o admin precisa informá-la ao
              nutricionista; só administradores veem esta tela. */}
          <section className="panel mb-5 p-4 sm:p-5">
            <h2 className="section-title">Senha padrão do reset</h2>
            <p className="section-subtitle">
              Ao resetar a senha de um usuário, ela volta para esta senha e
              ele precisa criar uma senha própria no próximo login. Informe
              a senha padrão a ele por outro canal — ela não é enviada por
              e-mail. {SENHA_REGRA_TEXTO}
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-2">
              <label className="min-w-[220px] flex-1">
                <span className="mb-1 block text-[11px] font-semibold text-[var(--ink)]">
                  Senha padrão
                </span>
                <input
                  type={mostrarSenhaPadrao ? 'text' : 'password'}
                  value={senhaPadraoEditada}
                  onChange={(event) =>
                    setSenhaPadraoEditada(event.target.value)
                  }
                  disabled={!senhaPadraoCarregada}
                  autoComplete="off"
                  placeholder={
                    senhaPadraoCarregada
                      ? 'Defina a senha padrão'
                      : 'Carregando…'
                  }
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)] disabled:opacity-50"
                />
              </label>
              <button
                type="button"
                onClick={() => setMostrarSenhaPadrao((atual) => !atual)}
                className="btn-secondary"
              >
                {mostrarSenhaPadrao ? 'Ocultar' : 'Mostrar'}
              </button>
              <button
                type="button"
                onClick={() => void salvarSenhaPadrao()}
                disabled={
                  salvandoSenhaPadrao ||
                  !senhaPadraoCarregada ||
                  senhaPadraoEditada.trim() === (senhaPadrao ?? '')
                }
                className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {salvandoSenhaPadrao ? 'Salvando…' : 'Salvar senha padrão'}
              </button>
            </div>
            {senhaPadraoCarregada && senhaPadrao === null && (
              <p className="mt-3 text-[11px] leading-5 text-[var(--amber-text)]">
                Nenhuma senha padrão definida — o reset fica bloqueado até
                você definir uma.
              </p>
            )}
          </section>

          {metricas && metricas.inadimplentes.total > 0 && (
            <section className="panel mb-5 p-4 sm:p-5">
              <h2 className="section-title">Inadimplentes</h2>
              <p className="section-subtitle">
                Usuários com pagamento em atraso — regularize com eles para
                evitar interrupções.
              </p>
              <ul className="mt-3 divide-y divide-[var(--line)]">
                {metricas.inadimplentes.usuarios.map((inadimplente) => (
                  <li
                    key={inadimplente.id}
                    className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
                  >
                    <span className="font-semibold text-[var(--ink)]">
                      {inadimplente.nome}
                    </span>
                    <span className="text-[var(--muted)]">
                      {inadimplente.email}
                    </span>
                    <span className="text-[var(--muted)]">
                      {inadimplente.planoNome ?? 'Sem plano'}
                    </span>
                    {inadimplente.renovacaoEm && (
                      <span className="ml-auto text-[11px] text-[var(--muted)]">
                        Renovação em {formatDate(inadimplente.renovacaoEm)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {metricas && metricas.canceladosRecentes.length > 0 && (
            <section className="panel mb-5 p-4 sm:p-5">
              <h2 className="section-title">Cancelamentos recentes</h2>
              <p className="section-subtitle">
                Assinaturas canceladas mais recentemente.
              </p>
              <ul className="mt-3 divide-y divide-[var(--line)]">
                {metricas.canceladosRecentes.map((cancelado) => (
                  <li
                    key={cancelado.id}
                    className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
                  >
                    <span className="font-semibold text-[var(--ink)]">
                      {cancelado.nome}
                    </span>
                    <span className="text-[var(--muted)]">
                      {cancelado.email}
                    </span>
                    <span className="text-[var(--muted)]">
                      {cancelado.planoNome ?? 'Sem plano'}
                    </span>
                    <span className="ml-auto text-[11px] text-[var(--muted)]">
                      {formatDate(cancelado.atualizadoEm)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel overflow-hidden">
            <div className="border-b border-[var(--line)] p-4 sm:p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="section-title">Usuários</h2>
                  <p className="section-subtitle">
                    {totalItems}{' '}
                    {totalItems === 1 ? 'usuário' : 'usuários'} — clique num
                    usuário para ver os detalhes e as ações.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                  <SlidersHorizontal size={13} />
                  Filtrar:
                </span>
                <label className="relative">
                  <Search
                    size={13}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                  />
                  <input
                    type="search"
                    aria-label="Buscar por nome ou e-mail"
                    placeholder="Buscar por nome ou e-mail"
                    value={filters.busca}
                    onChange={(event) =>
                      changeFilters({ ...filters, busca: event.target.value })
                    }
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel)] py-2 pl-8 pr-3 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                  />
                </label>
                <select
                  aria-label="Filtrar por status de pagamento"
                  value={filters.statusPagamento}
                  onChange={(event) =>
                    changeFilters({
                      ...filters,
                      statusPagamento: event.target.value,
                    })
                  }
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="">Todos os status</option>
                  <option value="ativa">Ativa</option>
                  <option value="teste">Em teste</option>
                  <option value="inadimplente">Inadimplente</option>
                  <option value="cancelada">Cancelada</option>
                  <option value="sem_plano">Sem plano ativo</option>
                </select>
                <select
                  aria-label="Filtrar por papel"
                  value={filters.papel}
                  onChange={(event) =>
                    changeFilters({ ...filters, papel: event.target.value })
                  }
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] text-[var(--ink-soft)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="">Todos os papéis</option>
                  <option value="ADMINISTRADOR">Administrador</option>
                  <option value="NUTRICIONISTA">Nutricionista</option>
                </select>
                {hasFilters && (
                  <button
                    onClick={resetFilters}
                    className="flex items-center gap-1 px-2 py-2 text-[11px] font-semibold text-[var(--green-text)] hover:text-[var(--green-dark)]"
                  >
                    <RotateCcw size={12} />
                    Limpar filtros
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="bg-[var(--panel-soft)] text-[10px] font-semibold uppercase tracking-[.65px] text-[var(--muted)]">
                    <th className="px-5 py-3">Usuário</th>
                    <th className="px-4 py-3">Papel</th>
                    <th className="px-4 py-3">Plano</th>
                    <th className="px-4 py-3">Pagamento</th>
                    <th className="px-4 py-3">Desde</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {items.map((item) => {
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setUsuarioSelecionadoId(item.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setUsuarioSelecionadoId(item.id);
                          }
                        }}
                        tabIndex={0}
                        title="Clique para ver os detalhes e as ações"
                        className="group cursor-pointer transition-colors hover:bg-[var(--panel-soft)]"
                      >
                        <td className="px-5 py-3.5">
                          <span className="block text-[12px] font-semibold text-[var(--ink)]">
                            {item.nome}
                          </span>
                          <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                            {item.email}
                          </span>
                          {item.bloqueado && item.bloqueioMotivo && (
                            <span className="mt-0.5 block text-[10px] leading-4 text-[var(--red-text)]">
                              Bloqueado: {item.bloqueioMotivo}
                            </span>
                          )}
                          {item.cancelamentoMotivo && (
                            <span className="mt-0.5 block text-[10px] leading-4 text-[var(--muted)]">
                              Cancelamento: {item.cancelamentoMotivo}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`pill ${
                              item.papel === 'ADMINISTRADOR'
                                ? 'bg-[var(--blue-soft)] text-[var(--blue-text)]'
                                : 'bg-[var(--panel-soft)] text-[var(--muted)]'
                            }`}
                          >
                            {PAPEL_LABELS[item.papel]}
                          </span>
                          {item.bloqueado && (
                            <span className="pill ml-1 bg-[var(--red-soft)] text-[var(--red-text)]">
                              Bloqueado
                            </span>
                          )}
                          {item.deveTrocarSenha && (
                            <span className="pill ml-1 bg-[var(--amber-soft)] text-[var(--amber-text)]">
                              Troca de senha pendente
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-[11px] text-[var(--muted)]">
                          {item.planoNome ?? '—'}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`pill ${STATUS_PAGAMENTO_LABELS[item.statusPagamento].className}`}
                          >
                            <CreditCard size={11} />
                            {
                              STATUS_PAGAMENTO_LABELS[item.statusPagamento]
                                .label
                            }
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-[11px] text-[var(--ink-soft)]">
                          {formatDate(item.criadoEm)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {items.length === 0 && !loading && (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--panel-soft)] text-[var(--green-text)]">
                    <Users size={20} />
                  </div>
                  <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                    Nenhum usuário encontrado
                  </h3>
                  <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                    Ajuste os filtros para ampliar a busca.
                  </p>
                  {hasFilters && (
                    <button
                      onClick={resetFilters}
                      className="mt-4 text-[12px] font-semibold text-[var(--green-text)]"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              )}
              {items.length === 0 && loading && (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <p className="text-[12px] leading-5 text-[var(--muted)]">
                    Carregando usuários...
                  </p>
                </div>
              )}
            </div>
            <TablePagination
              pagination={{ page, pageSize, totalItems }}
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          </section>

          {/* Modal de usuário: informações e todas as ações que antes
              viviam na listagem (papel, assinatura, VIP, bloqueio, reset
              de senha e persona). Os modais de confirmação abrem por cima
              dele (z-50). */}
          {usuarioSelecionado && (
            <UserDetailModal
              usuario={usuarioSelecionado}
              isSelf={user?.id === usuarioSelecionado.id}
              personaAtiva={persona !== null}
              senhaPadraoDefinida={senhaPadrao !== null}
              confirmandoPapel={confirmingId === usuarioSelecionado.id}
              onClose={fecharModalUsuario}
              onAlterarPapel={() => void changeRole(usuarioSelecionado)}
              onCancelarAssinatura={() => {
                setAcaoAlvo({ usuario: usuarioSelecionado, tipo: 'cancelar' });
                setObservacoes('');
              }}
              onConcederVip={() => {
                setAcaoAlvo({ usuario: usuarioSelecionado, tipo: 'concederVip' });
                setObservacoes('');
              }}
              onRevogarVip={() => {
                setAcaoAlvo({ usuario: usuarioSelecionado, tipo: 'revogarVip' });
                setObservacoes('');
              }}
              onBloquear={() => {
                setAcaoAlvo({ usuario: usuarioSelecionado, tipo: 'bloquear' });
                setObservacoes('');
              }}
              onDesbloquear={() => {
                setAcaoAlvo({ usuario: usuarioSelecionado, tipo: 'desbloquear' });
                setObservacoes('');
              }}
              onResetarSenha={() => setResetAlvo(usuarioSelecionado)}
              onEntrarPersona={() => void entrarEmPersonaCom(usuarioSelecionado)}
            />
          )}

          {/* Modal de cancelar assinatura / VIP / bloquear / desbloquear: o
              motivo é obrigatório e fica registrado em auditoria. */}
          {acaoAlvo && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251d]/35 p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label={ACAO_CONFIG[acaoAlvo.tipo].titulo}
                className="panel w-full max-w-[420px] p-5"
              >
                <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
                  <ShieldAlert size={19} />
                </div>
                <h2 className="text-[16px] font-bold text-[var(--ink)]">
                  {ACAO_CONFIG[acaoAlvo.tipo].titulo}
                </h2>
                <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
                  {acaoAlvo.usuario.nome} · {acaoAlvo.usuario.email}
                </p>
                <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
                  {ACAO_CONFIG[acaoAlvo.tipo].descricao}
                </p>
                <div className="mt-4">
                  <label
                    htmlFor="acao-observacoes"
                    className="mb-1 block text-[11px] font-semibold text-[var(--ink)]"
                  >
                    Observações (motivo)
                  </label>
                  <textarea
                    id="acao-observacoes"
                    value={observacoes}
                    onChange={(event) => setObservacoes(event.target.value)}
                    required
                    maxLength={500}
                    rows={3}
                    placeholder="Motivo da ação — fica registrado em auditoria e visível na listagem."
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
                  />
                </div>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAcaoAlvo(null);
                      setObservacoes('');
                    }}
                    className="btn-secondary"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => void confirmarAcao()}
                    disabled={!observacoes.trim() || enviandoAcao}
                    className="btn-primary disabled:opacity-50"
                  >
                    {enviandoAcao
                      ? 'Confirmando…'
                      : ACAO_CONFIG[acaoAlvo.tipo].confirmar}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Modal de reset de senha: mostra qual senha padrão será usada
              e avisa que a troca é obrigatória no próximo login. */}
          {resetAlvo && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251d]/35 p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Resetar senha"
                className="panel w-full max-w-[420px] p-5"
              >
                <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)]">
                  <KeyRound size={19} />
                </div>
                <h2 className="text-[16px] font-bold text-[var(--ink)]">
                  Resetar senha
                </h2>
                <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
                  {resetAlvo.nome} · {resetAlvo.email}
                </p>
                <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
                  A senha será redefinida para a senha padrão atual
                  {senhaPadrao ? (
                    <>
                      {' '}
                      (<span className="font-semibold text-[var(--ink)]">{senhaPadrao}</span>)
                    </>
                  ) : (
                    ''
                  )}
                  . As sessões dele serão encerradas e, ao entrar, ele
                  precisará criar uma senha própria antes de usar o sistema.
                  Informe a senha padrão a ele por outro canal.
                </p>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResetAlvo(null)}
                    className="btn-secondary"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => void confirmarResetSenha()}
                    disabled={resetandoSenha}
                    className="btn-primary disabled:opacity-50"
                  >
                    {resetandoSenha ? 'Resetando…' : 'Resetar senha'}
                  </button>
                </div>
              </div>
            </div>
          )}
          </>
          )}

          {/* Contas apagadas e inativas (2026-12-15): só leitura —
              não há exclusão permanente; a pessoa volta cadastrando
              o mesmo e-mail. Inativas contam do último login (ou do
              cadastro, para quem nunca logou). */}
          {tab === 'Contas' && (
            <>
              <section className="panel mb-5 p-4 sm:p-5">
                <h2 className="section-title">Contas apagadas</h2>
                <p className="section-subtitle">
                  Contas encerradas pelo próprio nutricionista. Os dados
                  ficam guardados por 1 ano e a pessoa pode voltar
                  cadastrando o mesmo e-mail; passado esse prazo, a
                  conta é apagada de verdade e sai desta lista.
                </p>
                {carregandoContas ? (
                  <p className="mt-4 text-[12px] text-[var(--muted)]">
                    Carregando contas...
                  </p>
                ) : erroContas ? (
                  <p className="mt-4 text-[12px] text-[var(--red-text)]">
                    {erroContas}
                  </p>
                ) : contasApagadas.length === 0 ? (
                  <p className="mt-4 text-[12px] text-[var(--muted)]">
                    Nenhuma conta apagada.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-[var(--line)]">
                    {contasApagadas.map((conta) => (
                      <li
                        key={conta.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3"
                      >
                        <div className="min-w-[200px] flex-1">
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            {conta.nome}
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {conta.email}
                          </div>
                        </div>
                        <span className="text-[11px] text-[var(--muted)]">
                          Excluída em {formatDate(conta.deletadoEm)}
                        </span>
                        <span className="rounded-full bg-[var(--red-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--red-text)]">
                          há {conta.diasDesdeExclusao}{' '}
                          {conta.diasDesdeExclusao === 1 ? 'dia' : 'dias'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_PAGAMENTO_LABELS[conta.statusPagamento].className}`}
                        >
                          {STATUS_PAGAMENTO_LABELS[conta.statusPagamento].label}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="panel mb-5 p-4 sm:p-5">
                <h2 className="section-title">Contas inativas</h2>
                <p className="section-subtitle">
                  Nutricionistas sem login há 10 dias ou mais. Para quem
                  nunca logou, a contagem é desde o cadastro. Contas
                  apagadas não aparecem aqui.
                </p>
                {carregandoContas ? (
                  <p className="mt-4 text-[12px] text-[var(--muted)]">
                    Carregando contas...
                  </p>
                ) : erroContas ? (
                  <p className="mt-4 text-[12px] text-[var(--red-text)]">
                    {erroContas}
                  </p>
                ) : contasInativas.length === 0 ? (
                  <p className="mt-4 text-[12px] text-[var(--muted)]">
                    Nenhuma conta inativa há 10 dias ou mais.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-[var(--line)]">
                    {contasInativas.map((conta) => (
                      <li
                        key={conta.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3"
                      >
                        <div className="min-w-[200px] flex-1">
                          <div className="text-[12px] font-semibold text-[var(--ink)]">
                            {conta.nome}
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {conta.email}
                          </div>
                        </div>
                        <span className="text-[11px] text-[var(--muted)]">
                          {conta.nuncaLogou
                            ? `Nunca logou · cadastro em ${formatDate(conta.criadoEm)}`
                            : `Último login em ${formatDate(conta.ultimoLoginEm ?? conta.criadoEm)}`}
                        </span>
                        <span className="rounded-full bg-[var(--panel-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted)]">
                          {conta.diasSemLogin} dias sem login
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_PAGAMENTO_LABELS[conta.statusPagamento].className}`}
                        >
                          {STATUS_PAGAMENTO_LABELS[conta.statusPagamento].label}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}

          {/* Curadoria de medidas caseiras: todos os cadastros por
              alimento, "Tornar padrão" por cópia. */}
          {tab === 'Medidas caseiras' && <CuradoriaMedidasAdmin />}
          {tab === 'Pedidos LGPD' && <PedidosLgpdAdmin />}

          {/* Central de notificações: aviso rápido para os nutricionistas. */}
          {tab === 'Notificações' && (
          <section className="panel mb-5 p-4 sm:p-5">
            <h2 className="section-title">Notificações</h2>
            <p className="section-subtitle">
              Envie um aviso que aparece no sino dos nutricionistas.
            </p>

            <form onSubmit={criarAviso} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="aviso-titulo"
                  className="mb-1 block text-[11px] font-semibold text-[var(--ink)]"
                >
                  Título
                </label>
                <input
                  id="aviso-titulo"
                  value={tituloAviso}
                  onChange={(event) => setTituloAviso(event.target.value)}
                  required
                  maxLength={120}
                  placeholder="Ex.: Manutenção programada neste sábado"
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
                />
              </div>
              <div>
                <label
                  htmlFor="aviso-mensagem"
                  className="mb-1 block text-[11px] font-semibold text-[var(--ink)]"
                >
                  Mensagem
                </label>
                <textarea
                  id="aviso-mensagem"
                  value={mensagemAviso}
                  onChange={(event) => setMensagemAviso(event.target.value)}
                  required
                  maxLength={500}
                  rows={3}
                  placeholder="O que os nutricionistas precisam saber?"
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
                />
              </div>
              <div>
                <label
                  htmlFor="aviso-destino"
                  className="mb-1 block text-[11px] font-semibold text-[var(--ink)]"
                >
                  Destinatários
                </label>
                <select
                  id="aviso-destino"
                  value={destinoAviso}
                  onChange={(event) => setDestinoAviso(event.target.value)}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
                >
                  <option value="">Todos os nutricionistas</option>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nome} ({item.email})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={enviandoAviso}
                className="btn-primary disabled:opacity-50"
              >
                {enviandoAviso ? 'Enviando…' : 'Enviar aviso'}
              </button>
            </form>

            <div className="mt-4 border-t border-[var(--line)] pt-4">
              <h3 className="text-[12px] font-bold text-[var(--ink)]">
                Avisos enviados
              </h3>
              {carregandoAvisos && (
                <p className="mt-2 text-[12px] text-[var(--muted)]">
                  Carregando avisos…
                </p>
              )}
              {!carregandoAvisos && avisos.length === 0 && (
                <p className="mt-2 text-[12px] text-[var(--muted)]">
                  Nenhum aviso enviado ainda.
                </p>
              )}
              <ul className="mt-2 space-y-3">
                {avisos.map((aviso) => (
                  <li
                    key={aviso.loteId}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3"
                  >
                    <p className="text-[12px] font-semibold text-[var(--ink)]">
                      {aviso.titulo}
                    </p>
                    <p className="mt-0.5 text-[12px] leading-5 text-[var(--ink-soft)]">
                      {aviso.mensagem}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p className="text-[11px] text-[var(--muted)]">
                        {formatDate(aviso.criadoEm)} · {aviso.total}{' '}
                        {aviso.total === 1
                          ? 'destinatário'
                          : 'destinatários'}{' '}
                        · {aviso.lidas}{' '}
                        {aviso.lidas === 1 ? 'leu' : 'leram'}
                        {aviso.total === 1 && aviso.destinatarios[0]
                          ? ` · Para ${aviso.destinatarios[0].nome}`
                          : null}
                      </p>
                      {aviso.todosReceberam && (
                        <span className="rounded-full bg-[var(--green-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--green-text)]">
                          Todos receberam
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setAvisoParaExcluir(aviso)}
                        className="ml-auto flex items-center gap-1 text-[11px] font-semibold text-[var(--red-text)] hover:underline"
                      >
                        <Trash2 size={12} />
                        Excluir
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          )}

          {/* Modal de excluir aviso: apaga o lote inteiro — o aviso some
              do sino de todos os destinatários e não pode ser desfeito.
              A exclusão fica registrada em auditoria (AVISO_EXCLUIDO). */}
          {tab === 'Notificações' && avisoParaExcluir && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Excluir aviso"
                className="panel w-full max-w-[420px] p-5"
              >
                <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
                  <Trash2 size={19} />
                </div>
                <h2 className="text-[16px] font-bold text-[var(--ink)]">
                  Excluir aviso?
                </h2>
                <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
                  {avisoParaExcluir.titulo} ·{' '}
                  {avisoParaExcluir.total}{' '}
                  {avisoParaExcluir.total === 1
                    ? 'destinatário'
                    : 'destinatários'}
                  . O aviso some do sino de todos os destinatários e esta
                  ação não pode ser desfeita.
                </p>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAvisoParaExcluir(null)}
                    className="btn-secondary"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => void excluirAviso(avisoParaExcluir)}
                    disabled={excluindoAviso}
                    className="rounded-lg bg-[var(--red)] px-4 py-2 text-[12px] font-semibold text-[var(--on-red)] disabled:opacity-50"
                  >
                    {excluindoAviso ? 'Excluindo…' : 'Excluir aviso'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* E-mail do admin: para todos os nutricionistas ativos ou
              para um só, igual ao aviso da central de notificações. */}
          {tab === 'E-mail' && (
          <section className="panel mb-5 p-4 sm:p-5">
            <h2 className="section-title">E-mail</h2>
            <p className="section-subtitle">
              Envie um e-mail para todos os nutricionistas ativos ou para
              um só.
            </p>

            <div className="mt-4 space-y-3">
              {emailConfigurado === false && (
              <div className="flex gap-2 rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-[12px] leading-5 text-[var(--amber-text)]">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>
                  O sistema de envio de e-mail ainda não está configurado. Para liberar o envio é preciso configurar o SES (conta AWS, remetente verificado e saída do sandbox) — item 6 do roadmap.
                </span>
              </div>
              )}
              {emailConfigurado === null && (
              <div className="flex gap-2 rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-[12px] leading-5 text-[var(--amber-text)]">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>
                  Não foi possível verificar a configuração do envio de e-mail.
                </span>
              </div>
              )}
              <form onSubmit={enviarBroadcastEmail} className="space-y-3">
                <div>
                  <label
                    htmlFor="email-assunto"
                    className="mb-1 block text-[11px] font-semibold text-[var(--ink)]"
                  >
                    Assunto
                  </label>
                  <input
                    id="email-assunto"
                    value={assuntoEmail}
                    onChange={(event) => setAssuntoEmail(event.target.value)}
                    disabled={emailConfigurado !== true || enviandoEmail}
                    required
                    maxLength={200}
                    placeholder="Assunto do e-mail"
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)] disabled:opacity-50"
                  />
                </div>
                <div>
                  <label
                    htmlFor="email-texto"
                    className="mb-1 block text-[11px] font-semibold text-[var(--ink)]"
                  >
                    Texto
                  </label>
                  <textarea
                    id="email-texto"
                    value={textoEmail}
                    onChange={(event) => setTextoEmail(event.target.value)}
                    disabled={emailConfigurado !== true || enviandoEmail}
                    required
                    maxLength={5000}
                    rows={3}
                    placeholder="Texto do e-mail"
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)] disabled:opacity-50"
                  />
                </div>
                <div>
                  <label
                    htmlFor="email-destino"
                    className="mb-1 block text-[11px] font-semibold text-[var(--ink)]"
                  >
                    Destinatários
                  </label>
                  <select
                    id="email-destino"
                    value={destinoEmail}
                    onChange={(event) => setDestinoEmail(event.target.value)}
                    disabled={emailConfigurado !== true || enviandoEmail}
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)] disabled:opacity-50"
                  >
                    <option value="">Todos os nutricionistas ativos</option>
                    {destinatariosEmail.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nome} ({item.email})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={emailConfigurado !== true || enviandoEmail}
                  className="btn-primary disabled:opacity-50"
                >
                  {enviandoEmail ? 'Enviando…' : 'Enviar e-mail'}
                </button>
              </form>
            </div>

            <div className="mt-4 border-t border-[var(--line)] pt-4">
              <h3 className="text-[12px] font-bold text-[var(--ink)]">
                E-mails enviados
              </h3>
              {carregandoBroadcastsEmail && (
                <p className="mt-2 text-[12px] text-[var(--muted)]">
                  Carregando e-mails…
                </p>
              )}
              {!carregandoBroadcastsEmail && broadcastsEmail.length === 0 && (
                <p className="mt-2 text-[12px] text-[var(--muted)]">
                  Nenhum e-mail enviado ainda.
                </p>
              )}
              <ul className="mt-2 space-y-3">
                {broadcastsEmail.map((broadcast) => (
                  <li
                    key={broadcast.id}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3"
                  >
                    <p className="text-[12px] font-semibold text-[var(--ink)]">
                      {broadcast.assunto}
                    </p>
                    <p className="mt-0.5 text-[12px] leading-5 text-[var(--ink-soft)]">
                      {broadcast.texto}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p className="text-[11px] text-[var(--muted)]">
                        {formatDate(broadcast.criadoEm)} ·{' '}
                        {broadcast.enviados} de {broadcast.totalDestinatarios}{' '}
                        {broadcast.totalDestinatarios === 1
                          ? 'nutricionista'
                          : 'nutricionistas'}
                        {broadcast.totalDestinatarios === 1 &&
                        broadcast.destinatarios[0]
                          ? ` · Para ${broadcast.destinatarios[0].nome}`
                          : null}{' '}
                        · por {broadcast.remetenteNome}
                      </p>
                      {broadcast.status === 'enviado' && (
                        <span className="rounded-full bg-[var(--green-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--green-text)]">
                          Enviado
                        </span>
                      )}
                      {broadcast.status === 'parcial' && (
                        <span className="rounded-full bg-[var(--amber-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--amber-text)]">
                          Parcial · {broadcast.falhas}{' '}
                          {broadcast.falhas === 1 ? 'falha' : 'falhas'}
                        </span>
                      )}
                      {broadcast.status === 'falha' && (
                        <span className="rounded-full bg-[var(--red-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--red-text)]">
                          Falha no envio
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          )}

          {/* Modal de confirmação do e-mail: mostra para quem vai antes
              de enviar — depois de enviado, não dá para desfazer.
              Fecha com ESC ou em Voltar, sem enviar. */}
          {tab === 'E-mail' && confirmandoEmail && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Confirmar envio de e-mail"
                className="panel max-h-full w-full max-w-[420px] overflow-y-auto p-5"
              >
                <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
                  <Mail size={19} />
                </div>
                <h2 className="text-[16px] font-bold text-[var(--ink)]">
                  Enviar e-mail?
                </h2>
                <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
                  {destinatarioEmailSelecionado
                    ? `Para ${destinatarioEmailSelecionado.nome} (${destinatarioEmailSelecionado.email}).`
                    : 'Para todos os nutricionistas ativos.'}{' '}
                  Assunto: “{assuntoEmail}”. Confira o destinatário —
                  depois de enviado, não dá para desfazer.
                </p>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmandoEmail(false)}
                    disabled={enviandoEmail}
                    className="btn-secondary disabled:opacity-50"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => void confirmarEnvioEmail()}
                    disabled={enviandoEmail}
                    className="btn-primary disabled:opacity-50"
                  >
                    {enviandoEmail ? 'Enviando…' : 'Enviar e-mail'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
