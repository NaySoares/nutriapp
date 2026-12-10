import { personaResponseSchema, type PersonaAlvo } from "@salgaapp/shared";
import { apiRequest } from "./api";
import { usePersonaStore } from "../stores/persona-store";

/**
 * Entra no modo persona: a API valida o alvo (admin + nutricionista
 * existente, ver docs/decisoes.md) e registra PERSONA_INICIADA; só
 * depois o alvo é guardado localmente. Se a API rejeitar, nada muda.
 */
export async function iniciarPersona(alvo: PersonaAlvo): Promise<void> {
  const response = await apiRequest("/admin/persona", {
    method: "POST",
    data: { nutricionistaId: alvo.nutricionistaId },
    schema: personaResponseSchema,
  });
  usePersonaStore.getState().iniciar(response.persona);
}

/**
 * Sai do modo persona: a API registra PERSONA_ENCERRADA e o alvo local
 * é limpo em seguida. Se a API falhar, o estado local é limpo do mesmo
 * jeito — a saída é best-effort (como os demais registros de
 * auditoria) e o admin nunca fica preso no modo persona por uma falha
 * de rede.
 */
export async function encerrarPersona(): Promise<void> {
  const persona = usePersonaStore.getState().persona;
  if (!persona) return;
  try {
    await apiRequest("/admin/persona", {
      method: "DELETE",
      data: { nutricionistaId: persona.nutricionistaId },
      schema: personaResponseSchema,
    });
  } catch {
    // best-effort (ver acima): a saída local acontece de qualquer forma.
  } finally {
    usePersonaStore.getState().encerrar();
  }
}
