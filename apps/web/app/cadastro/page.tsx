'use client'

import { useState } from "react";
import Link from "next/link";
import { AuthShell, FormMessage } from "../../components/auth-shell";
import { Field } from "../../components/auth-forms";
import { apiRequest } from "../../lib/api";
import { avaliarSenhaNova, mensagemSenhaFraca, SENHA_REGRA_TEXTO } from "@salgaapp/shared";
import {
  useRedirecionarSeLogado,
  VerificandoSessao,
} from "../../components/redirecionar-se-logado";

export default function RegisterPage() {
  // Mesmo comportamento do login: quem já está logado vai direto para
  // o dashboard, sem ver o formulário de cadastro (criar outra conta
  // logado só geraria confusão). Sem sessão, o formulário aparece.
  const verificandoSessao = useRedirecionarSeLogado();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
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
      // Sem sessão até confirmar o e-mail (ver docs/decisoes.md):
      // ao terminar o cadastro, vai direto para o login, que mostra
      // o aviso de confirmar o e-mail pelo link enviado
      // (`?cadastro=ok`). Não loga automaticamente. A resposta da API
      // é genérica (segurança A2: não revela se o e-mail já tinha
      // conta), e o aviso no login também é condicional: quem já
      // tinha conta é avisado no próprio e-mail e pode entrar ou
      // recuperar a senha.
      window.location.href = "/login/?cadastro=ok";
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar sua conta.");
    } finally {
      setLoading(false);
    }
  }

  if (verificandoSessao) {
    return (
      <AuthShell title="Crie sua conta" description="15 dias grátis, com tudo incluído e sem pedir cartão.">
        <VerificandoSessao />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Crie sua conta" description="15 dias grátis, com tudo incluído e sem pedir cartão.">
      <form
        onSubmit={submit}
        className="space-y-5"
      >
        <FormMessage message={error} error />
        <Field label="Nome completo" name="nome" />
        <Field label="E-mail profissional" name="email" type="email" />
        <Field label="Senha (mínimo de 8 caracteres)" name="senha" type="password" toggleSenha />
        <p className="-mt-3 text-[11px] leading-4 text-[var(--muted)]">{SENHA_REGRA_TEXTO}</p>
        <Field label="Confirme a senha" name="confirmarSenha" type="password" toggleSenha />
        <button disabled={loading} className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
          {loading ? "Criando..." : "Criar conta"}
        </button>
        <p className="text-center text-[11px] leading-4 text-[var(--muted)]">
          Ao criar a conta, você poderá ler e aceitar os{" "}
          <Link className="font-semibold text-[var(--green-text)] hover:underline" href="/termos/">
            termos e a privacidade
          </Link>{" "}
          no primeiro acesso.
        </p>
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