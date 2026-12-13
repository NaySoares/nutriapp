'use client'

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormMessage } from "../../components/auth-shell";
import { AuthShell } from "../../components/auth-shell";
import { apiRequest } from "../../lib/api";

function ConfirmEmailPageContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<"carregando" | "ok" | "erro">("carregando");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setStatus("erro");
      setError("Link inválido: falta o token de confirmação.");
      return;
    }
    let cancelado = false;
    apiRequest<{ email: string }>("/me/email/confirm", {
      method: "POST",
      data: { token },
    })
      .then((response) => {
        if (cancelado) return;
        setEmail(response.email);
        setStatus("ok");
      })
      .catch((reason) => {
        if (cancelado) return;
        setError(
          reason instanceof Error
            ? reason.message
            : "Link inválido ou expirado.",
        );
        setStatus("erro");
      });
    return () => {
      cancelado = true;
    };
  }, [token]);

  return (
    <AuthShell title="Confirme seu novo e-mail" description="Estamos confirmando a troca do e-mail da sua conta.">
      {status === "carregando" && (
        <p className="text-sm text-[var(--muted)]">Confirmando...</p>
      )}
      {status === "ok" && (
        <div className="space-y-5">
          <FormMessage message={`E-mail trocado para ${email}. Todas as sessões foram encerradas — entre de novo com o novo e-mail e a sua senha.`} />
          <p className="text-center text-sm">
            <Link className="text-[var(--green-text)] hover:underline" href="/login/">Ir para o login</Link>
          </p>
        </div>
      )}
      {status === "erro" && (
        <div className="space-y-5">
          <FormMessage message={error} error />
          <p className="text-sm text-[var(--muted)]">
            O link expira em 1 hora e só pode ser usado uma vez. Se ele
            expirou, peça uma nova troca em Configurações → Conta.
          </p>
          <p className="text-center text-sm">
            <Link className="text-[var(--green-text)] hover:underline" href="/login/">Ir para o login</Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}

// O `useSearchParams()` da página exige um Suspense boundary para o
// `next build` com `output: 'export'` conseguir pré-renderizar a página
// estática (o token vem por query string, sem valor em build) — mesmo
// padrão da tela de configurações.
export default function ConfirmEmailPage() {
  return (
    <Suspense>
      <ConfirmEmailPageContent />
    </Suspense>
  );
}
