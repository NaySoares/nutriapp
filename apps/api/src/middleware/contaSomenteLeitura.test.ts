import { describe, expect, it, vi } from "vitest";
import { createContaSomenteLeituraGuard } from "./contaSomenteLeitura.js";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const FUTURO = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
const PASSADO = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

function montarGuard(
  row: Record<string, unknown>,
  cobrancaConfigurada = true,
) {
  return createContaSomenteLeituraGuard({
    cobrancaConfigurada,
    sessions: { findSessionOwner: vi.fn(async () => OWNER_ID) } as never,
    nutritionists: {
      findWithSubscription: vi.fn(async () => ({
        id: OWNER_ID,
        papel: "NUTRICIONISTA",
        deletadoEm: null,
        restauradaEm: null,
        assinatura: null,
        ...row,
      })),
    } as never,
  });
}

function req(
  method: string,
  url: string,
  headers: Record<string, string> = {},
) {
  return { method, url, authSession: "session-id", headers } as never;
}

const DIA = 24 * 60 * 60 * 1000;
const emDias = (dias: number) => new Date(Date.now() + dias * DIA);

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
      // Cancelar a renovação também: quem está somente leitura por
      // atraso ainda pode encerrar a assinatura.
      "/me/subscription/cancelar",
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

  it("conta comum cancelada/sem plano/teste vencido é somente leitura", async () => {
    for (const assinatura of [
      {
        status: "cancelada",
        currentPeriodEnd: PASSADO,
        trialFimEm: null,
        cancelAtPeriodEnd: false,
      },
      null,
      {
        status: "teste",
        currentPeriodEnd: null,
        trialFimEm: PASSADO,
        cancelAtPeriodEnd: false,
      },
    ]) {
      const guard = montarGuard({ restauradaEm: null, assinatura });
      const leitura = reply();
      await guard(req("GET", "/patients"), leitura.reply);
      expect(leitura.status).not.toHaveBeenCalled();
      const mutacao = reply();
      await guard(req("POST", "/patients"), mutacao.reply);
      expect(mutacao.status).toHaveBeenCalledWith(403);
      expect(mutacao.send).toHaveBeenCalledWith(
        expect.objectContaining({
          codigo: "CONTA_SOMENTE_LEITURA",
          mensagem: expect.stringContaining("Configurações > Plano"),
        }),
      );
      // Assinar/pagar/trocar forma continuam liberados.
      for (const path of [
        "/me/subscription/checkout",
        "/me/subscription/portal",
        "/me/subscription/metodo-pagamento",
        "/me/cadastro",
      ]) {
        const liberada = reply();
        await guard(req("POST", path), liberada.reply);
        expect(liberada.status).not.toHaveBeenCalled();
      }
    }
  });

  it("sem Asaas configurado, conta comum não bloqueia; restaurada continua", async () => {
    const comum = montarGuard(
      {
        restauradaEm: null,
        assinatura: {
          status: "cancelada",
          currentPeriodEnd: PASSADO,
          trialFimEm: null,
          cancelAtPeriodEnd: false,
        },
      },
      false,
    );
    const r = reply();
    await comum(req("POST", "/patients"), r.reply);
    expect(r.status).not.toHaveBeenCalled();

    const restaurada = montarGuard(restauradaExpirada, false);
    const r2 = reply();
    await restaurada(req("POST", "/patients"), r2.reply);
    expect(r2.status).toHaveBeenCalledWith(403);
  });

  it("atraso dentro da tolerância edita; depois dela, somente leitura", async () => {
    const dentro = montarGuard({
      assinatura: {
        status: "inadimplente",
        currentPeriodEnd: emDias(-3),
        trialFimEm: null,
        cancelAtPeriodEnd: false,
        cobrancaVencidaEm: emDias(-3),
      },
    });
    const r = reply();
    await dentro(req("POST", "/patients"), r.reply);
    expect(r.status).not.toHaveBeenCalled();

    const fora = montarGuard({
      assinatura: {
        status: "inadimplente",
        currentPeriodEnd: emDias(-10),
        trialFimEm: null,
        cancelAtPeriodEnd: false,
        cobrancaVencidaEm: emDias(-10),
      },
    });
    const r2 = reply();
    await fora(req("POST", "/patients"), r2.reply);
    expect(r2.status).toHaveBeenCalledWith(403);
    expect(r2.send).toHaveBeenCalledWith(
      expect.objectContaining({ motivo: "atraso" }),
    );
  });

  it("cancelou com período pago vigente edita até o fim; admin não bloqueia", async () => {
    const agendada = montarGuard({
      assinatura: {
        status: "cancelada",
        currentPeriodEnd: FUTURO,
        trialFimEm: null,
        cancelAtPeriodEnd: true,
      },
    });
    const r = reply();
    await agendada(req("POST", "/patients"), r.reply);
    expect(r.status).not.toHaveBeenCalled();

    const admin = montarGuard({ papel: "ADMINISTRADOR", assinatura: null });
    const r2 = reply();
    await admin(req("POST", "/patients"), r2.reply);
    expect(r2.status).not.toHaveBeenCalled();
  });

  it("em persona vale o estado do alvo somente-leitura", async () => {
    const guard = montarGuard({
      assinatura: {
        status: "cancelada",
        currentPeriodEnd: PASSADO,
        trialFimEm: null,
        cancelAtPeriodEnd: false,
      },
    });
    const r = reply();
    await guard(
      req("POST", "/patients", {
        "x-persona-nutricionista": "00000000-0000-4000-8000-000000000099",
      }),
      r.reply,
    );
    expect(r.status).toHaveBeenCalledWith(403);
  });
});
