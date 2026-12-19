import type { PacienteAppPerfilResponse } from "@salgaapp/shared";
import type { EstadoAcesso } from "./autenticacao";

/**
 * Qual tela mostrar, a partir do estado de acesso:
 * carregando → login → (encerrado | trocar senha → consentimento →
 * início). O encerramento vem antes das pendências do primeiro
 * acesso: não se pede troca de senha nem aceite de um atendimento
 * que terminou — mostra-se o aviso e o resgate.
 */
export type TelaAtual =
  | "carregando"
  | "login"
  | "encerrado"
  | "trocar-senha"
  | "consentimento"
  | "inicio";

export function decidirTela(estado: EstadoAcesso): TelaAtual {
  if (estado.tipo === "carregando") return "carregando";
  if (estado.tipo === "deslogado") return "login";
  return decidirTelaLogado(estado.perfil);
}

export function decidirTelaLogado(
  perfil: PacienteAppPerfilResponse,
): Exclude<TelaAtual, "carregando" | "login"> {
  if (perfil.atendimento.estado === "encerrado") return "encerrado";
  if (perfil.pendencias.deveTrocarSenha) return "trocar-senha";
  if (perfil.pendencias.consentimentoPendente) return "consentimento";
  return "inicio";
}
