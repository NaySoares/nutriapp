import type { TourStatusResponse } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { TourRepository } from "../repositories/tourRepository.js";

/**
 * Tour de boas-vindas (onboarding, ver docs/decisoes.md): passeio
 * curto sobre a tela real no primeiro login, depois do consentimento
 * dos termos (o guard de consentimento recusa estas rotas antes do
 * aceite, então o tour nunca aparece antes do modal LGPD).
 *
 * O dono é sempre o da sessão, nunca o alvo da persona — as rotas
 * são bloqueadas em persona no controller, como consentir. O tour
 * automático é só do nutricionista: administrador não o recebe ao
 * entrar (pode rever manualmente em Configurações > Conta).
 */
export function createTourService({
  sessions,
  tour,
}: {
  sessions: SessionRepository;
  tour: TourRepository;
}) {
  async function donoDaSessao(sessionId: string) {
    const nutricionistaId = await sessions.findSessionOwner(sessionId);
    if (!nutricionistaId) return null;
    const row = await tour.findEstadoTour(nutricionistaId);
    if (!row || row.deletadoEm) return null;
    return { id: nutricionistaId, ...row };
  }

  return {
    async status(sessionId: string): Promise<TourStatusResponse | null> {
      const dono = await donoDaSessao(sessionId);
      if (!dono) return null;
      const visto = dono.tourVistoEm !== null;
      return {
        visto,
        mostrarAutomaticamente: !visto && dono.papel !== "ADMINISTRADOR",
      };
    },

    /** Pular, concluir e ESC gravam o mesmo "já vi" (idempotente). */
    async marcarVisto(sessionId: string) {
      const dono = await donoDaSessao(sessionId);
      if (!dono) return null;
      await tour.marcarTourVisto(dono.id);
      return { status: "ok" as const, visto: true as const };
    },
  };
}

export type TourService = ReturnType<typeof createTourService>;
