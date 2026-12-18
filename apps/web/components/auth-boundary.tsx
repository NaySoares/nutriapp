"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  meResponseSchema,
  termosStatusResponseSchema,
  tourStatusResponseSchema,
  type MeResponse,
} from "@salgaapp/shared";
import { ApiError, apiRequest, setSessionExpiredHandler } from "../lib/api";
import { useAuthStore } from "../stores/auth-store";
import { AvisoAcessoModal } from "./acesso-modal";
import { TrocaSenhaObrigatoriaModal } from "./troca-senha-obrigatoria-modal";
import { ConsentimentoModal } from "./consentimento-modal";
import { TourOnboarding } from "./tour-onboarding";

/** Resposta 403 USUARIO_BLOQUEADO (sem sessão e sem o motivo). */
function ehBloqueio(reason: unknown): boolean {
  if (!(reason instanceof ApiError) || reason.status !== 403) return false;
  const payload = reason.payload as { codigo?: unknown } | undefined;
  return payload?.codigo === "USUARIO_BLOQUEADO";
}

export function AuthBoundary({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // Modal de acesso (ver docs/decisoes.md): assinatura cancelada avisa
  // e leva para a aba Plano; conta bloqueada só sai para a página
  // pública. O /me é lido a cada carregamento do app logado, então o
  // bloqueio vale mesmo com uma sessão que ainda parecia válida.
  const [aviso, setAviso] = useState<
    | { tipo: "sem-assinatura" }
    | { tipo: "somente-leitura" }
    | { tipo: "bloqueado" }
    | null
  >(null);
  // Troca obrigatória de senha (ver docs/decisoes.md): o admin resetou
  // a senha para a senha padrão e o usuário precisa criar uma senha
  // própria antes de usar o sistema. O modal não fecha sem a troca.
  const [trocaObrigatoria, setTrocaObrigatoria] = useState(false);
  // Consentimento LGPD (ver docs/decisoes.md): sem o aceite da
  // versão vigente do termo, o modal obrigatório aparece ao entrar
  // (primeiro login e cada versão nova) e a API recusa o uso até
  // consentir — ESC/Sair desloga, não libera.
  const [consentimentoPendente, setConsentimentoPendente] = useState<
    string | null
  >(null);
  // Tour de boas-vindas (ver docs/decisoes.md): passeio curto no
  // primeiro login, só DEPOIS do consentimento dos termos — por isso
  // a consulta espera o estado do consentimento e da sessão. Quem
  // está somente-leitura, bloqueado ou com troca de senha obrigatória
  // não recebe o tour agora (não trava quem precisa assinar/trocar a
  // senha); como nada é gravado, ele é oferecido quando liberar.
  // Administrador e persona não recebem o automático (o servidor
  // decide em `mostrarAutomaticamente`; a consulta é skipPersona,
  // então o estado é sempre o do dono da sessão).
  const [consentimentoVerificado, setConsentimentoVerificado] =
    useState(false);
  const [sessaoVerificada, setSessaoVerificada] = useState(
    () => useAuthStore.getState().user !== null,
  );
  const [tourBloqueado, setTourBloqueado] = useState(false);
  const [tourConsultado, setTourConsultado] = useState(false);
  const [tourAberto, setTourAberto] = useState(false);

  useEffect(() => {
    let ignore = false;
    apiRequest("/me/termos", {
      schema: termosStatusResponseSchema,
      skipPersona: true,
    })
      .then((status) => {
        if (ignore) return;
        setConsentimentoVerificado(true);
        if (status.consentimentoPendente) {
          setConsentimentoPendente(status.versaoAtual);
        }
      })
      .catch(() => {
        // Sem sessão ou falha de rede: o fluxo de sessão expirada já
        // cuida do resto; não mostrar o modal sem confirmação da API.
      });
    return () => {
      ignore = true;
    };
  }, []);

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
        setSessaoVerificada(true);
        if (
          acesso.somenteLeitura ||
          acesso.deveTrocarSenha ||
          acesso.bloqueado
        ) {
          setTourBloqueado(true);
        }
        if (acesso.somenteLeitura) {
          // Conta restaurada sem assinatura vigente (decisão de
          // 2026-12-15): ao entrar, vai para a área de assinaturas;
          // o restante fica somente para conferência (a API recusa
          // mutações). Não redireciona quem já está nas configurações.
          setAviso({ tipo: "somente-leitura" });
          if (!pathname?.startsWith("/app/configuracoes")) {
            router.replace("/app/configuracoes?aba=Plano");
          }
        } else if (acesso.assinaturaCancelada) {
          setAviso({ tipo: "sem-assinatura" });
        }
        if (acesso.deveTrocarSenha) {
          setTrocaObrigatoria(true);
        }
      })
      .catch((reason) => {
        if (ignore) return;
        if (ehBloqueio(reason)) {
          setAviso({ tipo: "bloqueado" });
          setTourBloqueado(true);
          setSessaoVerificada(true);
          return;
        }
        // Sem usuário (ex.: sessão expirada), o interceptor de 401 já
        // redireciona para /login; uma falha de rede não desloga ninguém.
      });
    return () => {
      ignore = true;
    };
  }, [pathname, router]);

  useEffect(() => {
    if (
      tourConsultado ||
      !consentimentoVerificado ||
      consentimentoPendente !== null ||
      !sessaoVerificada ||
      tourBloqueado ||
      aviso !== null ||
      trocaObrigatoria
    ) {
      return;
    }
    setTourConsultado(true);
    let ignore = false;
    apiRequest("/me/tour", {
      schema: tourStatusResponseSchema,
      skipPersona: true,
    })
      .then((status) => {
        if (!ignore && status.mostrarAutomaticamente) {
          setTourAberto(true);
        }
      })
      .catch(() => {
        // Sem confirmação da API não mostra o tour; na próxima
        // entrada a consulta roda de novo.
      });
    return () => {
      ignore = true;
    };
  }, [
    tourConsultado,
    consentimentoVerificado,
    consentimentoPendente,
    sessaoVerificada,
    tourBloqueado,
    aviso,
    trocaObrigatoria,
  ]);

  return (
    <>
      {children}
      {aviso?.tipo === "sem-assinatura" && (
        <AvisoAcessoModal
          tipo="sem-assinatura"
          onFechar={() => setAviso(null)}
        />
      )}
      {aviso?.tipo === "somente-leitura" && (
        <AvisoAcessoModal
          tipo="somente-leitura"
          onFechar={() => setAviso(null)}
        />
      )}
      {aviso?.tipo === "bloqueado" && <AvisoAcessoModal tipo="bloqueado" />}
      {trocaObrigatoria && (
        <TrocaSenhaObrigatoriaModal
          onConcluido={() => setTrocaObrigatoria(false)}
        />
      )}
      {consentimentoPendente !== null && (
        <ConsentimentoModal
          versaoAtual={consentimentoPendente}
          onConsentido={() => setConsentimentoPendente(null)}
        />
      )}
      {tourAberto && (
        <TourOnboarding onFechar={() => setTourAberto(false)} />
      )}
    </>
  );
}
