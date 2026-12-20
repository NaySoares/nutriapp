'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CircleAlert,
  KeyRound,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  acessoPacienteAppResponseSchema,
  STATUS_ACESSO_PACIENTE_APP_LABELS,
  type AcessoPacienteApp,
} from '@salgaapp/shared';
import { apiRequest } from '../../lib/api';
import { confirmarAcaoEmPersona } from '../../lib/persona';

/**
 * Botão de acesso ao aplicativo do paciente (decisão de 2026-12-20):
 * a antiga seção "Acesso ao aplicativo" da aba Resumo virou um botão
 * ao lado do "Enviar por e-mail" no cabeçalho da ficha — e o mesmo
 * botão aparece no modal do paciente na listagem, com o estado ao
 * lado (`mostrarEstado`). Padrão visual do site (globals.css:
 * `.btn-secondary` 11px, escala de texto 11/12/13px, `.pill`) e
 * hierarquia da revenue-centric-design: uma ação só, o estado dito
 * no próprio botão.
 *
 * - Não liberado/revogado: "Liberar aplicativo".
 * - Liberado: "Aplicativo liberado"; no hover/foco vira "Bloquear
 *   aplicativo" em vermelho, como as ações de excluir do site.
 * - Clicar abre a confirmação (ESC fecha): liberar explica e-mail +
 *   senha padrão (e o caminho quando falta um dos dois, sem botão
 *   morto), bloquear mostra o estado e oferece também resetar para
 *   a senha padrão — nenhum fluxo da antiga seção se perdeu.
 * - Em modo persona, a confirmação dupla de sempre.
 */

type AcaoAcesso = 'liberar' | 'revogar' | 'resetar-senha';

const ACOES: Record<
  AcaoAcesso,
  {
    titulo: (nome: string) => string;
    descricao: string;
    confirmar: string;
    executando: string;
    sucesso: string;
    persona: string;
    perigo: boolean;
  }
> = {
  liberar: {
    titulo: (nome) => `Liberar o aplicativo para ${nome}?`,
    descricao:
      'O paciente entra no aplicativo com o e-mail cadastrado na ficha e a senha padrão do sistema, e troca a senha obrigatoriamente no primeiro acesso. Informe a senha padrão ao paciente pelo canal que vocês já usam.',
    confirmar: 'Liberar aplicativo',
    executando: 'Liberando…',
    sucesso:
      'Aplicativo liberado. O paciente entra com o e-mail da ficha e a senha padrão do sistema, e troca a senha no primeiro acesso.',
    persona: 'Esta liberação altera os dados desse nutricionista',
    perigo: false,
  },
  revogar: {
    titulo: (nome) => `Bloquear o aplicativo de ${nome}?`,
    descricao:
      'O paciente sai do aplicativo na hora (sessões encerradas) e não consegue entrar de novo até você liberar outra vez. Os dados da ficha e do aplicativo não são apagados.',
    confirmar: 'Bloquear aplicativo',
    executando: 'Bloqueando…',
    sucesso: 'Aplicativo bloqueado. As sessões do paciente foram encerradas.',
    persona: 'Este bloqueio altera os dados desse nutricionista',
    perigo: true,
  },
  'resetar-senha': {
    titulo: (nome) => `Resetar a senha de ${nome} no aplicativo?`,
    descricao:
      'A senha volta para a senha padrão do sistema, as sessões abertas são encerradas e o paciente troca a senha obrigatoriamente no próximo acesso.',
    confirmar: 'Resetar senha',
    executando: 'Resetando…',
    sucesso:
      'Senha resetada para a padrão. O paciente troca a senha no próximo acesso.',
    persona: 'Este reset altera os dados desse nutricionista',
    perigo: false,
  },
};

function formatarDataHora(value: string | null): string | null {
  if (!value) return null;
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Detalhe do estado liberado, para o modal e para `mostrarEstado`. */
function detalhesLiberado(acesso: AcessoPacienteApp): string[] {
  return [
    acesso.emailLogin
      ? `Entra com ${acesso.emailLogin}.`
      : 'E-mail de login não informado.',
    acesso.deveTrocarSenha
      ? 'Ainda não trocou a senha padrão — a troca é obrigatória no primeiro acesso.'
      : 'Senha própria já definida pelo paciente.',
    acesso.consentimentoPendente
      ? 'Termos de uso e privacidade ainda não aceitos no aplicativo.'
      : 'Termos de uso e privacidade aceitos no aplicativo.',
    acesso.ultimoLoginEm
      ? `Último acesso em ${formatarDataHora(acesso.ultimoLoginEm)}.`
      : 'Ainda não entrou no aplicativo.',
  ];
}

export function BotaoAcessoAplicativoPaciente({
  pacienteId,
  pacienteNome,
  pacienteArquivado = false,
  mostrarEstado = false,
}: {
  pacienteId: string;
  pacienteNome: string;
  /** Arquivado não libera: o modal explica que restaura antes. */
  pacienteArquivado?: boolean;
  /** Modal da listagem: estado atual ao lado do botão. */
  mostrarEstado?: boolean;
}) {
  const [acesso, setAcesso] = useState<AcessoPacienteApp | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<AcaoAcesso | null>(null);
  const [executando, setExecutando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const response = await apiRequest(
        `/patients/${pacienteId}/acesso-app`,
        { schema: acessoPacienteAppResponseSchema },
      );
      setAcesso(response.acesso);
    } catch (reason) {
      setErro(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível carregar o estado do aplicativo.',
      );
    } finally {
      setCarregando(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // ESC fecha o modal de confirmação (padrão do site).
  useEffect(() => {
    if (!confirmando) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !executando) setConfirmando(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmando, executando]);

  const liberado = acesso?.status === 'liberado';
  const semEmail = !acesso?.emailFicha?.trim();
  const semSenhaPadrao = acesso ? !acesso.senhaPadraoConfigurada : false;
  // O que impede liberar agora, dito no modal (nunca botão morto).
  const impedimentoLiberar = pacienteArquivado
    ? 'Este paciente está arquivado. Restaure o paciente antes de liberar o aplicativo.'
    : semEmail
      ? 'Este paciente não tem e-mail cadastrado. Cadastre um e-mail na ficha (aba Anamnese, Dados pessoais) para liberar o aplicativo — é com ele que o paciente entra.'
      : semSenhaPadrao
        ? 'A senha padrão do sistema ainda não foi definida. Peça ao administrador para defini-la em Administração, no bloco Senha padrão do reset, e volte aqui para liberar.'
        : null;

  async function executar(acao: AcaoAcesso) {
    // Validação antes do loading: liberar com impedimento nem sai
    // da tela (o modal já mostra o motivo).
    if (acao === 'liberar' && impedimentoLiberar) {
      toast.error(impedimentoLiberar);
      return;
    }
    if (!(await confirmarAcaoEmPersona(ACOES[acao].persona))) {
      setConfirmando(null);
      return;
    }
    setExecutando(true);
    try {
      const response = await apiRequest(
        `/patients/${pacienteId}/acesso-app/${acao}`,
        {
          method: 'POST',
          data: {},
          schema: acessoPacienteAppResponseSchema,
        },
      );
      setAcesso(response.acesso);
      toast.success(ACOES[acao].sucesso);
      setConfirmando(null);
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível concluir a ação. Tente novamente.',
      );
    } finally {
      setExecutando(false);
    }
  }

  const botao = erro ? (
    <button
      className="btn-secondary text-[var(--red-text)] hover:bg-[var(--red-soft)]"
      onClick={() => void carregar()}
      title={erro}
      type="button"
    >
      <CircleAlert size={14} />
      Aplicativo: tentar de novo
    </button>
  ) : carregando || !acesso ? (
    <button
      aria-label="Carregando o estado do aplicativo"
      className="btn-secondary disabled:opacity-50"
      disabled
      type="button"
    >
      <Smartphone size={14} />
      Aplicativo…
    </button>
  ) : liberado ? (
    <button
      aria-label="Aplicativo liberado — bloquear aplicativo"
      className="btn-secondary group hover:border-[var(--red)] hover:bg-[var(--red-soft)] hover:text-[var(--red-text)] focus-visible:border-[var(--red)] focus-visible:bg-[var(--red-soft)] focus-visible:text-[var(--red-text)]"
      onClick={() => setConfirmando('revogar')}
      type="button"
    >
      <Smartphone size={14} />
      <span className="group-hover:hidden group-focus-visible:hidden">
        Aplicativo liberado
      </span>
      <span className="hidden group-hover:inline group-focus-visible:inline">
        Bloquear aplicativo
      </span>
    </button>
  ) : (
    <button
      aria-label="Liberar aplicativo"
      className="btn-secondary"
      onClick={() => setConfirmando('liberar')}
      type="button"
    >
      <Smartphone size={14} />
      Liberar aplicativo
    </button>
  );

  return (
    <>
      {mostrarEstado ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {botao}
          {acesso && !erro ? (
            <span className="flex flex-wrap items-center gap-2 text-[11px] leading-5 text-[var(--muted)]">
              <span
                className={`pill ${
                  liberado
                    ? 'bg-[var(--green-soft)] text-[var(--green-text)]'
                    : 'bg-[var(--panel-soft)] text-[var(--muted)]'
                }`}
              >
                {liberado ? (
                  <CheckCircle2 size={11} />
                ) : (
                  <XCircle size={11} />
                )}
                {STATUS_ACESSO_PACIENTE_APP_LABELS[acesso.status]}
              </span>
              {liberado
                ? detalhesLiberado(acesso).join(' ')
                : acesso.status === 'revogado'
                  ? `Bloqueado${acesso.revogadoEm ? ` em ${formatarDataHora(acesso.revogadoEm)}` : ''}. Liberar de novo volta o paciente para a senha padrão.`
                  : 'O paciente ainda não tem acesso ao aplicativo.'}
            </span>
          ) : erro ? (
            <span className="text-[11px] leading-5 text-[var(--red-text)]">
              {erro}
            </span>
          ) : (
            <span className="text-[11px] text-[var(--muted)]">
              Carregando o estado do aplicativo…
            </span>
          )}
        </div>
      ) : (
        botao
      )}

      {confirmando && acesso && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#17251d]/35 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="acesso-aplicativo-title"
            className="my-auto w-full max-w-[460px] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
          >
            <div
              className={`mb-3 grid h-10 w-10 place-items-center rounded-xl ${
                ACOES[confirmando].perigo
                  ? 'bg-[var(--red-soft)] text-[var(--red-text)]'
                  : 'bg-[var(--green-soft)] text-[var(--green-text)]'
              }`}
            >
              <Smartphone size={19} />
            </div>
            <h2
              id="acesso-aplicativo-title"
              className="text-[16px] font-bold text-[var(--ink)]"
            >
              {ACOES[confirmando].titulo(pacienteNome)}
            </h2>
            <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
              {ACOES[confirmando].descricao}
            </p>

            {confirmando === 'liberar' && impedimentoLiberar && (
              <p className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[11px] leading-5 text-[var(--muted)]">
                <CircleAlert size={14} className="mt-0.5 shrink-0" />
                {impedimentoLiberar}
              </p>
            )}
            {confirmando === 'liberar' && !impedimentoLiberar && (
              <p className="mt-3 text-[11px] leading-5 text-[var(--muted)]">
                {acesso.status === 'revogado'
                  ? `Acesso bloqueado${acesso.revogadoEm ? ` em ${formatarDataHora(acesso.revogadoEm)}` : ''}. Liberar de novo volta o paciente para a senha padrão, com troca obrigatória no próximo acesso. `
                  : ''}
                Ele entra com <strong>{acesso.emailFicha}</strong>.
              </p>
            )}
            {confirmando !== 'liberar' && liberado && (
              <ul className="mt-3 space-y-1 text-[11px] leading-5 text-[var(--muted)]">
                {detalhesLiberado(acesso).map((detalhe) => (
                  <li key={detalhe}>{detalhe}</li>
                ))}
              </ul>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              {confirmando === 'revogar' && (
                <button
                  className="btn-secondary mr-auto"
                  disabled={executando}
                  onClick={() => setConfirmando('resetar-senha')}
                  type="button"
                >
                  <KeyRound size={14} />
                  Resetar para a senha padrão
                </button>
              )}
              <button
                className="btn-secondary"
                onClick={() => setConfirmando(null)}
                disabled={executando}
                type="button"
              >
                Voltar
              </button>
              <button
                className={
                  ACOES[confirmando].perigo
                    ? 'rounded-lg bg-[var(--red)] px-4 py-2 text-[12px] font-semibold text-[var(--on-red)] disabled:opacity-50'
                    : 'btn-primary disabled:opacity-50'
                }
                onClick={() => void executar(confirmando)}
                disabled={
                  executando ||
                  (confirmando === 'liberar' && Boolean(impedimentoLiberar))
                }
                title={
                  confirmando === 'liberar' && impedimentoLiberar
                    ? impedimentoLiberar
                    : undefined
                }
                type="button"
              >
                {executando
                  ? ACOES[confirmando].executando
                  : ACOES[confirmando].confirmar}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
