import { describe, expect, it, vi } from "vitest";
import { createTourService } from "./tourService.js";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const ADMIN_ID = "00000000-0000-4000-8000-000000000002";

function montar() {
  const estados = new Map<string, { papel: string; tourVistoEm: Date | null; deletadoEm: Date | null }>([
    [USER_ID, { papel: "NUTRICIONISTA", tourVistoEm: null, deletadoEm: null }],
    [ADMIN_ID, { papel: "ADMINISTRADOR", tourVistoEm: null, deletadoEm: null }],
  ]);
  const tour = {
    findEstadoTour: vi.fn(async (id: string) => estados.get(id) ?? null),
    marcarTourVisto: vi.fn(async (id: string) => {
      const estado = estados.get(id);
      if (estado && estado.tourVistoEm === null) {
        estado.tourVistoEm = new Date("2026-12-18T13:00:00.000Z");
      }
    }),
  };
  const service = createTourService({
    sessions: {
      findSessionOwner: vi.fn(async (sessionId: string) =>
        sessionId === "sessao-admin"
          ? ADMIN_ID
          : sessionId === "sessao-invalida"
            ? null
            : USER_ID,
      ),
    } as never,
    tour: tour as never,
  });
  return { service, tour, estados };
}

describe("tour de boas-vindas", () => {
  it("nutricionista que nunca viu recebe o tour automático na primeira vez", async () => {
    const { service } = montar();
    await expect(service.status("sessao")).resolves.toEqual({
      visto: false,
      mostrarAutomaticamente: true,
    });
  });

  it("pular/concluir grava o visto e o tour não repete sozinho", async () => {
    const { service, tour } = montar();
    await expect(service.marcarVisto("sessao")).resolves.toEqual({
      status: "ok",
      visto: true,
    });
    expect(tour.marcarTourVisto).toHaveBeenCalledWith(USER_ID);
    await expect(service.status("sessao")).resolves.toEqual({
      visto: true,
      mostrarAutomaticamente: false,
    });
    // Rever em Configurações e fechar de novo continua idempotente.
    await expect(service.marcarVisto("sessao")).resolves.toEqual({
      status: "ok",
      visto: true,
    });
  });

  it("administrador não recebe o tour automático ao entrar", async () => {
    const { service } = montar();
    await expect(service.status("sessao-admin")).resolves.toEqual({
      visto: false,
      mostrarAutomaticamente: false,
    });
  });

  it("sessão inválida não lê nem grava estado do tour", async () => {
    const { service, tour } = montar();
    await expect(service.status("sessao-invalida")).resolves.toBeNull();
    await expect(service.marcarVisto("sessao-invalida")).resolves.toBeNull();
    expect(tour.marcarTourVisto).not.toHaveBeenCalled();
  });
});
