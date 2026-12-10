"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { meResponseSchema, type MeResponse } from "@salgaapp/shared";
import { ApiError, apiRequest, setSessionExpiredHandler } from "../lib/api";
import { useAuthStore } from "../stores/auth-store";
import { AvisoAcessoModal } from "./acesso-modal";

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

export function AuthBoundary({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  // Modal de acesso (ver docs/decisoes.md): assinatura cancelada avisa
  // e leva para a aba Plano; conta bloqueada só sai para a página
  // pública. O /me é lido a cada carregamento do app logado, então o
  // bloqueio vale mesmo com uma sessão que ainda parecia válida.
  const [aviso, setAviso] = useState<
    | { tipo: "sem-assinatura" }
    | { tipo: "bloqueado"; motivo: string | null }
    | null
  >(null);

  useEffect(() => {
    setSessionExpiredHandler(() => router.replace("/login"));
    return () => setSessionExpiredHandler(() => {});
  }, [router]);

  // O usuário logado vive só na memória (zustand, sem persistência) e o
  // login não o grava: cada página que precisava dele buscava GET /me por
  // conta própria. Financeiro e Relatórios nunca buscavam — só pediam /me
  // ao gerar um PDF — então, ao recarregar nelas, a sidebar não tinha de
  // onde tirar o nome e o card do usuário sumia (o login em si estava
  // intacto: o cookie httpOnly continuava válido e as telas carregavam).
  // Centralizar a reposição aqui, no layout de /app, repõe o usuário em
  // todas as telas após o reload; as buscas de /me das páginas continuam
  // existindo e passam a ser só redundantes, não a única fonte.
  useEffect(() => {
    if (useAuthStore.getState().user) return;
    let ignore = false;
    apiRequest<MeResponse>("/me", { schema: meResponseSchema, skipPersona: true })
      .then(({ nutricionista, acesso }) => {
        if (ignore) return;
        useAuthStore.getState().setUser(nutricionista);
        if (acesso.assinaturaCancelada) {
          setAviso({ tipo: "sem-assinatura" });
        }
      })
      .catch((reason) => {
        if (ignore) return;
        const bloqueio = bloqueioDaResposta(reason);
        if (bloqueio) {
          setAviso({ tipo: "bloqueado", motivo: bloqueio.motivo });
          return;
        }
        // Sem usuário (ex.: sessão expirada), o interceptor de 401 já
        // redireciona para /login; uma falha de rede não desloga ninguém.
      });
    return () => {
      ignore = true;
    };
  }, []);

  return (
    <>
      {children}
      {aviso?.tipo === "sem-assinatura" && (
        <AvisoAcessoModal
          tipo="sem-assinatura"
          onFechar={() => setAviso(null)}
        />
      )}
      {aviso?.tipo === "bloqueado" && (
        <AvisoAcessoModal tipo="bloqueado" motivo={aviso.motivo} />
      )}
    </>
  );
}
