import { createElement } from "react";
import { personaResponseSchema, type PersonaAlvo } from "@salgaapp/shared";
import { apiRequest } from "./api";
import { usePersonaStore } from "../stores/persona-store";
import { useModalStore } from "../stores/modal-store";
import { PersonaConfirmModal } from "../components/layout/persona-confirm-modal";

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

/**
 * Confirmação dupla de uma alteração em modo persona (ver
 * docs/decisoes.md): o primeiro passo é este modal, avisando que a ação
 * altera os dados de outro nutricionista e será auditada; o segundo é
 * o diálogo normal da ação. Fora do modo persona resolve true sem
 * abrir nada — os chamadores usam-na incondicionalmente antes de
 * qualquer mutação. Fechar o modal pelo X ou pelo fundo não executa
 * nada (a promessa fica pendente e a ação simplesmente não acontece).
 */
export function confirmarAcaoEmPersona(acao: string): Promise<boolean> {
  const persona = usePersonaStore.getState().persona;
  if (!persona) return Promise.resolve(true);
  return new Promise((resolve) => {
    const fechar = (valor: boolean) => {
      useModalStore.getState().closeModal();
      resolve(valor);
    };
    useModalStore.getState().openModal(
      createElement(PersonaConfirmModal, {
        nome: persona.nome,
        email: persona.email,
        acao,
        onConfirm: () => fechar(true),
        onCancel: () => fechar(false),
      }),
      "default",
      { title: `Alterar dados de ${persona.nome}?` },
    );
  });
}
