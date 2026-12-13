'use client'

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthShell, FormMessage } from "../../components/auth-shell";
import { apiRequest } from "../../lib/api";

type Estado = "verificando" | "ok" | "erro";

function VerificarEmailPageContent() {
  const searchParams = useSearchParams();
  const token = searchParams?.get("token") ?? "";
  const [estado, setEstado] = useState<Estado>("verificando");

  useEffect(() => {
    if (!token) {
      setEstado("erro");
      return;
    }
    let ativo = true;
    apiRequest("/auth/verify-email", { method: "POST", data: { token } })
      .then(() => {
        if (ativo) setEstado("ok");
      })
      .catch(() => {
        if (ativo) setEstado("erro");
      });
    return () => {
      ativo = false;
    };
  }, [token]);

  return (
    <AuthShell title="Confirmação de e-mail" description="Estamos confirmando o e-mail da sua conta.">
      {estado === "verificando" && (
        <p role="status" className="text-sm text-[var(--muted)]">Confirmando seu e-mail...</p>
      )}
      {estado === "ok" && (
        <div className="space-y-5">
          <FormMessage message="E-mail confirmado. Você já pode entrar." />
          <p className="text-center text-sm">
            <Link className="font-semibold text-[var(--green-text)] hover:underline" href="/login/">
              Ir para o login
            </Link>
          </p>
        </div>
      )}
      {estado === "erro" && (
        <div className="space-y-5">
          <FormMessage message="O link de confirmação é inválido ou expirou." error />
          <p className="text-sm leading-6 text-[var(--muted)]">
            Entre com seu e-mail e senha na tela de login para pedir um novo link de confirmação.
          </p>
          <p className="text-center text-sm">
            <Link className="font-semibold text-[var(--green-text)] hover:underline" href="/login/">
              Ir para o login
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}

// O `useSearchParams()` da página exige um Suspense boundary para o
// `next build` com `output: 'export'` conseguir pré-renderizar a página
// estática (o token vem por query string, sem valor em build) — mesmo
// padrão da agenda e das configurações.
export default function VerificarEmailPage() {
  return (
    <Suspense>
      <VerificarEmailPageContent />
    </Suspense>
  );
}
