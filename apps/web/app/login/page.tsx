'use client'

import Link from "next/link";
import { useState } from "react";
import { loginResponseSchema } from "@salgaapp/shared";
import { Field } from "../../components/auth-forms";
import { ApiError, apiRequest } from "../../lib/api";
import { AuthShell, FormMessage } from "../../components/auth-shell";
import { AvisoAcessoModal } from "../../components/acesso-modal";

/** Motivo do bloqueio que veio numa resposta 403 USUARIO_BLOQUEADO. */
function bloqueioDaResposta(
  reason: unknown
): { motivo: string | null } | null {
  if (!(reason instanceof ApiError) || reason.status !== 403) return null;
  const payload = reason.payload as
    | { codigo?: unknown; motivo?: unknown }
    | undefined;
  if (payload?.codigo !== "USUARIO_BLOQUEADO") return null;
  return {
    motivo: typeof payload.motivo === "string" ? payload.motivo : null,
  };
}

export default function LoginPage() {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Conta bloqueada (ver docs/decisoes.md): o login não cria sessão e
  // o modal mostra o motivo, com saída para a página inicial pública.
  // Assinatura cancelada não trava o login: o modal aparece ao chegar
  // no dashboard, pelo AuthBoundary (GET /me).
  const [bloqueio, setBloqueio] = useState<{ motivo: string | null } | null>(
    null
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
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
      const bloqueio = bloqueioDaResposta(reason);
      if (bloqueio) {
        setBloqueio(bloqueio);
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
        <Field label="E-mail" name="email" type="email" />
        <Field label="Senha" name="senha" type="password" />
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
      {bloqueio && (
        <AvisoAcessoModal tipo="bloqueado" motivo={bloqueio.motivo} />
      )}
    </AuthShell>
  )
}
