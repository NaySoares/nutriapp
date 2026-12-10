'use client';

import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';

/**
 * Modal de acesso (ver docs/decisoes.md): aparece quando o usuário loga
 * com a assinatura cancelada ou quando a conta está bloqueada.
 *
 * - Assinatura cancelada: avisa e leva para a aba Plano das
 *   Configurações (`/app/configuracoes?aba=Plano`); pode ser fechado.
 * - Conta bloqueada: avisa com o motivo do bloqueio e só sai para a
 *   página inicial pública — não há como continuar no sistema.
 */
export function AvisoAcessoModal({
  tipo,
  motivo,
  onFechar,
}: {
  tipo: 'bloqueado' | 'sem-assinatura';
  motivo?: string | null;
  onFechar?: () => void;
}) {
  const router = useRouter();
  const bloqueado = tipo === 'bloqueado';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={bloqueado ? 'Conta bloqueada' : 'Assinatura cancelada'}
        className="panel w-full max-w-[420px] p-5"
      >
        <div
          className={`mb-3 grid h-10 w-10 place-items-center rounded-xl ${
            bloqueado
              ? 'bg-[var(--red-soft)] text-[var(--red-text)]'
              : 'bg-[var(--amber-soft)] text-[var(--amber-text)]'
          }`}
        >
          {bloqueado ? <ShieldAlert size={19} /> : <AlertTriangle size={19} />}
        </div>
        <h2 className="text-[16px] font-bold text-[var(--ink)]">
          {bloqueado ? 'Conta bloqueada' : 'Assinatura cancelada'}
        </h2>
        <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
          {bloqueado
            ? 'Sua conta foi bloqueada e você não pode mais usar o sistema. Entre em contato com o administrador para entender o que aconteceu.'
            : 'Você não possui mais uma assinatura ativa. Regularize sua assinatura para continuar usando todos os recursos do sistema.'}
        </p>
        {bloqueado && motivo && (
          <p className="mt-2 text-[12px] leading-5 text-[var(--ink-soft)]">
            Motivo: {motivo}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {bloqueado ? (
            <button
              type="button"
              onClick={() => {
                window.location.href = '/';
              }}
              className="btn-primary"
            >
              Ir para a página inicial
            </button>
          ) : (
            <>
              {onFechar && (
                <button
                  type="button"
                  onClick={onFechar}
                  className="btn-secondary"
                >
                  Continuar
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  router.push('/app/configuracoes?aba=Plano')
                }
                className="btn-primary"
              >
                Ver assinatura
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
