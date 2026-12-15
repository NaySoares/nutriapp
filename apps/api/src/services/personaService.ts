import { z } from "zod";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";

// Resolução do modo persona (ver docs/decisoes.md): o cliente envia o
// alvo no header `X-Persona-Nutricionista` das requisições espelhadas e a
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

export type PersonaOwner =
  | {
      success: true;
      /** Dono dos dados da requisição: o alvo em persona, o dono da sessão fora dela. */
      ownerId: string;
      /** Para quem vai a auditoria: o admin em persona, o dono fora dela. */
      auditId: string;
      emPersona: boolean;
      alvoNome: string | null;
    }
  | { success: false; reason: "UNAUTHORIZED" | "PERSONA_INVALIDA" };

type PersonaOwnerDependencies = {
  sessions: SessionRepository;
  // Opcional: sem ele não dá para validar a persona — um header de
  // persona é rejeitado com PERSONA_INVALIDA; o fluxo normal não
  // precisa dele (mesmo padrão do appointmentService).
  nutritionists?: NutritionistRepository;
};

/**
 * Resolve o dono dos dados de uma requisição no espelho do modo persona
 * (ver docs/decisoes.md): sem header, o dono é o da sessão; com header,
 * o alvo validado (admin + nutricionista existente, diferente dele).
 * Rejeição explícita — nunca cai de volta para o modo normal.
 */
export async function resolvePersonaOwner(
  { sessions, nutritionists }: PersonaOwnerDependencies,
  sessionId: string,
  personaAlvoId?: string | null,
): Promise<PersonaOwner> {
  if (!nutritionists) {
    if (personaAlvoId) {
      return { success: false, reason: "PERSONA_INVALIDA" };
    }
    const ownerId = await sessions.findSessionOwner(sessionId);
    if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
    return {
      success: true,
      ownerId,
      auditId: ownerId,
      emPersona: false,
      alvoNome: null,
    };
  }
  const resolved = await resolvePersonaContext(
    { sessions, nutritionists },
    sessionId,
    personaAlvoId,
  );
  if (!resolved.success) return resolved;
  const context = resolved.context;
  if (context.modo === "persona") {
    return {
      success: true,
      ownerId: context.alvo.id,
      auditId: context.adminId,
      emPersona: true,
      alvoNome: context.alvo.nome,
    };
  }
  return {
    success: true,
    ownerId: context.ownerId,
    auditId: context.ownerId,
    emPersona: false,
    alvoNome: null,
  };
}

/**
 * Sufixo da auditoria em modo persona: a alteração é registrada em nome
 * do admin, mas o detalhe guarda de quem são os dados alterados.
 */
export function comDetalhesPersona(
  dono: Extract<PersonaOwner, { success: true }>,
  detalhes: string,
): string {
  return dono.emPersona
    ? `${detalhes} — em modo persona, em nome de ${dono.alvoNome}`
    : detalhes;
}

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
    // Conta deletada não é alvo de persona: os dados ficam guardados
    // para a restauração pelo dono, não para navegação do admin.
    alvo.deletadoEm ||
    alvo.id === ownerId
  ) {
    return { success: false, reason: "PERSONA_INVALIDA" };
  }

  return {
    success: true,
    context: { modo: "persona", adminId: ownerId, alvo },
  };
}
