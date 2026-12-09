"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@salgaapp/shared";
import { apiRequest, setSessionExpiredHandler } from "../lib/api";
import { useAuthStore } from "../stores/auth-store";

export function AuthBoundary({ children }: { children: React.ReactNode }) {
  const router = useRouter();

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
    apiRequest<{ nutricionista: User }>("/me")
      .then(({ nutricionista }) => {
        if (!ignore) useAuthStore.getState().setUser(nutricionista);
      })
      .catch(() => {
        // Sem usuário (ex.: sessão expirada), o interceptor de 401 já
        // redireciona para /login; uma falha de rede não desloga ninguém.
      });
    return () => {
      ignore = true;
    };
  }, []);

  return <>{children}</>;
}
