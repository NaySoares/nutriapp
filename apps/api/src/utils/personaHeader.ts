import type { FastifyReply, FastifyRequest } from "fastify";
import { PERSONA_HEADER } from "@salgaapp/shared";

/**
 * O id do nutricionista-alvo do modo persona, quando o cliente envia o
 * header `X-Persona-Nutricionista` (ver docs/decisoes.md). Sem header não
 * há persona; a validação (admin + alvo existente) é do service.
 */
export function personaAlvoId(request: FastifyRequest): string | null {
  const header = request.headers[PERSONA_HEADER];
  if (typeof header === "string") return header;
  if (Array.isArray(header)) return header[0] ?? null;
  return null;
}

/**
 * Ações bloqueadas em modo persona (troca de senha, logo, checkout e
 * portal de assinatura): o admin nunca age sobre a identidade ou o
 * dinheiro do nutricionista-alvo — ver docs/decisoes.md. Responde 403 e
 * devolve true quando bloqueou; o controller não prossegue.
 */
export function bloquearEmPersona(
  request: FastifyRequest,
  reply: FastifyReply,
): boolean {
  if (!personaAlvoId(request)) return false;
  void reply.status(403).send({
    codigo: "ACAO_BLOQUEADA_EM_PERSONA",
    mensagem:
      "Esta ação não está disponível em modo persona: ela altera a identidade ou a assinatura do nutricionista.",
  });
  return true;
}
