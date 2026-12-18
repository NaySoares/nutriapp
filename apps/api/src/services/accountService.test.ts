import argon2 from "argon2";
import { describe, expect, it, vi } from "vitest";

// argon2 é lento de propósito; no CI os testes passam do timeout padrão.
vi.setConfig({ testTimeout: 30_000 });
import { createAccountService } from "./accountService.js";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const SESSION_ID = "session-id";
const FUTURO = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
const PASSADO = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

async function senhaHash(senha = "senha-certa1!") {
  return argon2.hash(senha, { type: argon2.argon2id });
}

function assinaturaRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "assinatura-1",
    nutricionistaId: OWNER_ID,
    planoId: "unico",
    status: "ativa",
    asaasCustomerId: "cus_1",
    asaasSubscriptionId: "sub_1",
    currentPeriodEnd: FUTURO,
    cancelAtPeriodEnd: false,
    cancelamentoMotivo: null,
    trialInicioEm: null,
    trialFimEm: null,
    proximaFormaPagamento: "pix",
    criadoEm: PASSADO,
    atualizadoEm: PASSADO,
    ...overrides,
  };
}

async function montarService(overrides: {
  papel?: string;
  deletadoEm?: Date | null;
  assinatura?: ReturnType<typeof assinaturaRow> | null;
  gatewayConfigured?: boolean;
  gatewayFalha?: boolean;
  tokenValido?: boolean;
} = {}) {
  const audit = { record: vi.fn(async () => undefined) };
  const conta = {
    createRestauracao: vi.fn(async () => ({ id: "r1" })),
    findValidRestauracao: vi.fn(async () =>
      overrides.tokenValido === false
        ? null
        : { id: "r1", nutricionistaId: OWNER_ID },
    ),
    claimRestauracao: vi.fn(async () => 1),
    deletarConta: vi.fn(async () => undefined),
    restaurarConta: vi.fn(async () => undefined),
    reiniciarConta: vi.fn(async () => ({ logoPathAnterior: "logos/x.png" })),
  };
  const gateway = {
    configured: overrides.gatewayConfigured ?? true,
    cancelSubscription: vi.fn(async () => {
      if (overrides.gatewayFalha) throw new Error("gateway fora do ar");
    }),
  };
  const sendAccountDeletedEmail = vi.fn(async () => undefined);
  const storage = { remove: vi.fn(async () => undefined) };
  const service = createAccountService({
    sessions: {
      findSessionOwner: vi.fn(async () => OWNER_ID),
    } as never,
    nutritionists: {
      findWithSubscription: vi.fn(async () => ({
        id: OWNER_ID,
        nome: "Maria",
        prefixoNome: null,
        email: "maria@example.com",
        crn: null,
        papel: overrides.papel ?? "NUTRICIONISTA",
        bloqueadoEm: null,
        bloqueioMotivo: null,
        deveTrocarSenhaEm: null,
        deletadoEm: overrides.deletadoEm ?? null,
        ultimoLoginEm: null,
        restauradaEm: null,
        criadoEm: PASSADO,
        atualizadoEm: PASSADO,
        assinatura: null,
      })),
      findSenhaHash: vi.fn(async () => ({
        id: OWNER_ID,
        senhaHash: await senhaHash(),
      })),
    } as never,
    subscriptions: {
      findByNutritionistId: vi.fn(async () =>
        overrides.assinatura === undefined
          ? assinaturaRow()
          : overrides.assinatura,
      ),
    } as never,
    conta: conta as never,
    gateway: gateway as never,
    audit: audit as never,
    storage,
    sendAccountDeletedEmail,
  });
  return { service, conta, gateway, audit, sendAccountDeletedEmail, storage };
}

describe("accountService.deletarConta", () => {
  it("senha atual errada recusa e audita a falha", async () => {
    const { service, conta, audit } = await montarService();
    const result = await service.deletarConta(SESSION_ID, {
      senhaAtual: "senha-errada1!",
      confirmacao: "EXCLUIR",
    });
    expect(result).toEqual({ success: false, reason: "SENHA_INCORRETA" });
    expect(conta.deletarConta).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "CONTA_DELECAO_FALHA" }),
    );
  });

  it("administrador não deleta a própria conta por aqui", async () => {
    const { service, conta } = await montarService({
      papel: "ADMINISTRADOR",
    });
    const result = await service.deletarConta(SESSION_ID, {
      senhaAtual: "senha-certa1!",
      confirmacao: "EXCLUIR",
    });
    expect(result.success).toBe(false);
    expect(conta.deletarConta).not.toHaveBeenCalled();
  });

  it("cancela a renovação no gateway, faz soft-delete e envia e-mail", async () => {
    const { service, conta, gateway, audit, sendAccountDeletedEmail } =
      await montarService();
    const result = await service.deletarConta(SESSION_ID, {
      senhaAtual: "senha-certa1!",
      confirmacao: "EXCLUIR",
    });
    expect(result.success).toBe(true);
    expect(gateway.cancelSubscription).toHaveBeenCalledWith({
      subscriptionId: "sub_1",
    });
    expect(conta.deletarConta).toHaveBeenCalledWith(
      OWNER_ID,
      expect.objectContaining({ cancelAtPeriodEnd: true }),
    );
    expect(sendAccountDeletedEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "maria@example.com",
        periodoPagoAte: FUTURO,
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "CONTA_DELETADA" }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "ASSINATURA_CANCELADA" }),
    );
  });

  it("falha do gateway impede a exclusão", async () => {
    const { service, conta } = await montarService({ gatewayFalha: true });
    const result = await service.deletarConta(SESSION_ID, {
      senhaAtual: "senha-certa1!",
      confirmacao: "EXCLUIR",
    });
    expect(result).toEqual(
      expect.objectContaining({ success: false, reason: "GATEWAY_ERRO" }),
    );
    expect(conta.deletarConta).not.toHaveBeenCalled();
  });

  it("sem gateway configurado, registra só localmente", async () => {
    const { service, conta, gateway, audit } = await montarService({
      gatewayConfigured: false,
    });
    const result = await service.deletarConta(SESSION_ID, {
      senhaAtual: "senha-certa1!",
      confirmacao: "EXCLUIR",
    });
    expect(result.success).toBe(true);
    expect(gateway.cancelSubscription).not.toHaveBeenCalled();
    expect(conta.deletarConta).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: "CONTA_DELETADA",
        detalhes: expect.stringContaining("só localmente"),
      }),
    );
  });
});

describe("accountService restauração", () => {
  it("consulta revela a conta e avisa somente-leitura quando expirada", async () => {
    const { service } = await montarService({
      deletadoEm: PASSADO,
      assinatura: assinaturaRow({ currentPeriodEnd: PASSADO }),
    });
    const result = await service.consultarRestauracao("token");
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.email).toBe("maria@example.com");
    expect(result.data.somenteLeituraAposRestaurar).toBe(true);
  });

  it("consulta com período pago vigente não é somente-leitura", async () => {
    const { service } = await montarService({ deletadoEm: PASSADO });
    const result = await service.consultarRestauracao("token");
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.somenteLeituraAposRestaurar).toBe(false);
    expect(result.data.assinatura.periodoPagoAte).toBe(FUTURO.toISOString());
  });

  it("passado 1 ano da exclusão, restauração não é mais oferecida (retenção)", async () => {
    const haMaisDeUmAno = new Date(Date.now() - 366 * 24 * 60 * 60 * 1000);
    const { service, conta } = await montarService({
      deletadoEm: haMaisDeUmAno,
    });
    expect(await service.consultarRestauracao("token")).toEqual({
      success: false,
      reason: "TOKEN_INVALIDO",
    });
    expect(
      await service.confirmarRestauracao({
        token: "token",
        acao: "restaurar",
        novaSenha: "senha-nova1!",
      }),
    ).toEqual({ success: false, reason: "TOKEN_INVALIDO" });
    expect(conta.restaurarConta).not.toHaveBeenCalled();
    expect(conta.reiniciarConta).not.toHaveBeenCalled();
  });

  it("token inválido não revela nada", async () => {
    const { service } = await montarService({ tokenValido: false });
    const result = await service.consultarRestauracao("token");
    expect(result).toEqual({ success: false, reason: "TOKEN_INVALIDO" });
  });

  it("restaurar exige senha nova e não reativa a renovação", async () => {
    const { service, conta, audit } = await montarService({
      deletadoEm: PASSADO,
      assinatura: assinaturaRow({
        status: "cancelada",
        cancelAtPeriodEnd: true,
      }),
    });
    const result = await service.confirmarRestauracao({
      token: "token",
      acao: "restaurar",
      novaSenha: "senha-nova1!",
    });
    expect(result.success).toBe(true);
    const [id, hash, estado] = conta.restaurarConta.mock.calls[0] as unknown as [
      string,
      string,
      { status?: string; cancelAtPeriodEnd?: boolean },
    ];
    expect(id).toBe(OWNER_ID);
    await expect(argon2.verify(hash, "senha-nova1!")).resolves.toBe(true);
    await expect(argon2.verify(hash, "senha-certa1!")).resolves.toBe(false);
    expect(estado.status).toBe("ativa");
    expect(estado.cancelAtPeriodEnd).toBe(true);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "CONTA_RESTAURADA" }),
    );
  });

  it("começar do zero limpa, apaga a logo e audita", async () => {
    const { service, conta, storage, audit } = await montarService({
      deletadoEm: PASSADO,
    });
    const result = await service.confirmarRestauracao({
      token: "token",
      acao: "comecar_do_zero",
      nome: "Maria Nova",
      novaSenha: "senha-nova1!",
      confirmacao: "APAGAR_TUDO",
    });
    expect(result.success).toBe(true);
    expect(conta.reiniciarConta).toHaveBeenCalledWith(
      OWNER_ID,
      expect.objectContaining({ nome: "Maria Nova" }),
      expect.objectContaining({ status: "cancelada" }),
    );
    expect(storage.remove).toHaveBeenCalledWith("logos/x.png");
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "CONTA_REINICIADA" }),
    );
  });
});
