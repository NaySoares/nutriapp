'use client'

import { useState } from "react";
import Link from "next/link";
import { AuthShell, FormMessage } from "../../components/auth-shell";
import { Field } from "../../components/auth-forms";
import { apiRequest } from "../../lib/api";

export default function RegisterPage() {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    const form = new FormData(event.currentTarget);
    const senha = String(form.get("senha") ?? "");
    const confirmarSenha = String(form.get("confirmarSenha") ?? "");
    if (senha !== confirmarSenha) {
      setError("As senhas não coincidem. Confira e tente novamente.");
      setLoading(false);
      return;
    }
    // A confirmação é só validação no front: não vai para a API
    // (o registerSchema só aceita email/senha/nome).
    const data = { nome: String(form.get("nome") ?? ""), email: String(form.get("email") ?? ""), senha };

    try {
      await apiRequest("/auth/register", { method: "POST", data });
      // Sem sessão até confirmar o e-mail (ver docs/decisoes.md):
      // ao terminar o cadastro, vai direto para o login, que mostra
      // o aviso de confirmar o e-mail pelo link enviado
      // (`?cadastro=ok`). Não loga automaticamente.
      window.location.href = "/login/?cadastro=ok";
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar sua conta.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Crie sua conta" description="Comece a organizar seu atendimento nutricional.">
      <form
        onSubmit={submit}
        className="space-y-5"
      >
        <FormMessage message={error} error />
        <Field label="Nome completo" name="nome" />
        <Field label="E-mail profissional" name="email" type="email" />
        <Field label="Senha (mínimo de 12 caracteres)" name="senha" type="password" toggleSenha />
        <Field label="Confirme a senha" name="confirmarSenha" type="password" toggleSenha />
        <button disabled={loading} className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
          {loading ? "Criando..." : "Criar conta"}
        </button>
        <p className="text-center text-sm text-[var(--muted)]">
          Já possui uma conta?
          <Link className="font-semibold text-[var(--green-text)] hover:underline" href="/login/">
            Entrar
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}