'use client'

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { loginResponseSchema } from "@salgaapp/shared";
import { Field } from "../../components/auth-forms";
import { ApiError, apiRequest } from "../../lib/api";
import { AuthShell, FormMessage } from "../../components/auth-shell";
import { AvisoAcessoModal } from "../../components/acesso-modal";
import {
  useRedirecionarSeLogado,
  VerificandoSessao,
} from "../../components/redirecionar-se-logado";

/** Resposta 403 USUARIO_BLOQUEADO (sem sessão e sem o motivo). */
function ehBloqueio(reason: unknown): boolean {
  if (!(reason instanceof ApiError) || reason.status !== 403) return false;
  const payload = reason.payload as { codigo?: unknown } | undefined;
  return payload?.codigo === "USUARIO_BLOQUEADO";
}

/** Resposta 403 EMAIL_NAO_VERIFICADO (sem sessão; a conta existe mas o
 * e-mail ainda não foi confirmado). */
function ehNaoVerificado(reason: unknown): boolean {
  if (!(reason instanceof ApiError) || reason.status !== 403) return false;
  const payload = reason.payload as { codigo?: unknown } | undefined;
  return payload?.codigo === "EMAIL_NAO_VERIFICADO";
}

function LoginForm() {
  // Vindo do cadastro (`/login/?cadastro=ok`): o cadastro redireciona
  // para cá ao terminar, e o aviso de confirmar o e-mail aparece já
  // na tela de login. A redação é condicional de propósito — não
  // afirma que a conta foi criada (ver docs/decisoes.md).
  const veioDoCadastro = useSearchParams()?.get("cadastro") === "ok";
  // Vindo da exclusão/restauração da conta: confirma o que aconteceu
  // sem revelar nada a terceiros (quem chega aqui acabou de agir).
  const contaParam = useSearchParams()?.get("conta");
  // Quem já está logado vai direto para o dashboard, sem ver o
  // formulário. A conferência é desligada quando a chegada traz um
  // aviso para ler antes de entrar: conta deletada/restaurada/
  // reiniciada (`?conta=...`, sessões revogadas — a pessoa acabou de
  // agir e precisa entrar com a senha nova ou se cadastrar de novo) e
  // cadastro recém-enviado (`?cadastro=ok`, confirmar o e-mail antes
  // de entrar; uma sessão antiga de outra conta não deve engolir o
  // aviso). Sem parâmetro, sessão expirada/deletada/bloqueada só
  // libera o formulário, sem loop (ver redirecionar-se-logado).
  const chegouComAviso =
    veioDoCadastro ||
    contaParam === "deletada" ||
    contaParam === "restaurada" ||
    contaParam === "reiniciada";
  const verificandoSessao = useRedirecionarSeLogado(!chegouComAviso);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Conta bloqueada (ver docs/decisoes.md): o login não cria sessão e
  // o modal avisa sem mostrar o motivo, com saída para a página
  // inicial pública. Assinatura cancelada não trava o login: o modal
  // aparece ao chegar no dashboard, pelo AuthBoundary (GET /me).
  const [bloqueio, setBloqueio] = useState(false);
  // E-mail não confirmado (ver docs/decisoes.md): o login não cria
  // sessão e a tela oferece o reenvio do link de confirmação para o
  // e-mail digitado.
  const [naoVerificado, setNaoVerificado] = useState("");
  const [reenvio, setReenvio] = useState("");
  const [reenviando, setReenviando] = useState(false);

  async function reenviar() {
    if (!naoVerificado) return;
    setReenvio("");
    setReenviando(true);
    try {
      await apiRequest("/auth/resend-verification", {
        method: "POST",
        data: { email: naoVerificado },
      });
      setReenvio("Se o e-mail estiver cadastrado e ainda não confirmado, enviaremos um novo link de confirmação.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível reenviar o e-mail de confirmação.");
    } finally {
      setReenviando(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNaoVerificado("");
    setReenvio("");
    setLoading(true);

    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await apiRequest("/auth/login", {
        method: "POST",
        data,
        schema: loginResponseSchema,
      });
      window.location.href = "/app/dashboard/";
    } catch (reason) {
      if (ehBloqueio(reason)) {
        setBloqueio(true);
      } else if (ehNaoVerificado(reason)) {
        setNaoVerificado(String(data.email ?? ""));
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível entrar.");
      }
    } finally {
      setLoading(false);
    }
  }

  if (verificandoSessao) {
    return (
      <AuthShell title="Bem-vindo de volta" description="Entre para acessar seu espaço de atendimento.">
        <VerificandoSessao />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Bem-vindo de volta" description="Entre para acessar seu espaço de atendimento.">
      <form onSubmit={submit} className="space-y-5">
        <FormMessage message={error} error />
        {contaParam === "deletada" && (
          <FormMessage message="Sua conta foi encerrada e suas sessões foram desconectadas. Enviamos um e-mail de confirmação. Para voltar em até 1 ano, cadastre-se de novo com o mesmo e-mail; depois desse prazo, os dados são apagados de verdade." />
        )}
        {contaParam === "restaurada" && (
          <FormMessage message="Conta restaurada. Entre com a senha nova que você acabou de definir." />
        )}
        {contaParam === "reiniciada" && (
          <FormMessage message="Conta reiniciada do zero. Entre com a senha nova que você acabou de definir." />
        )}
        {veioDoCadastro && !naoVerificado && (
          <FormMessage message="Se o e-mail ainda não tiver conta, enviaremos um link de confirmação para ele — confirme antes de entrar. Se já tiver conta, avisaremos o dono do e-mail: tente entrar ou recuperar a senha." />
        )}
        <FormMessage message={reenvio} />
        {naoVerificado && (
          <div className="space-y-5">
            <FormMessage message="Confirme seu e-mail antes de entrar. Enviamos um link de confirmação para o seu e-mail." error />
            <button
              type="button"
              onClick={reenviar}
              disabled={reenviando}
              className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">
              {reenviando ? "Reenviando..." : "Reenviar e-mail de confirmação"}
            </button>
          </div>
        )}
        <Field label="E-mail" name="email" type="email" />
        <Field label="Senha" name="senha" type="password" toggleSenha />
        <button
          disabled={loading}
          className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">
          {loading ? "Entrando..." : "Entrar"}
        </button>

        <div className="flex justify-between text-sm">
          <Link className="text-[var(--green-text)] hover:underline" href="/recuperar-senha/">
            Esqueci minha senha
          </Link>
          <Link className="font-semibold text-[var(--ink-soft)] hover:underline" href="/cadastro/">
            Criar conta
          </Link>
        </div>
      </form>
      {bloqueio && <AvisoAcessoModal tipo="bloqueado" />}
    </AuthShell>
  )
}

// O `useSearchParams()` da página exige um Suspense boundary para o
// `next build` com `output: 'export'` conseguir pré-renderizar a
// página estática (o `?cadastro=ok` vem por query string, sem valor
// em build) — mesmo padrão da tela de confirmar e-mail.
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
