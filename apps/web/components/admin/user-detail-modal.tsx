'use client';

import { useEffect } from 'react';
import {
  CreditCard,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { AdminUsuario } from '@salgaapp/shared';

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

const PAPEL_LABELS: Record<AdminUsuario['papel'], string> = {
  ADMINISTRADOR: 'Administrador',
  NUTRICIONISTA: 'Nutricionista',
};

/** Rótulo e cor do status de pagamento (mesmo mapa da aba Plano e da listagem). */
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

export type UserDetailModalProps = {
  usuario: AdminUsuario;
  isSelf: boolean;
  /** True quando já há uma persona ativa (não dá para entrar em outra). */
  personaAtiva: boolean;
  /** False quando nenhuma senha padrão está definida (o reset fica bloqueado). */
  senhaPadraoDefinida: boolean;
  /** True no segundo clique da troca de papel ("Confirmar?"). */
  confirmandoPapel: boolean;
  onClose: () => void;
  onAlterarPapel: () => void;
  onCancelarAssinatura: () => void;
  onConcederVip: () => void;
  onRevogarVip: () => void;
  onBloquear: () => void;
  onDesbloquear: () => void;
  onResetarSenha: () => void;
  onEntrarPersona: () => void;
};

/**
 * Modal de usuário do admin: informações e todas as ações que antes
 * viviam espalhadas na listagem (papel, assinatura, VIP, bloqueio,
 * reset de senha e persona). A listagem fica só com a identificação
 * (nome, e-mail, status) e o clique que abre este modal. As regras de
 * visibilidade e de bloqueio são as mesmas da listagem antiga — nenhuma
 * ação sumiu nem ganhou permissão nova.
 */
export function UserDetailModal({
  usuario,
  isSelf,
  personaAtiva,
  senhaPadraoDefinida,
  confirmandoPapel,
  onClose,
  onAlterarPapel,
  onCancelarAssinatura,
  onConcederVip,
  onRevogarVip,
  onBloquear,
  onDesbloquear,
  onResetarSenha,
  onEntrarPersona,
}: UserDetailModalProps) {
  const assinaturaCancelavel =
    usuario.statusPagamento === 'ativa' ||
    usuario.statusPagamento === 'teste' ||
    usuario.statusPagamento === 'inadimplente';

  // ESC fecha o modal — mesmo mecanismo do ModalHost
  // (apps/web/components/ui/modal/modal-host.tsx): listener de keydown no
  // document, removido ao desmontar. O modal só é montado quando está
  // aberto (renderização condicional na tela de admin), então não precisa
  // de guarda de "aberto" como os modais da aba de planos.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detalhes de ${usuario.nome}`}
        className="panel max-h-[90vh] w-full max-w-[480px] overflow-y-auto p-4 sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--panel-soft)] text-[var(--green-text)]">
            <Users size={19} />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes do usuário"
            className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2 text-[var(--muted)] hover:text-[var(--ink-soft)]"
          >
            <X size={14} />
          </button>
        </div>
        <h2 className="text-[16px] font-bold text-[var(--ink)]">
          {usuario.nome}
        </h2>
        <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
          {usuario.email}
        </p>

        <ul className="mt-4 divide-y divide-[var(--line)] border-y border-[var(--line)]">
          <li className="flex flex-wrap items-center gap-2 py-2 text-[12px]">
            <span className="w-24 shrink-0 text-[var(--muted)]">Papel</span>
            <span
              className={`pill ${
                usuario.papel === 'ADMINISTRADOR'
                  ? 'bg-[var(--blue-soft)] text-[var(--blue-text)]'
                  : 'bg-[var(--panel-soft)] text-[var(--muted)]'
              }`}
            >
              {PAPEL_LABELS[usuario.papel]}
            </span>
            {usuario.bloqueado && (
              <span className="pill bg-[var(--red-soft)] text-[var(--red-text)]">
                Bloqueado
              </span>
            )}
            {usuario.deveTrocarSenha && (
              <span className="pill bg-[var(--amber-soft)] text-[var(--amber-text)]">
                Troca de senha pendente
              </span>
            )}
          </li>
          {usuario.crn && (
            <li className="flex flex-wrap items-center gap-2 py-2 text-[12px]">
              <span className="w-24 shrink-0 text-[var(--muted)]">CRN</span>
              <span className="font-semibold text-[var(--ink)]">
                {usuario.crn}
              </span>
            </li>
          )}
          <li className="flex flex-wrap items-center gap-2 py-2 text-[12px]">
            <span className="w-24 shrink-0 text-[var(--muted)]">Plano</span>
            <span className="text-[var(--ink-soft)]">
              {usuario.planoNome ?? '—'}
            </span>
          </li>
          <li className="flex flex-wrap items-center gap-2 py-2 text-[12px]">
            <span className="w-24 shrink-0 text-[var(--muted)]">
              Pagamento
            </span>
            <span
              className={`pill ${STATUS_PAGAMENTO_LABELS[usuario.statusPagamento].className}`}
            >
              <CreditCard size={11} />
              {STATUS_PAGAMENTO_LABELS[usuario.statusPagamento].label}
            </span>
          </li>
          <li className="flex flex-wrap items-center gap-2 py-2 text-[12px]">
            <span className="w-24 shrink-0 text-[var(--muted)]">Desde</span>
            <span className="text-[var(--ink-soft)]">
              {formatDate(usuario.criadoEm)}
            </span>
          </li>
          {usuario.bloqueado && usuario.bloqueioMotivo && (
            <li className="flex flex-wrap items-center gap-2 py-2 text-[12px]">
              <span className="w-24 shrink-0 text-[var(--muted)]">
                Bloqueio
              </span>
              <span className="text-[var(--red-text)]">
                {usuario.bloqueioMotivo}
              </span>
            </li>
          )}
          {usuario.cancelamentoMotivo && (
            <li className="flex flex-wrap items-center gap-2 py-2 text-[12px]">
              <span className="w-24 shrink-0 text-[var(--muted)]">
                Cancelamento
              </span>
              <span className="text-[var(--ink-soft)]">
                {usuario.cancelamentoMotivo}
              </span>
            </li>
          )}
        </ul>

        <div className="mt-4 border-t border-[var(--line)] pt-4">
          <h3 className="section-title">Ações</h3>
          <p className="section-subtitle">
            O que pode ser feito com este usuário.
          </p>
          <div className="mt-3 space-y-2">
            <button
              type="button"
              onClick={onAlterarPapel}
              disabled={isSelf}
              title={
                isSelf
                  ? 'Você não pode alterar o próprio papel.'
                  : undefined
              }
              className="flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-left text-[12px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldCheck size={14} className="shrink-0 text-[var(--green-text)]" />
              {isSelf
                ? 'Você'
                : confirmandoPapel
                  ? 'Confirmar?'
                  : usuario.papel === 'ADMINISTRADOR'
                    ? 'Remover admin'
                    : 'Tornar admin'}
            </button>
            {assinaturaCancelavel && (
              <button
                type="button"
                onClick={onCancelarAssinatura}
                disabled={isSelf}
                title={
                  isSelf
                    ? 'Você não pode cancelar a própria assinatura.'
                    : undefined
                }
                className="flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-left text-[12px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CreditCard size={14} className="shrink-0 text-[var(--green-text)]" />
                Cancelar assinatura
              </button>
            )}
            {usuario.statusPagamento === 'vip' ? (
              <button
                type="button"
                onClick={onRevogarVip}
                disabled={isSelf}
                title={
                  isSelf
                    ? 'Você não pode revogar o próprio VIP.'
                    : undefined
                }
                className="flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-left text-[12px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShieldAlert size={14} className="shrink-0 text-[var(--green-text)]" />
                Revogar VIP
              </button>
            ) : (
              <button
                type="button"
                onClick={onConcederVip}
                disabled={isSelf}
                title={
                  isSelf
                    ? 'Você não pode conceder VIP a si mesmo.'
                    : undefined
                }
                className="flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-left text-[12px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShieldCheck size={14} className="shrink-0 text-[var(--green-text)]" />
                Conceder VIP
              </button>
            )}
            {usuario.bloqueado ? (
              <button
                type="button"
                onClick={onDesbloquear}
                disabled={isSelf}
                className="flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-left text-[12px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShieldCheck size={14} className="shrink-0 text-[var(--green-text)]" />
                Desbloquear
              </button>
            ) : (
              <button
                type="button"
                onClick={onBloquear}
                disabled={isSelf}
                title={
                  isSelf
                    ? 'Você não pode bloquear a si mesmo.'
                    : undefined
                }
                className="flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-left text-[12px] font-semibold text-[var(--red-text)] hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShieldAlert size={14} className="shrink-0" />
                Bloquear
              </button>
            )}
            <button
              type="button"
              onClick={onResetarSenha}
              disabled={isSelf || !senhaPadraoDefinida}
              title={
                isSelf
                  ? 'Você não pode resetar a própria senha. Troque-a na aba Conta, em Configurações.'
                  : !senhaPadraoDefinida
                    ? 'Defina a senha padrão acima antes de resetar.'
                    : undefined
              }
              className="flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-left text-[12px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <KeyRound size={14} className="shrink-0 text-[var(--green-text)]" />
              Resetar senha
            </button>
            {usuario.papel === 'NUTRICIONISTA' && !isSelf && (
              <button
                type="button"
                onClick={onEntrarPersona}
                disabled={personaAtiva}
                title={
                  personaAtiva
                    ? 'Saia do modo persona atual antes de entrar em outro.'
                    : undefined
                }
                className="flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-left text-[12px] font-semibold text-[var(--ink-soft)] hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <UserCog size={14} className="shrink-0 text-[var(--green-text)]" />
                Entrar em persona
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
