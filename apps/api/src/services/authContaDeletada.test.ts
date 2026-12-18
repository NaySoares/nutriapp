import argon2 from "argon2";
import { describe, expect, it, vi } from "vitest";

// argon2 é lento de propósito; no CI os testes passam do timeout padrão.
vi.setConfig({ testTimeout: 30_000 });
import { createAuthService } from "./authService.js";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const EMAIL = "maria@example.com";

async function montarAuth(existente: Record<string, unknown> | null) {
  const sendExistingAccountEmail = vi.fn(async () => undefined);
  const sendAccountRestoreEmail = vi.fn(async () => undefined);
  const createRestauracao = vi.fn(async () => ({ id: "r1" }));
  const registrarUltimoLogin = vi.fn(async () => ({ id: OWNER_ID }));
  const audit = { record: vi.fn(async () => undefined) };
  const service = createAuthService(
    {
      nutritionists: {
        create: vi.fn(async () => {
          const error = new Error("unique") as Error & { code?: string };
          error.code = "P2002";
          throw error;
        }),
        findNutritionistByEmail: vi.fn(async () => existente),
        registrarUltimoLogin,
      } as never,
      sessions: {
        createSession: vi.fn(async () => ({
          id: "session-id",
          expiresAt: new Date(Date.now() + 60_000),
        })),
      } as never,
      passwordResets: {} as never,
      emailVerifications: {} as never,
      audit: audit as never,
      conta: { createRestauracao } as never,
    },
    {
      sendResetEmail: vi.fn(async () => undefined),
      sendVerificationEmail: vi.fn(async () => undefined),
      sendExistingAccountEmail,
      sendAccountRestoreEmail,
    } as never,
  );
  return {
    service,
    sendExistingAccountEmail,
    sendAccountRestoreEmail,
    createRestauracao,
    registrarUltimoLogin,
    audit,
  };
}

async function existenteBase(overrides: Record<string, unknown> = {}) {
  return {
    id: OWNER_ID,
    email: EMAIL,
    nome: "Maria",
    prefixoNome: null,
    senhaHash: await argon2.hash("senha-certa1!", { type: argon2.argon2id }),
    papel: "NUTRICIONISTA",
    bloqueadoEm: null,
    bloqueioMotivo: null,
    deveTrocarSenhaEm: null,
    deletadoEm: null,
    ultimoLoginEm: null,
    restauradaEm: null,
    emailVerificadoEm: new Date(),
    assinatura: null,
    ...overrides,
  };
}

describe("auth com conta deletada", () => {
  it("login bloqueado com resposta genérica, mesmo com a senha certa", async () => {
    const { service, registrarUltimoLogin } = await montarAuth(
      await existenteBase({ deletadoEm: new Date() }),
    );
    const result = await service.login({ email: EMAIL, senha: "senha-certa1!" });
    expect(result).toBeNull();
    expect(registrarUltimoLogin).not.toHaveBeenCalled();
  });

  it("cadastro com e-mail deletado responde genérico e manda link ao dono", async () => {
    const { service, sendAccountRestoreEmail, sendExistingAccountEmail, createRestauracao } =
      await montarAuth(await existenteBase({ deletadoEm: new Date() }));
    const result = await service.register({
      email: EMAIL,
      senha: "outra-senha1!",
      nome: "Outra Pessoa",
    });
    expect(result).toEqual({ precisaVerificarEmail: true });
    expect(createRestauracao).toHaveBeenCalledWith(
      expect.objectContaining({ nutricionistaId: OWNER_ID }),
    );
    expect(sendAccountRestoreEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: EMAIL }),
    );
    expect(sendExistingAccountEmail).not.toHaveBeenCalled();
  });

  it("cadastro com e-mail deletado há mais de 1 ano não manda link nem aviso (retenção)", async () => {
    const haMaisDeUmAno = new Date(Date.now() - 366 * 24 * 60 * 60 * 1000);
    const { service, sendAccountRestoreEmail, sendExistingAccountEmail, createRestauracao } =
      await montarAuth(await existenteBase({ deletadoEm: haMaisDeUmAno }));
    const result = await service.register({
      email: EMAIL,
      senha: "outra-senha1!",
      nome: "Outra Pessoa",
    });
    // Resposta genérica igual; a rotina diária apaga a conta e libera
    // o e-mail para cadastro novo.
    expect(result).toEqual({ precisaVerificarEmail: true });
    expect(createRestauracao).not.toHaveBeenCalled();
    expect(sendAccountRestoreEmail).not.toHaveBeenCalled();
    expect(sendExistingAccountEmail).not.toHaveBeenCalled();
  });

  it("cadastro com e-mail ativo continua no aviso ao dono, sem restauração", async () => {
    const { service, sendAccountRestoreEmail, sendExistingAccountEmail } =
      await montarAuth(await existenteBase());
    const result = await service.register({
      email: EMAIL,
      senha: "outra-senha1!",
      nome: "Outra Pessoa",
    });
    expect(result).toEqual({ precisaVerificarEmail: true });
    expect(sendExistingAccountEmail).toHaveBeenCalledWith({ to: EMAIL });
    expect(sendAccountRestoreEmail).not.toHaveBeenCalled();
  });

  it("login com sucesso registra o último login e acesso somente-leitura", async () => {
    const { service, registrarUltimoLogin } = await montarAuth(
      await existenteBase({
        restauradaEm: new Date(),
        assinatura: {
          status: "cancelada",
          currentPeriodEnd: new Date(Date.now() - 1000),
          trialFimEm: null,
          cancelAtPeriodEnd: false,
        },
      }),
    );
    const result = await service.login({ email: EMAIL, senha: "senha-certa1!" });
    expect(result).toEqual(
      expect.objectContaining({
        acesso: expect.objectContaining({ somenteLeitura: true }),
      }),
    );
    expect(registrarUltimoLogin).toHaveBeenCalledWith(OWNER_ID);
  });
});
