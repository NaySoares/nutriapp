'use client'

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormMessage } from "../../components/auth-shell";
import { AuthShell } from "../../components/auth-shell";
import { apiRequest } from "../../lib/api";
import { EMAIL_SUPORTE } from "../../lib/email-suporte";

function CancelEmailChangePageContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<"carregando" | "ok" | "erro">("carregando");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setStatus("erro");
      setError("Link inválido: falta o token de cancelamento.");
      return;
    }
    let cancelado = false;
    apiRequest<{ email: string }>("/me/email/cancel", {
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
    <AuthShell title="Não fui eu — cancelar troca de e-mail" description="Estamos cancelando a troca do e-mail da sua conta e voltando o endereço anterior.">
      {status === "carregando" && (
        <p className="text-sm text-[var(--muted)]">Cancelando...</p>
      )}
      {status === "ok" && (
        <div className="space-y-5">
          <FormMessage message={`Troca cancelada. O e-mail da sua conta voltou a ser ${email}. Todas as sessões foram encerradas — entre de novo com esse e-mail e a sua senha.`} />
          <p className="text-center text-sm">
            <Link className="text-[var(--green-text)] hover:underline" href="/login/">Ir para o login</Link>
          </p>
        </div>
      )}
      {status === "erro" && (
        <div className="space-y-5">
          <FormMessage message={error} error />
          <p className="text-sm text-[var(--muted)]">
            O link de cancelamento vale por 24 horas a partir da troca e só
            pode ser usado uma vez. Se ele expirou, fale com o suporte:
            {EMAIL_SUPORTE}.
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
// padrão da tela de confirmação da troca.
export default function CancelEmailChangePage() {
  return (
    <Suspense>
      <CancelEmailChangePageContent />
    </Suspense>
  );
}
