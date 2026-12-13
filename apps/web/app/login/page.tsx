'use client'

import Link from "next/link";
import { useState } from "react";
import { loginResponseSchema } from "@salgaapp/shared";
import { Field } from "../../components/auth-forms";
import { ApiError, apiRequest } from "../../lib/api";
import { AuthShell, FormMessage } from "../../components/auth-shell";
import { AvisoAcessoModal } from "../../components/acesso-modal";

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

export default function LoginPage() {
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

  return (
    <AuthShell title="Bem-vindo de volta" description="Entre para acessar seu espaço de atendimento.">
      <form onSubmit={submit} className="space-y-5">
        <FormMessage message={error} error />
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
