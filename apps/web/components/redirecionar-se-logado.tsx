"use client";

import { useEffect, useState } from "react";
import { meResponseSchema, type MeResponse } from "@salgaapp/shared";
import { apiRequest } from "../lib/api";

/**
 * Quem já está logado não precisa ver o formulário de login (nem o de
 * cadastro): ao abrir a tela, a sessão é conferida do mesmo jeito que
 * o AuthBoundary confere na área logada (GET /me com skipPersona — a
 * identidade de quem está logado, nunca o alvo do modo persona) e, se
 * houver sessão válida, a pessoa vai direto para o dashboard.
 *
 * Sem loop: a conferência roda uma única vez por abertura da tela.
 * Sessão expirada (401 depois da tentativa de renovação do cliente de
 * API), conta deletada (sessões revogadas, também 401), conta
 * bloqueada (403) ou falha de rede apenas liberam o formulário — nada
 * aqui manda a pessoa de volta para o login, então não há vai-e-vem
 * com o AuthBoundary. Assinatura cancelada/somente-leitura não trava:
 * o /me responde, o dashboard abre e o AuthBoundary mostra o aviso de
 * sempre.
 *
 * `ativo=false` desliga a conferência (ex.: login vindo da exclusão
 * da conta, `?conta=deletada`, onde a mensagem precisa ser lida e
 * ninguém deve ser mandado de volta para dentro).
 *
 * Retorna `true` enquanto a conferência não terminou: a tela mostra o
 * carregamento neutro (VerificandoSessao) em vez de piscar o
 * formulário para quem já está logado. No redirecionamento continua
 * `true`, para o formulário não aparecer no caminho.
 */
export function useRedirecionarSeLogado(ativo = true): boolean {
  const [verificando, setVerificando] = useState(ativo);

  useEffect(() => {
    if (!ativo) {
      setVerificando(false);
      return;
    }
    let ignore = false;
    apiRequest<MeResponse>("/me", { schema: meResponseSchema, skipPersona: true })
      .then(() => {
        if (ignore) return;
        // replace (não href): o login sai do histórico, então o botão
        // voltar não cai de novo no login e não rebate para o
        // dashboard. Mesmo destino do login com sucesso.
        window.location.replace("/app/dashboard/");
      })
      .catch(() => {
        // Sem sessão válida (expirada, conta deletada/bloqueada) ou
        // sem rede: mostra o formulário e a pessoa entra normalmente.
        if (!ignore) setVerificando(false);
      });
    return () => {
      ignore = true;
    };
  }, [ativo]);

  return verificando;
}

/**
 * Carregamento neutro enquanto a sessão é conferida, dentro do mesmo
 * AuthShell do formulário (sem salto de layout). Texto na escala do
 * site (11/12/13px, ver globals.css).
 */
export function VerificandoSessao() {
  return (
    <p role="status" className="text-[13px] leading-6 text-[var(--muted)]">
      Verificando sua sessão…
    </p>
  );
}
