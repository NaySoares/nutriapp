'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  avaliarSenhaNova,
  mensagemSenhaFraca,
  restaurarContaConsultaResponseSchema,
  restaurarContaResponseSchema,
  SENHA_REGRA_TEXTO,
  type RestaurarContaConsultaResponse,
} from '@salgaapp/shared';
import { AuthShell, FormMessage } from '../../components/auth-shell';
import { apiRequest } from '../../lib/api';

type Acao = 'restaurar' | 'comecar_do_zero';

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Volta de conta deletada (2026-12-15). O link chega por e-mail
 * depois que a pessoa se cadastra de novo com o mesmo e-mail — é a
 * prova de posse do e-mail; antes disso nada revela que a conta
 * existia. Aqui ela escolhe restaurar como estava (senha nova
 * obrigatória) ou começar do zero (limpeza irreversível). Nenhum
 * dos caminhos cria sessão nem novo período de teste: conta sem
 * assinatura vigente entra somente para conferência até assinar.
 */
function RestaurarContaPageContent() {
  const searchParams = useSearchParams();
  const token = searchParams?.get('token') ?? '';
  const [consulta, setConsulta] =
    useState<RestaurarContaConsultaResponse | null>(null);
  const [erroConsulta, setErroConsulta] = useState('');
  const [acao, setAcao] = useState<Acao>('restaurar');
  const [nome, setNome] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmacaoSenha, setConfirmacaoSenha] = useState('');
  const [confirmacaoApagar, setConfirmacaoApagar] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!token) {
      setErroConsulta('Link inválido ou expirado.');
      return;
    }
    let ativo = true;
    apiRequest('/auth/restaurar-conta/consulta', {
      method: 'POST',
      data: { token },
      schema: restaurarContaConsultaResponseSchema,
    })
      .then((response) => {
        if (!ativo) return;
        setConsulta(response);
        setNome(response.nome);
      })
      .catch(() => {
        if (ativo) setErroConsulta('Link inválido ou expirado.');
      });
    return () => {
      ativo = false;
    };
  }, [token]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErro('');
    const motivoSenha = avaliarSenhaNova(novaSenha);
    if (motivoSenha) {
      setErro(mensagemSenhaFraca(motivoSenha));
      return;
    }
    if (novaSenha !== confirmacaoSenha) {
      setErro('A confirmação da senha não confere.');
      return;
    }
    if (acao === 'comecar_do_zero') {
      if (!nome.trim()) {
        setErro('Informe o seu nome.');
        return;
      }
      if (confirmacaoApagar !== 'APAGAR_TUDO') {
        setErro('Digite APAGAR_TUDO para confirmar a limpeza.');
        return;
      }
    }
    setEnviando(true);
    try {
      const response = await apiRequest('/auth/restaurar-conta', {
        method: 'POST',
        data:
          acao === 'restaurar'
            ? { acao, token, novaSenha }
            : {
                acao,
                token,
                nome: nome.trim(),
                novaSenha,
                confirmacao: 'APAGAR_TUDO',
              },
        schema: restaurarContaResponseSchema,
      });
      window.location.href =
        response.acao === 'restaurar'
          ? '/login/?conta=restaurada'
          : '/login/?conta=reiniciada';
    } catch (reason) {
      setErro(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível concluir. Peça um novo link cadastrando-se de novo com o mesmo e-mail.',
      );
      setEnviando(false);
    }
  }

  if (erroConsulta) {
    return (
      <AuthShell
        title="Restaurar conta"
        description="Este link não está mais válido."
      >
        <div className="space-y-5">
          <FormMessage message={erroConsulta} error />
          <p className="text-sm leading-6 text-[var(--muted)]">
            Para receber um novo link, cadastre-se de novo com o mesmo
            e-mail da conta encerrada.
          </p>
          <p className="text-center text-sm">
            <Link
              className="font-semibold text-[var(--green-text)] hover:underline"
              href="/cadastro/"
            >
              Ir para o cadastro
            </Link>
          </p>
        </div>
      </AuthShell>
    );
  }

  if (!consulta) {
    return (
      <AuthShell title="Restaurar conta" description="Conferindo o link...">
        <p role="status" className="text-sm text-[var(--muted)]">
          Conferindo o link...
        </p>
      </AuthShell>
    );
  }

  const assinatura = consulta.assinatura;
  const avisoAssinatura = consulta.somenteLeituraAposRestaurar
    ? 'Sua assinatura não está vigente e não há novo período de teste: ao entrar, você poderá conferir os dados, mas criar e editar só volta depois de assinar um plano.'
    : assinatura.status === 'teste' && assinatura.testeAte
      ? `Seu período de teste continua valendo até ${formatarData(assinatura.testeAte)}, sem prorrogação.`
      : assinatura.periodoPagoAte
        ? `O período já pago vale até ${formatarData(assinatura.periodoPagoAte)}; a renovação não é reativada.`
        : 'Sua assinatura continua como estava.';

  // Retenção (2026-12-18): a restauração vale por 1 ano após o
  // encerramento; depois os dados são apagados de verdade.
  const prazoRestauracao = new Date(consulta.deletadoEm);
  prazoRestauracao.setFullYear(prazoRestauracao.getFullYear() + 1);

  return (
    <AuthShell
      title="Sua conta foi encerrada"
      description={`O e-mail ${consulta.email} tinha uma conta, encerrada em ${formatarData(consulta.deletadoEm)}. Você pode restaurar até ${formatarData(prazoRestauracao.toISOString())}; depois disso, os dados são apagados de verdade. Como você quer voltar?`}
    >
      <form onSubmit={submit} className="space-y-5">
        <FormMessage message={erro} error />
        <div className="space-y-3">
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--line)] p-4">
            <input
              type="radio"
              name="acao"
              className="mt-1"
              checked={acao === 'restaurar'}
              onChange={() => setAcao('restaurar')}
            />
            <span>
              <span className="block text-sm font-semibold text-[var(--ink)]">
                Restaurar como estava
              </span>
              <span className="mt-1 block text-sm leading-6 text-[var(--muted)]">
                Pacientes, planos, agenda e financeiro voltam como
                estavam. Você define uma senha nova — a antiga não
                volta. {avisoAssinatura}
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--line)] p-4">
            <input
              type="radio"
              name="acao"
              className="mt-1"
              checked={acao === 'comecar_do_zero'}
              onChange={() => setAcao('comecar_do_zero')}
            />
            <span>
              <span className="block text-sm font-semibold text-[var(--ink)]">
                Começar do zero
              </span>
              <span className="mt-1 block text-sm leading-6 text-[var(--muted)]">
                Apaga de forma irreversível pacientes, medições,
                prontuários, planos, agendamentos, financeiro,
                lembretes, notificações, logo e configurações.
                Alimentos, refeições e planos modelo compartilhados
                ficam sem dono para os outros nutricionistas.
                Auditoria, consentimentos e histórico de cobranças
                são mantidos. Sem novo período de teste: você entra
                somente para conferência até assinar.
              </span>
            </span>
          </label>
        </div>

        {acao === 'comecar_do_zero' && (
          <>
            <div>
              <label
                htmlFor="nome"
                className="block text-sm font-medium text-[var(--ink-soft)]"
              >
                Seu nome
              </label>
              <input
                id="nome"
                type="text"
                required
                value={nome}
                onChange={(event) => setNome(event.target.value)}
                className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-[var(--ink)] outline-none transition focus:border-[var(--line-strong)] focus:ring-4 focus:ring-emerald-100"
              />
            </div>
            <div>
              <label
                htmlFor="confirmacao-apagar"
                className="block text-sm font-medium text-[var(--ink-soft)]"
              >
                Digite APAGAR_TUDO para confirmar a limpeza
              </label>
              <input
                id="confirmacao-apagar"
                type="text"
                required
                value={confirmacaoApagar}
                onChange={(event) => setConfirmacaoApagar(event.target.value)}
                autoComplete="off"
                className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-[var(--ink)] outline-none transition focus:border-[var(--line-strong)] focus:ring-4 focus:ring-emerald-100"
              />
            </div>
          </>
        )}

        <div>
          <label
            htmlFor="nova-senha"
            className="block text-sm font-medium text-[var(--ink-soft)]"
          >
            Senha nova
          </label>
          <input
            id="nova-senha"
            type="password"
            required
            value={novaSenha}
            onChange={(event) => setNovaSenha(event.target.value)}
            autoComplete="new-password"
            className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-[var(--ink)] outline-none transition focus:border-[var(--line-strong)] focus:ring-4 focus:ring-emerald-100"
          />
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
            {SENHA_REGRA_TEXTO}
          </p>
        </div>
        <div>
          <label
            htmlFor="confirmacao-senha"
            className="block text-sm font-medium text-[var(--ink-soft)]"
          >
            Confirme a senha nova
          </label>
          <input
            id="confirmacao-senha"
            type="password"
            required
            value={confirmacaoSenha}
            onChange={(event) => setConfirmacaoSenha(event.target.value)}
            autoComplete="new-password"
            className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-[var(--ink)] outline-none transition focus:border-[var(--line-strong)] focus:ring-4 focus:ring-emerald-100"
          />
        </div>

        <button
          disabled={enviando}
          className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
        >
          {enviando
            ? 'Concluindo...'
            : acao === 'restaurar'
              ? 'Restaurar minha conta'
              : 'Começar do zero'}
        </button>
        <p className="text-center text-sm">
          <Link
            className="text-[var(--green-text)] hover:underline"
            href="/login/"
          >
            Voltar para o login
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

// Mesmo padrão da confirmação de e-mail: o token vem por query
// string e o `useSearchParams()` exige o Suspense boundary.
export default function RestaurarContaPage() {
  return (
    <Suspense>
      <RestaurarContaPageContent />
    </Suspense>
  );
}
