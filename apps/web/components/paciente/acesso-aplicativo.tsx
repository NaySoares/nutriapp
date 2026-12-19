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
 * Bloco "Acesso ao aplicativo" da ficha do paciente (fundação mobile,
 * pacote 2 — ver docs/decisoes.md), no padrão visual do site
 * (globals.css: `.panel`, `.section-title` 15px, `.section-subtitle`
 * 11px, escala de texto 11/12/13px, `mb-5` entre blocos): estado do
 * acesso em destaque, uma ação principal por estado e as ações de
 * segurança (resetar/revogar) como secundárias — hierarquia e
 * escaneabilidade antes de detalhe.
 *
 * Liberar exige e-mail na ficha e a senha padrão do sistema definida
 * pelo administrador: sem um dos dois, o botão fica desabilitado com
 * o motivo visível ao lado (nenhum controle morto) e a validação roda
 * antes de qualquer loading. Toda ação pede confirmação em modal
 * (ESC fecha) e, em modo persona, a confirmação dupla de sempre.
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
    titulo: (nome) => `Liberar acesso de ${nome} ao aplicativo?`,
    descricao:
      'O paciente entra no aplicativo com o e-mail cadastrado na ficha e a senha padrão do sistema, e troca a senha obrigatoriamente no primeiro acesso. Informe a senha padrão ao paciente pelo canal que vocês já usam.',
    confirmar: 'Liberar acesso',
    executando: 'Liberando…',
    sucesso:
      'Acesso liberado. O paciente entra com o e-mail da ficha e a senha padrão do sistema, e troca a senha no primeiro acesso.',
    persona: 'Esta liberação altera os dados desse nutricionista',
    perigo: false,
  },
  revogar: {
    titulo: (nome) => `Revogar acesso de ${nome} ao aplicativo?`,
    descricao:
      'O paciente sai do aplicativo na hora (sessões encerradas) e não consegue entrar de novo até você liberar outra vez. Os dados da ficha não são apagados.',
    confirmar: 'Revogar acesso',
    executando: 'Revogando…',
    sucesso: 'Acesso revogado. As sessões do paciente foram encerradas.',
    persona: 'Esta revogação altera os dados desse nutricionista',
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

export function AcessoAplicativoPaciente({
  pacienteId,
  pacienteNome,
}: {
  pacienteId: string;
  pacienteNome: string;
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
          : 'Não foi possível carregar o estado do acesso.',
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

  async function executar(acao: AcaoAcesso) {
    // Validação antes do loading: liberar sem e-mail na ficha ou sem
    // senha padrão definida nem sai da tela.
    if (acao === 'liberar' && acesso) {
      if (!acesso.emailFicha?.trim()) {
        toast.error(
          'Cadastre um e-mail na ficha do paciente para liberar o acesso ao aplicativo.',
        );
        setConfirmando(null);
        return;
      }
      if (!acesso.senhaPadraoConfigurada) {
        toast.error(
          'A senha padrão do sistema ainda não foi definida. Peça ao administrador para defini-la em Administração, no bloco Senha padrão do reset.',
        );
        setConfirmando(null);
        return;
      }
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

  const liberado = acesso?.status === 'liberado';
  const semEmail = !acesso?.emailFicha?.trim();
  const semSenhaPadrao = acesso ? !acesso.senhaPadraoConfigurada : false;
  const podeLiberar = Boolean(acesso) && !semEmail && !semSenhaPadrao;

  return (
    <section className="panel p-4 mb-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="section-title">Acesso ao aplicativo</div>
          <div className="section-subtitle">
            O paciente acompanha o plano e registra o dia a dia no
            aplicativo do SalgaApp
          </div>
        </div>
        <Smartphone size={18} className="shrink-0 text-[var(--green-text)]" />
      </div>

      {carregando ? (
        <p className="text-[12px] leading-5 text-[var(--muted)]">
          Carregando o estado do acesso…
        </p>
      ) : erro ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[12px] leading-5 text-[var(--red-text)]">{erro}</p>
          <button className="btn-secondary" onClick={() => void carregar()}>
            Tentar de novo
          </button>
        </div>
      ) : acesso ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`pill ${
                liberado
                  ? 'bg-[var(--green-soft)] text-[var(--green-text)]'
                  : 'bg-[var(--panel-soft)] text-[var(--muted)]'
              }`}
            >
              {liberado ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
              {STATUS_ACESSO_PACIENTE_APP_LABELS[acesso.status]}
            </span>
            {liberado && acesso.emailLogin && (
              <span className="text-[12px] text-[var(--ink-soft)]">
                Entra com <strong>{acesso.emailLogin}</strong>
              </span>
            )}
          </div>

          {liberado ? (
            <ul className="mt-3 space-y-1 text-[11px] leading-5 text-[var(--muted)]">
              <li>
                {acesso.deveTrocarSenha
                  ? 'Ainda não trocou a senha padrão — a troca é obrigatória no primeiro acesso.'
                  : 'Senha própria já definida pelo paciente.'}
              </li>
              <li>
                {acesso.consentimentoPendente
                  ? 'Termos de uso e privacidade ainda não aceitos no aplicativo.'
                  : 'Termos de uso e privacidade aceitos no aplicativo.'}
              </li>
              <li>
                {acesso.ultimoLoginEm
                  ? `Último acesso em ${formatarDataHora(acesso.ultimoLoginEm)}.`
                  : 'Ainda não entrou no aplicativo.'}
              </li>
            </ul>
          ) : (
            <p className="mt-3 text-[12px] leading-5 text-[var(--muted)]">
              {acesso.status === 'revogado'
                ? `Acesso revogado${acesso.revogadoEm ? ` em ${formatarDataHora(acesso.revogadoEm)}` : ''}. Liberar de novo volta o paciente para a senha padrão, com troca obrigatória no próximo acesso.`
                : 'Ao liberar, o paciente baixa o aplicativo e já entra com o e-mail da ficha e a senha padrão do sistema, trocando a senha no primeiro acesso.'}
            </p>
          )}

          {!liberado && semEmail && (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[11px] leading-5 text-[var(--muted)]">
              <CircleAlert size={14} className="mt-0.5 shrink-0" />
              Este paciente não tem e-mail cadastrado. Cadastre um e-mail na
              ficha (aba Anamnese, Dados pessoais) para liberar o acesso — é
              com ele que o paciente entra no aplicativo.
            </p>
          )}
          {!liberado && !semEmail && semSenhaPadrao && (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[11px] leading-5 text-[var(--muted)]">
              <CircleAlert size={14} className="mt-0.5 shrink-0" />
              A senha padrão do sistema ainda não foi definida. Peça ao
              administrador para defini-la em Administração, no bloco Senha
              padrão do reset, e volte aqui para liberar.
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {!liberado ? (
              <button
                className="btn-primary disabled:opacity-50"
                disabled={!podeLiberar}
                onClick={() => setConfirmando('liberar')}
              >
                <Smartphone size={14} />
                Liberar acesso ao aplicativo
              </button>
            ) : (
              <>
                <button
                  className="btn-secondary"
                  onClick={() => setConfirmando('resetar-senha')}
                >
                  <KeyRound size={14} />
                  Resetar para a senha padrão
                </button>
                <button
                  className="btn-secondary text-[var(--red-text)]"
                  onClick={() => setConfirmando('revogar')}
                >
                  <XCircle size={14} />
                  Revogar acesso
                </button>
              </>
            )}
          </div>
        </>
      ) : null}

      {confirmando && (
        <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#17251d]/35 p-4">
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
            <div className="mt-5 flex justify-end gap-2">
              <button
                className="btn-secondary"
                onClick={() => setConfirmando(null)}
                disabled={executando}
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
                disabled={executando}
              >
                {executando
                  ? ACOES[confirmando].executando
                  : ACOES[confirmando].confirmar}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
