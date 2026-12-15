'use client'

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormMessage } from "../../components/auth-shell";
import { Field } from "../../components/auth-forms";
import { AuthShell } from "../../components/auth-shell";
import { apiRequest } from "../../lib/api";
import { avaliarSenhaNova, mensagemSenhaFraca, SENHA_REGRA_TEXTO } from "@salgaapp/shared";

/** Segundos até o redirect automático para o login após o sucesso. */
const SEGUNDOS_REDIRECT = 5;

function ResetPasswordForm() {
  // O token vem só na URL do link enviado por e-mail
  // (${APP_URL}/redefinir-senha?token=...) — não há campo de token na tela.
  const token = useSearchParams()?.get("token") ?? "";
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [segundos, setSegundos] = useState(SEGUNDOS_REDIRECT);
  const sucesso = message !== "";

  useEffect(() => {
    if (!sucesso) return;
    if (segundos <= 0) {
      window.location.href = "/login/";
      return;
    }
    const timer = setTimeout(() => setSegundos((atual) => atual - 1), 1000);
    return () => clearTimeout(timer);
  }, [sucesso, segundos]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    // Valida a regra ANTES de travar o botão: com o setLoading(true)
    // antes, o return da senha fraca deixava o botão em "Salvando..."
    // desabilitado para sempre (o finally só cobre a chamada à API),
    // sem como corrigir a senha. Mesmo padrão das outras telas de
    // definição de senha (cadastro, configurações, restaurar conta).
    const novaSenha = String(new FormData(event.currentTarget).get("novaSenha") ?? "");
    const motivoSenha = avaliarSenhaNova(novaSenha);
    if (motivoSenha) {
      setError(mensagemSenhaFraca(motivoSenha, "A nova senha"));
      return;
    }
    setLoading(true);
    try {
      await apiRequest("/auth/reset-password", {
        method: "POST",
        data: { token, novaSenha },
      });
      setMessage("Senha redefinida. Você já pode entrar.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Link inválido ou expirado.");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <>
        <FormMessage message="Link inválido ou expirado." error />
        <p className="text-center text-sm text-[var(--muted)]">
          Este link não tem um token válido. Solicite um novo link de redefinição de senha.
        </p>
        <p className="mt-5 text-center text-sm">
          <Link className="font-semibold text-[var(--green-text)] hover:underline" href="/recuperar-senha/">Solicitar novo link</Link>
        </p>
      </>
    );
  }

  if (sucesso) {
    return (
      <>
        <FormMessage message={message} />
        <button
          onClick={() => { window.location.href = "/login/"; }}
          className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700"
        >
          {`Indo para o login em ${segundos}s…`}
        </button>
        <p className="text-center text-sm">
          <Link className="text-[var(--green-text)] hover:underline" href="/login/">Ir para o login agora</Link>
        </p>
      </>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <FormMessage message={error} error />
      <Field label="Nova senha (mínimo de 8 caracteres)" name="novaSenha" type="password" toggleSenha />
      <p className="-mt-3 text-[11px] leading-4 text-[var(--muted)]">{SENHA_REGRA_TEXTO}</p>
      <button disabled={loading} className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
          {loading ? "Salvando..." : "Redefinir senha"}
      </button>
      <p className="text-center text-sm">
        <Link className="text-[var(--green-text)] hover:underline" href="/login/">Ir para o login</Link>
      </p>
    </form>
  );
}

// O `useSearchParams()` da página exige um Suspense boundary para o
// `next build` com `output: 'export'` conseguir pré-renderizar a página
// estática (o token vem por query string, sem valor em build) — mesmo
// padrão da ficha do paciente e das configurações.
export default function ResetPasswordPage() {
  return (
    <AuthShell title="Redefina sua senha" description="Escolha uma nova senha para sua conta.">
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
