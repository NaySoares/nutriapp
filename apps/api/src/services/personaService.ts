import { z } from "zod";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";

// Resolução do modo persona (ver docs/decisoes.md): o cliente envia o
// alvo no header `X-Persona-Nutricionista` das requisições de agenda e a
// API revalida tudo a cada requisição — não existe sessão de persona no
// servidor. Sem header, o contexto é o normal (o dono da sessão).
// Com header, quem chama precisa ser ADMINISTRADOR e o alvo precisa ser
// um nutricionista existente, diferente de quem chama.

export type PersonaTarget = {
  id: string;
  nome: string;
  email: string;
};

export type PersonaContext =
  | { modo: "normal"; ownerId: string }
  | { modo: "persona"; adminId: string; alvo: PersonaTarget };

export type PersonaResolution =
  | { success: true; context: PersonaContext }
  | { success: false; reason: "UNAUTHORIZED" | "PERSONA_INVALIDA" };

type PersonaResolverDependencies = {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
};

const uuidSchema = z.string().uuid();

export async function resolvePersonaContext(
  { sessions, nutritionists }: PersonaResolverDependencies,
  sessionId: string,
  alvoId: string | null | undefined
): Promise<PersonaResolution> {
  const ownerId = await sessions.findSessionOwner(sessionId);
  if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

  // Sem header, não há persona: o dono da sessão é o dono dos dados.
  if (!alvoId) return { success: true, context: { modo: "normal", ownerId } };

  // Header presente mas inválido (não é UUID, alvo inexistente, alvo é
  // outro admin ou é o próprio chamador): falha explícita, sem cair de
  // volta para o modo normal — um fallback silencioso esconderia uma
  // persona quebrada e faria o admin ver os próprios dados achando que
  // via os do nutricionista.
  if (!uuidSchema.safeParse(alvoId).success) {
    return { success: false, reason: "PERSONA_INVALIDA" };
  }

  const [chamador, alvo] = await Promise.all([
    nutritionists.findProfile(ownerId),
    nutritionists.findProfile(alvoId),
  ]);

  if (
    !chamador ||
    chamador.papel !== "ADMINISTRADOR" ||
    !alvo ||
    alvo.papel !== "NUTRICIONISTA" ||
    alvo.id === ownerId
  ) {
    return { success: false, reason: "PERSONA_INVALIDA" };
  }

  return {
    success: true,
    context: { modo: "persona", adminId: ownerId, alvo },
  };
}
