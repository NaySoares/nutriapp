import type { FastifyReply, FastifyRequest } from "fastify";
import { requireSession } from "./authenticate.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";

// Guarda de administrador: roda depois do `authenticate` (que já garante
// uma sessão válida e preenche `request.authSession`). Resolve o dono da
// sessão e só deixa passar quem tem papel ADMINISTRADOR; qualquer outro
// recebe 403 com codigo ACESSO_NEGADO — a proteção é no backend, não só
// na sidebar do web.
export function createRequireAdmin({
  sessions,
  nutritionists,
}: {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
}) {
  return async function requireAdmin(
    request: FastifyRequest,
    reply: FastifyReply
  ) {
    const sessionId = requireSession(request);
    const nutritionistId = await sessions.findSessionOwner(sessionId);
    const profile = nutritionistId
      ? await nutritionists.findProfile(nutritionistId)
      : null;

    if (!profile || profile.papel !== "ADMINISTRADOR") {
      return reply.status(403).send({
        codigo: "ACESSO_NEGADO",
        mensagem: "Acesso restrito a administradores.",
      });
    }
  };
}
