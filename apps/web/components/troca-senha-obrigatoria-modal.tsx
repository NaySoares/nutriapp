'use client';

import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { ApiError, apiRequest } from '../lib/api';
import { toast } from 'sonner';
import {
  avaliarSenhaNova,
  mensagemSenhaFraca,
  SENHA_REGRA_TEXTO,
} from '@salgaapp/shared';

/**
 * Modal de troca obrigatória de senha (ver docs/decisoes.md): aparece
 * quando um administrador resetou a senha do usuário para a senha
 * padrão — o `acesso.deveTrocarSenha` do GET /me vem true. O usuário
 * só volta a usar o sistema depois de criar uma senha própria: o modal
 * não tem como fechar nem sair (sem botão de fechar e sem fechar ao
 * clicar fora), e a flag só é limpa na troca bem-sucedida, no servidor.
 * A senha atual é a senha padrão informada pelo administrador.
 */
export function TrocaSenhaObrigatoriaModal({
  onConcluido,
}: {
  onConcluido: () => void;
}) {
  const [senhaAtual, setSenhaAtual] = useState('');
  const [senhaNova, setSenhaNova] = useState('');
  const [senhaConfirmacao, setSenhaConfirmacao] = useState('');
  const [erro, setErro] = useState('');
  const [trocando, setTrocando] = useState(false);

  async function trocarSenha(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErro('');
    const motivoSenha = avaliarSenhaNova(senhaNova);
    if (motivoSenha) {
      setErro(mensagemSenhaFraca(motivoSenha, 'A nova senha'));
      return;
    }
    if (senhaNova !== senhaConfirmacao) {
      setErro('A confirmação não confere com a senha nova.');
      return;
    }
    setTrocando(true);
    try {
      await apiRequest('/me/password', {
        method: 'POST',
        data: { senhaAtual, senhaNova },
      });
      toast.success(
        'Senha alterada. Suas outras sessões foram encerradas por segurança.',
      );
      onConcluido();
    } catch (reason) {
      setErro(
        reason instanceof ApiError && reason.status === 400
          ? 'A senha atual está incorreta.'
          : reason instanceof Error
            ? reason.message
            : 'Não foi possível alterar a senha.',
      );
    } finally {
      setTrocando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Troca de senha obrigatória"
        className="panel w-full max-w-[420px] p-5"
      >
        <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)]">
          <KeyRound size={19} />
        </div>
        <h2 className="text-[16px] font-bold text-[var(--ink)]">
          Troque sua senha para continuar
        </h2>
        <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
          Um administrador redefiniu sua senha para a senha padrão do
          sistema. Por segurança, crie uma senha só sua antes de usar o
          sistema — a senha padrão não deve continuar em uso.
        </p>
        <form onSubmit={trocarSenha} className="mt-4 space-y-3">
          <label className="mb-1 block text-[11px] font-semibold text-[var(--ink)]">
            Senha atual (a senha padrão)
            <input
              type="password"
              value={senhaAtual}
              onChange={(event) => setSenhaAtual(event.target.value)}
              autoComplete="current-password"
              className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
            />
          </label>
          <label className="mb-1 block text-[11px] font-semibold text-[var(--ink)]">
            Senha nova
            <input
              type="password"
              value={senhaNova}
              onChange={(event) => setSenhaNova(event.target.value)}
              autoComplete="new-password"
              className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
            />
          </label>
          <label className="mb-1 block text-[11px] font-semibold text-[var(--ink)]">
            Confirmar senha nova
            <input
              type="password"
              value={senhaConfirmacao}
              onChange={(event) => setSenhaConfirmacao(event.target.value)}
              autoComplete="new-password"
              className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
            />
          </label>
          {erro && (
            <p role="alert" className="text-[12px] leading-5 text-[var(--red-text)]">
              {erro}
            </p>
          )}
          <p className="text-[11px] text-[var(--muted)]">
            {SENHA_REGRA_TEXTO} Ao trocar, suas outras sessões são
            encerradas.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="submit"
              disabled={
                trocando || !senhaAtual || !senhaNova || !senhaConfirmacao
              }
              className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {trocando ? 'Alterando...' : 'Alterar senha e continuar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
