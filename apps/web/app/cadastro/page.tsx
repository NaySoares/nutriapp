'use client'

import { useState } from "react";
import Link from "next/link";
import { AuthShell, FormMessage } from "../../components/auth-shell";
import { Field } from "../../components/auth-forms";
import { apiRequest } from "../../lib/api";
import { avaliarSenhaNova, mensagemSenhaFraca, SENHA_REGRA_TEXTO } from "@salgaapp/shared";

export default function RegisterPage() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    const form = new FormData(event.currentTarget);
    const senha = String(form.get("senha") ?? "");
    const confirmarSenha = String(form.get("confirmarSenha") ?? "");
    const motivoSenha = avaliarSenhaNova(senha);
    if (motivoSenha) {
      setError(mensagemSenhaFraca(motivoSenha));
      setLoading(false);
      return;
    }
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
      // Sem sessão até confirmar o e-mail (ver docs/decisoes.md): não
      // há redirect para dentro — o usuário confirma pelo link e
      // depois entra pela tela de login. A resposta da API é genérica
      // (segurança A2: não revela se o e-mail já tinha conta), então a
      // mensagem também é: quem já tinha conta é avisado no próprio
      // e-mail e pode entrar ou recuperar a senha.
      setMessage("Se o e-mail ainda não tiver conta, enviaremos um link de confirmação para ele — confirme antes de entrar. Se já tiver conta, avisaremos o dono do e-mail: tente entrar ou recuperar a senha.");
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
        <FormMessage message={message} />
        <Field label="Nome completo" name="nome" />
        <Field label="E-mail profissional" name="email" type="email" />
        <Field label="Senha (mínimo de 12 caracteres)" name="senha" type="password" toggleSenha />
        <p className="-mt-3 text-[11px] leading-4 text-[var(--muted)]">{SENHA_REGRA_TEXTO}</p>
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
        {message && (
          <p className="text-center text-sm">
            <Link className="font-semibold text-[var(--green-text)] hover:underline" href="/login/">
              Ir para o login
            </Link>
          </p>
        )}
      </form>
    </AuthShell>
  );
}