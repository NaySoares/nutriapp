import type { FastifyReply, FastifyRequest } from "fastify";
import { TERMO_VERSAO_ATUAL } from "@salgaapp/shared";
import type { LgpdRepository } from "../repositories/lgpdRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";

/**
 * Guard do consentimento LGPD (ver docs/decisoes.md): sem o aceite
 * da versão vigente do termo, o sistema não é usado — a API recusa
 * as rotas privadas e de admin com 403 `CONSENTIMENTO_PENDENTE`.
 * Restam liberadas só as rotas para resolver a pendência ou sair:
 * ler o próprio perfil/termos, consentir, trocar a senha (troca
 * obrigatória do reset do admin pode cair junto) e os pedidos de
 * direitos. Logout é rota pública e continua possível — é o "Sair"
 * do modal.
 *
 * O dono considerado é o da sessão, nunca o alvo da persona:
 * consentir é ato de identidade, o admin não consente pelo alvo
 * (as rotas de consentimento/pedidos são bloqueadas em persona no
 * controller). Sessão inválida/expirada não é assunto deste guard:
 * quem recusa é o authenticate/serviços, como antes.
 */
const ROTAS_LIBERADAS = [
  "/me",
  "/me/termos",
  "/me/consentimento",
  "/me/pedidos-lgpd",
  "/me/password",
];

export function createConsentimentoGuard({
  sessions,
  lgpd,
}: {
  sessions: SessionRepository;
  lgpd: Pick<LgpdRepository, "findConsentimento">;
}) {
  return async function consentimentoGuard(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    const path = (request.url.split("?")[0] ?? "").replace(
      /^\/api(?=\/)/,
      "",
    );
    if (ROTAS_LIBERADAS.includes(path)) return;
    if (!request.authSession) return;

    const donoId = await sessions.findSessionOwner(request.authSession);
    if (!donoId) return;

    const aceite = await lgpd.findConsentimento(donoId, TERMO_VERSAO_ATUAL);
    if (aceite) return;

    return reply.status(403).send({
      codigo: "CONSENTIMENTO_PENDENTE",
      mensagem:
        "Para usar o SalgaApp, leia e aceite os termos de uso e privacidade exibidos ao entrar.",
    });
  };
}
