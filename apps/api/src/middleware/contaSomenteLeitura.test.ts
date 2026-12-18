import { describe, expect, it, vi } from "vitest";
import { createContaSomenteLeituraGuard } from "./contaSomenteLeitura.js";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const FUTURO = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
const PASSADO = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

function montarGuard(row: Record<string, unknown>) {
  return createContaSomenteLeituraGuard({
    sessions: { findSessionOwner: vi.fn(async () => OWNER_ID) } as never,
    nutritionists: {
      findWithSubscription: vi.fn(async () => ({
        id: OWNER_ID,
        deletadoEm: null,
        restauradaEm: null,
        assinatura: null,
        ...row,
      })),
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

const restauradaExpirada = {
  restauradaEm: PASSADO,
  assinatura: {
    status: "cancelada",
    currentPeriodEnd: PASSADO,
    trialFimEm: null,
    cancelAtPeriodEnd: false,
  },
};

describe("contaSomenteLeituraGuard", () => {
  it("restaurada expirada: leitura liberada, mutação recusada com 403", async () => {
    const guard = montarGuard(restauradaExpirada);
    const leitura = reply();
    await guard(req("GET", "/patients"), leitura.reply);
    expect(leitura.status).not.toHaveBeenCalled();

    const mutacao = reply();
    await guard(req("POST", "/patients"), mutacao.reply);
    expect(mutacao.status).toHaveBeenCalledWith(403);
    expect(mutacao.send).toHaveBeenCalledWith(
      expect.objectContaining({ codigo: "CONTA_SOMENTE_LEITURA" }),
    );
  });

  it("restaurada expirada: assinar e trocar senha continuam liberados", async () => {
    const guard = montarGuard(restauradaExpirada);
    for (const path of [
      "/me/subscription/checkout",
      // Cadastrar o CPF é pré-requisito para assinar (o Asaas exige).
      "/me/cadastro",
      "/me/password",
      "/me/deletar-conta",
    ]) {
      const r = reply();
      await guard(req("POST", path), r.reply);
      expect(r.status).not.toHaveBeenCalled();
    }
  });

  it("restaurada com período pago vigente edita normalmente", async () => {
    const guard = montarGuard({
      restauradaEm: PASSADO,
      assinatura: {
        status: "ativa",
        currentPeriodEnd: FUTURO,
        trialFimEm: null,
        cancelAtPeriodEnd: true,
      },
    });
    const r = reply();
    await guard(req("POST", "/patients"), r.reply);
    expect(r.status).not.toHaveBeenCalled();
  });

  it("conta comum expirada não é bloqueada (sem imposição geral)", async () => {
    const guard = montarGuard({
      restauradaEm: null,
      assinatura: {
        status: "cancelada",
        currentPeriodEnd: PASSADO,
        trialFimEm: null,
        cancelAtPeriodEnd: false,
      },
    });
    const r = reply();
    await guard(req("POST", "/patients"), r.reply);
    expect(r.status).not.toHaveBeenCalled();
  });
});
