import { describe, expect, it, vi } from "vitest";
import { createConsentimentoGuard } from "./consentimento.js";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";

function montarGuard(comAceite: boolean) {
  return createConsentimentoGuard({
    sessions: { findSessionOwner: vi.fn(async () => OWNER_ID) } as never,
    lgpd: {
      findConsentimento: vi.fn(async () =>
        comAceite
          ? {
              versaoTermo: "1",
              aceitoEm: new Date("2026-12-18T10:00:00.000Z"),
              ip: "127.0.0.1",
            }
          : null,
      ),
    } as never,
  });
}

function req(method: string, url: string) {
  return { method, url, authSession: "session-id", headers: {} } as never;
}

function reply() {
  const send = vi.fn();
  const status = vi.fn(() => ({ send }));
  return { reply: { status } as never, status, send };
}

describe("consentimentoGuard", () => {
  it("sem aceite da versão vigente recusa o uso do sistema", async () => {
    const guard = montarGuard(false);
    for (const [method, url] of [
      ["GET", "/patients"],
      ["POST", "/patients"],
      ["GET", "/admin/usuarios"],
      ["GET", "/me/subscription"],
    ] as const) {
      const r = reply();
      await guard(req(method, url), r.reply);
      expect(r.status).toHaveBeenCalledWith(403);
      expect(r.send).toHaveBeenCalledWith(
        expect.objectContaining({ codigo: "CONSENTIMENTO_PENDENTE" }),
      );
    }
  });

  it("sem aceite, consentir/sair do impasse e pedir direitos continuam liberados", async () => {
    const guard = montarGuard(false);
    for (const [method, url] of [
      ["GET", "/me"],
      ["GET", "/me/termos"],
      ["POST", "/me/consentimento"],
      ["GET", "/me/pedidos-lgpd"],
      ["POST", "/me/pedidos-lgpd"],
      ["POST", "/me/password"],
    ] as const) {
      const r = reply();
      await guard(req(method, url), r.reply);
      expect(r.status).not.toHaveBeenCalled();
    }
  });

  it("com aceite vigente libera tudo", async () => {
    const guard = montarGuard(true);
    const r = reply();
    await guard(req("GET", "/patients"), r.reply);
    expect(r.status).not.toHaveBeenCalled();
  });
});
