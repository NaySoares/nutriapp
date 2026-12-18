'use client';

import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  TERMO_TITULO,
  consentimentoResponseSchema,
} from '@salgaapp/shared';
import { ApiError, apiRequest } from '../lib/api';
import { useAuthStore } from '../stores/auth-store';
import { TermoLgpdTexto } from './termo-lgpd-texto';

/**
 * Modal de consentimento LGPD (ver docs/decisoes.md): obrigatório no
 * primeiro login e a cada versão nova do termo — sem consentir, o
 * sistema não é usado (a API recusa as rotas com
 * CONSENTIMENTO_PENDENTE). O checkbox é obrigatório para o botão
 * consentir habilitar.
 *
 * Todo modal fecha com ESC (regra do usuário), mas aqui fechar não
 * libera o uso: ESC e o botão "Sair" deslogam e voltam para o
 * login. Clicar fora não fecha.
 */
export function ConsentimentoModal({
  versaoAtual,
  onConsentido,
}: {
  versaoAtual: string;
  onConsentido: () => void;
}) {
  const router = useRouter();
  const clearUser = useAuthStore((state) => state.clearUser);
  const [aceito, setAceito] = useState(false);
  const [consentindo, setConsentindo] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [erro, setErro] = useState('');

  async function sair() {
    if (saindo || consentindo) return;
    setSaindo(true);
    try {
      await apiRequest('/auth/logout', { method: 'POST', data: {} });
    } catch {
      // Mesmo padrão do logout da sidebar: o estado local limpa de
      // qualquer forma e a sessão do servidor expira sozinha.
    } finally {
      clearUser();
      router.replace('/login');
    }
  }

  // ESC desloga (não libera o uso sem consentir).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') void sair();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
    // sair lê saindo/consentindo do fechamento; registrar de novo a
    // cada mudança mantém os valores atuais.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saindo, consentindo]);

  async function consentir() {
    if (!aceito || consentindo) return;
    setErro('');
    setConsentindo(true);
    try {
      await apiRequest('/me/consentimento', {
        method: 'POST',
        data: { versaoTermo: versaoAtual, aceito: true },
        schema: consentimentoResponseSchema,
        skipPersona: true,
      });
      toast.success('Termos aceitos. Bom trabalho!');
      onConsentido();
    } catch (reason) {
      setErro(
        reason instanceof ApiError
          ? reason.message
          : 'Não foi possível registrar o aceite. Tente novamente.',
      );
    } finally {
      setConsentindo(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251d]/35 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Termos de uso e privacidade"
        className="panel flex max-h-[92vh] w-full max-w-[640px] flex-col p-5"
      >
        <div className="mb-5">
          <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
            <ShieldCheck size={19} />
          </div>
          <h2 className="section-title">{TERMO_TITULO}</h2>
          <p className="section-subtitle">
            Versão {versaoAtual} — leia e aceite para usar o SalgaApp. Sem
            o aceite, você só pode sair.
          </p>
        </div>

        <div className="mb-5 min-h-0 flex-1 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4">
          <TermoLgpdTexto />
        </div>

        <label className="mb-5 flex cursor-pointer items-start gap-3 text-[12px] leading-5 text-[var(--ink)]">
          <input
            type="checkbox"
            checked={aceito}
            onChange={(event) => setAceito(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--green)]"
          />
          <span>
            Li e aceito os termos de uso e privacidade do SalgaApp
            (versão {versaoAtual}).
          </span>
        </label>

        {erro && (
          <p role="alert" className="mb-5 text-[12px] leading-5 text-[var(--red-text)]">
            {erro}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => void sair()}
            disabled={saindo || consentindo}
            className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saindo ? 'Saindo...' : 'Sair'}
          </button>
          <button
            type="button"
            onClick={() => void consentir()}
            disabled={!aceito || consentindo || saindo}
            className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {consentindo ? 'Registrando...' : 'Consentir e continuar'}
          </button>
        </div>
      </div>
    </div>
  );
}
