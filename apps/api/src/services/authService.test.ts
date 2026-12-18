import argon2 from "argon2";
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { PasswordResetEmail, VerificationEmail } from "../email.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { AuthSessionRepository } from "../repositories/sessionRepository.js";
import type { PasswordResetRepository } from "../repositories/passwordResetRepository.js";
import type { EmailVerificationRepository } from "../repositories/emailVerificationRepository.js";
import type { AuditRecordInput } from "../repositories/auditRepository.js";
import type { AuditRecorder } from "./auditService.js";
import {
  createAuthService,
  tokenHash,
  type AuthEmailSenders,
} from "./authService.js";
import {
  AccountRateLimiter,
  EMAIL_ACCOUNT_LIMIT,
  LOGIN_ACCOUNT_LIMIT,
} from "../accountRateLimit.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";
const EMAIL = "maria@example.com";

async function hashedPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

function nutritionistsMock(
  overrides: Partial<NutritionistRepository> = {}
): NutritionistRepository {
  return {
    create: async () => ({ id: OWNER_ID, nome: "Maria", email: EMAIL }),
    findNutritionistByEmail: async () => null,
    findSenhaHash: async () => null,
    updatePassword: async () => ({
      id: OWNER_ID,
      email: EMAIL,
      senhaHash: "hash",
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA",
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      emailVerificadoEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
    }),
    updateEmail: async (_id: string, email: string) => ({
      id: OWNER_ID,
      email,
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA",
      deletadoEm: null,
      restauradaEm: null,
    }),
    resetPasswordToDefault: async () => ({
      id: OWNER_ID,
      nome: "Maria",
      prefixoNome: null,
      email: EMAIL,
      crn: null,
      papel: "NUTRICIONISTA" as const,
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: new Date(),
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    clearDeveTrocarSenha: async () => ({ id: OWNER_ID }),
    markEmailVerified: async (id: string) => ({ id }),
    findProfile: async () => null,
    updateProfile: async () => ({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA",
      deletadoEm: null,
      restauradaEm: null,
    }),
    findCadastro: async () => ({
      cpf: null,
      anoNascimento: null,
      telefone: null,
      enderecoCep: null,
      enderecoRua: null,
      enderecoNumero: null,
      enderecoComplemento: null,
      enderecoBairro: null,
      enderecoCidade: null,
      enderecoUf: null,
    }),
    updateCadastro: async (_id: string, data: Record<string, unknown>) => ({
      cpf: null,
      anoNascimento: null,
      telefone: null,
      enderecoCep: null,
      enderecoRua: null,
      enderecoNumero: null,
      enderecoComplemento: null,
      enderecoBairro: null,
      enderecoCidade: null,
      enderecoUf: null,
      ...data,
    }),
    updateLogoPath: async (_id: string, logoPath: string | null) => ({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath,
      papel: "NUTRICIONISTA",
      deletadoEm: null,
      restauradaEm: null,
    }),
    listAllWithSubscription: async () => [],
    countAllWithSubscription: async () => 0,
    findAllWithSubscription: async () => [],
    findWithSubscription: async () => null,
    findAtivos: async () => [],
    countAdmins: async () => 1,
    updatePapel: async (
      id: string,
      papel: "NUTRICIONISTA" | "ADMINISTRADOR"
    ) => ({
      id,
      nome: "Maria",
      prefixoNome: null,
      email: EMAIL,
      crn: null,
      papel,
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      emailVerificadoEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    bloquear: async (id: string, motivo: string) => ({
      id,
      nome: "Maria",
      prefixoNome: null,
      email: EMAIL,
      crn: null,
      papel: "NUTRICIONISTA" as const,
      bloqueadoEm: new Date(),
      bloqueioMotivo: motivo,
      deveTrocarSenhaEm: null,
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      emailVerificadoEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    desbloquear: async (id: string) => ({
      id,
      nome: "Maria",
      prefixoNome: null,
      email: EMAIL,
      crn: null,
      papel: "NUTRICIONISTA" as const,
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      emailVerificadoEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    registrarUltimoLogin: async (id: string) => ({ id }),
    listContasApagadas: async () => [],
    listContasInativas: async () => [],
    ...overrides,
  };
}

function sessionsMock(
  overrides: Partial<AuthSessionRepository> = {}
): AuthSessionRepository {
  return {
    createSession: async () => ({ id: SESSION_ID, nutricionistaId: OWNER_ID }),
    findValidSession: async () => null,
    findSessionOwner: async () => OWNER_ID,
    rotateSession: async () => 1,
    findRotatedRefreshToken: async () => null,
    revokeSession: async () => 1,
    revokeSessions: async () => 1,
    ...overrides,
  };
}

function passwordResetsMock(
  overrides: Partial<PasswordResetRepository> = {}
): PasswordResetRepository {
  return {
    createPasswordReset: async () => undefined,
    findValidPasswordReset: async () => null,
    claimPasswordReset: async () => 1,
    ...overrides,
  };
}

function emailVerificationsMock(
  overrides: Partial<EmailVerificationRepository> = {}
): EmailVerificationRepository {
  return {
    createEmailVerification: async () => undefined,
    findValidEmailVerification: async () => null,
    claimEmailVerification: async () => 1,
    ...overrides,
  };
}

function noEmails(): AuthEmailSenders {
  return {
    sendResetEmail: async () => undefined,
    sendVerificationEmail: async () => undefined,
  };
}

describe("tokenHash", () => {
  it("é o sha256 hexadecimal do token", () => {
    expect(tokenHash("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    expect(tokenHash("abc")).toBe(createHash("sha256").update("abc").digest("hex"));
  });
});

describe("authService.register", () => {
  it("normaliza o e-mail, guarda o hash da senha e não cria sessão até a verificação", async () => {
    const created: Array<{ email: string; senhaHash: string; nome: string }> = [];
    const createdVerifications: Array<{
      nutricionistaId: string;
      tokenHash: string;
      expiraEm: Date;
    }> = [];
    const sent: VerificationEmail[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          create: async (data) => {
            created.push(data);
            return { id: OWNER_ID, nome: data.nome, email: data.email };
          },
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock({
          createEmailVerification: async (data) => {
            createdVerifications.push(data);
            return undefined;
          },
        }),
      },
      {
        sendResetEmail: async () => undefined,
        sendVerificationEmail: async (email) => {
          sent.push(email);
        },
      }
    );

    const antes = new Date();
    const result = await service.register({
      email: "MARIA@Example.COM",
      senha: "senha-secreta",
      nome: "Maria",
    });
    const depois = new Date();

    expect(created).toHaveLength(1);
    expect(created[0]?.email).toBe(EMAIL);
    expect(
      await argon2.verify(created[0]?.senhaHash ?? "", "senha-secreta")
    ).toBe(true);
    // Sem enumeração (A2): o retorno não traz dados da conta.
    expect(result).not.toHaveProperty("nutricionist");
    expect(result.precisaVerificarEmail).toBe(true);
    expect("session" in result).toBe(false);
    expect(createdVerifications).toHaveLength(1);
    expect(createdVerifications[0]?.nutricionistaId).toBe(OWNER_ID);
    expect(createdVerifications[0]?.tokenHash).toHaveLength(64);
    expect(createdVerifications[0]?.expiraEm.getTime()).toBeGreaterThanOrEqual(
      antes.getTime() + 60 * 60 * 1000
    );
    expect(createdVerifications[0]?.expiraEm.getTime()).toBeLessThanOrEqual(
      depois.getTime() + 60 * 60 * 1000
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(EMAIL);
    expect(sent[0]?.token).toBeTruthy();
    expect(tokenHash(sent[0]?.token ?? "")).toBe(
      createdVerifications[0]?.tokenHash
    );
  });

  it("cria a conta mesmo quando o envio do link de verificação falha", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      {
        sendResetEmail: async () => undefined,
        sendVerificationEmail: async () => {
          throw new Error("SES fora do ar");
        },
      }
    );

    const result = await service.register({
      email: EMAIL,
      senha: "senha-secreta",
      nome: "Maria",
    });

    // Sem enumeração (A2): o retorno não traz dados da conta.
    expect(result).not.toHaveProperty("nutricionist");
    expect(result.precisaVerificarEmail).toBe(true);
  });

  it("inicia o teste gratuito de 15 dias na conta nova", async () => {
    const upserts: Array<{ id: string; data: unknown }> = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
        subscriptions: {
          upsertByNutritionistId: async (id: string, data: unknown) => {
            upserts.push({ id, data });
            return null as never;
          },
        } as never,
      },
      noEmails()
    );

    const antes = new Date();
    await service.register({
      email: EMAIL,
      senha: "senha-secreta",
      nome: "Maria",
    });
    const depois = new Date();

    expect(upserts).toHaveLength(1);
    expect(upserts[0]?.id).toBe(OWNER_ID);
    const data = upserts[0]?.data as {
      planoId: string;
      status: string;
      trialInicioEm: Date;
      trialFimEm: Date;
    };
    expect(data.planoId).toBe("unico");
    expect(data.status).toBe("teste");
    expect(data.trialInicioEm.getTime()).toBeGreaterThanOrEqual(
      antes.getTime()
    );
    expect(data.trialInicioEm.getTime()).toBeLessThanOrEqual(
      depois.getTime()
    );
    expect(data.trialFimEm.getTime() - data.trialInicioEm.getTime()).toBe(
      15 * 24 * 60 * 60 * 1000
    );
  });

  it("cria a conta mesmo quando o teste gratuito não pode ser gravado", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
        subscriptions: {
          upsertByNutritionistId: async () => {
            throw new Error("banco fora do ar");
          },
        } as never,
      },
      noEmails()
    );

    const result = await service.register({
      email: EMAIL,
      senha: "senha-secreta",
      nome: "Maria",
    });

    // Sem enumeração (A2): o retorno não traz dados da conta.
    expect(result).not.toHaveProperty("nutricionist");
    expect(result.precisaVerificarEmail).toBe(true);
  });
});

describe("authService.register — e-mail já cadastrado (A2)", () => {
  function duplicateService(
    sendExistingAccountEmail: (email: { to: string }) => Promise<void>,
    sentVerifications: VerificationEmail[]
  ) {
    return createAuthService(
      {
        nutritionists: nutritionistsMock({
          create: async () => {
            throw Object.assign(new Error("Unique constraint failed"), {
              code: "P2002",
            });
          },
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      {
        sendResetEmail: async () => undefined,
        sendVerificationEmail: async (email) => {
          sentVerifications.push(email);
        },
        sendExistingAccountEmail,
      }
    );
  }

  it("retorna o mesmo resultado do cadastro aceito, sem criar conta, e avisa o dono do e-mail", async () => {
    const avisos: Array<{ to: string }> = [];
    const sentVerifications: VerificationEmail[] = [];
    const service = duplicateService(async (email) => {
      avisos.push(email);
    }, sentVerifications);

    const result = await service.register({
      email: "MARIA@Example.COM",
      senha: "senha-secreta",
      nome: "Outra Maria",
    });

    expect(result).toEqual({ precisaVerificarEmail: true });
    expect(avisos).toEqual([{ to: EMAIL }]);
    // Nenhum link de verificação: nenhuma conta nova foi criada.
    expect(sentVerifications).toHaveLength(0);
  });

  it("retorna genérico mesmo quando o aviso ao dono falha (falha só no log)", async () => {
    const logSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      const service = duplicateService(async () => {
        throw new Error("SES fora do ar");
      }, []);

      await expect(
        service.register({
          email: EMAIL,
          senha: "senha-secreta",
          nome: "Outra Maria",
        })
      ).resolves.toEqual({ precisaVerificarEmail: true });
      expect(logSpy).toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
    }
  });

  it("propaga erro de criação que não é unicidade", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          create: async () => {
            throw new Error("banco fora do ar");
          },
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(
      service.register({ email: EMAIL, senha: "senha-secreta", nome: "Maria" })
    ).rejects.toThrow("banco fora do ar");
  });
});

describe("authService.login", () => {
  it("responde null quando o e-mail não existe", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(
      service.login({ email: EMAIL, senha: "qualquer" })
    ).resolves.toBeNull();
  });

  it("responde null quando a senha está errada", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: new Date(),
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(
      service.login({ email: EMAIL, senha: "senha-errada" })
    ).resolves.toBeNull();
  });

  it("devolve a nutricionista sem o hash e cria a sessão quando a senha confere", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: new Date(),
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.login({ email: EMAIL, senha: "senha-certa" });

    expect(result).not.toBeNull();
    if (!result || "bloqueado" in result || "naoVerificado" in result || "limitado" in result) {
      throw new Error("esperava login com sessão");
    }
    expect(result.nutricionista).toEqual({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      prefixoNome: null,
      role: "NUTRICIONISTA",
    });
    expect(result.nutricionista).not.toHaveProperty("senhaHash");
    expect(result.session.id).toBe(SESSION_ID);
    expect(result.session.refreshToken).toBeTruthy();
    expect(result.acesso).toEqual({
      bloqueado: false,
      assinaturaCancelada: false,
      deveTrocarSenha: false,
      somenteLeitura: false,
      acessoAssinatura: "liberado",
      motivoSomenteLeitura: null,
      toleranciaAteEm: null,
      diasRestantesTolerancia: null,
      acessoAteEm: null,
    });
  });

  it("devolve deveTrocarSenha quando a senha foi resetada pelo admin", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: new Date("2026-12-11T10:00:00.000Z"),
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: new Date(),
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.login({ email: EMAIL, senha: "senha-certa" });

    if (!result || "bloqueado" in result || "naoVerificado" in result || "limitado" in result) {
      throw new Error("esperava login com sessão");
    }
    expect(result.acesso).toEqual({
      bloqueado: false,
      assinaturaCancelada: false,
      deveTrocarSenha: true,
      somenteLeitura: false,
      acessoAssinatura: "liberado",
      motivoSomenteLeitura: null,
      toleranciaAteEm: null,
      diasRestantesTolerancia: null,
      acessoAteEm: null,
    });
  });

  it("não cria sessão para usuário bloqueado", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: new Date("2026-12-10T10:00:00.000Z"),
            bloqueioMotivo: "Uso indevido da conta.",
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: new Date(),
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.login({ email: EMAIL, senha: "senha-certa" });

    expect(result).toEqual({
      bloqueado: true,
    });
    expect(result).not.toHaveProperty("session");
    expect(result).not.toHaveProperty("nutricionista");
  });

  it("não cria sessão quando o e-mail ainda não foi confirmado", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: null,
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.login({ email: EMAIL, senha: "senha-certa" });

    expect(result).toEqual({
      naoVerificado: true,
      email: EMAIL,
    });
    expect(result).not.toHaveProperty("session");
    expect(result).not.toHaveProperty("nutricionista");
  });

  it("devolve assinaturaCancelada quando a assinatura está cancelada", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: new Date(),
            assinatura: { status: "cancelada" as const, currentPeriodEnd: null, trialFimEm: null, cancelAtPeriodEnd: false, atualizadoEm: new Date(), cobrancas: [] },
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.login({ email: EMAIL, senha: "senha-certa" });

    if (!result || "bloqueado" in result || "naoVerificado" in result || "limitado" in result) {
      throw new Error("esperava login com sessão");
    }
    expect(result.acesso).toEqual({
      bloqueado: false,
      assinaturaCancelada: true,
      deveTrocarSenha: false,
      somenteLeitura: false,
      acessoAssinatura: "liberado",
      motivoSomenteLeitura: null,
      toleranciaAteEm: null,
      diasRestantesTolerancia: null,
      acessoAteEm: null,
    });
    expect(result.session.id).toBe(SESSION_ID);
  });
});

describe("authService.verifyEmail", () => {
  it("responde false quando o token é inválido", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(service.verifyEmail("token")).resolves.toBe(false);
  });

  it("responde false quando a verificação já foi usada", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock({
          findValidEmailVerification: async () => ({
            id: "verification-id",
            nutricionistaId: OWNER_ID,
          }),
          claimEmailVerification: async () => 0,
        }),
      },
      noEmails()
    );

    await expect(service.verifyEmail("token")).resolves.toBe(false);
  });

  it("marca o e-mail como verificado e responde true", async () => {
    const marked: string[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          markEmailVerified: async (id) => {
            marked.push(id);
            return { id };
          },
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock({
          findValidEmailVerification: async () => ({
            id: "verification-id",
            nutricionistaId: OWNER_ID,
          }),
        }),
      },
      noEmails()
    );

    await expect(service.verifyEmail("token")).resolves.toBe(true);
    expect(marked).toEqual([OWNER_ID]);
  });
});

describe("authService.resendVerification", () => {
  it("não envia nada quando o e-mail não existe", async () => {
    const created: unknown[] = [];
    const sent: VerificationEmail[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock({
          createEmailVerification: async (data) => {
            created.push(data);
            return undefined;
          },
        }),
      },
      {
        sendResetEmail: async () => undefined,
        sendVerificationEmail: async (email) => {
          sent.push(email);
        },
      }
    );

    await service.resendVerification("ninguem@example.com");

    expect(created).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("não envia nada quando o e-mail já foi verificado", async () => {
    const created: unknown[] = [];
    const sent: VerificationEmail[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: "hash",
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: new Date(),
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock({
          createEmailVerification: async (data) => {
            created.push(data);
            return undefined;
          },
        }),
      },
      {
        sendResetEmail: async () => undefined,
        sendVerificationEmail: async (email) => {
          sent.push(email);
        },
      }
    );

    await service.resendVerification(EMAIL);

    expect(created).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("cria um novo token e reenvia o link quando o e-mail não foi verificado", async () => {
    const created: Array<{
      nutricionistaId: string;
      tokenHash: string;
      expiraEm: Date;
    }> = [];
    const sent: VerificationEmail[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: "hash",
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: null,
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock({
          createEmailVerification: async (data) => {
            created.push(data);
            return undefined;
          },
        }),
      },
      {
        sendResetEmail: async () => undefined,
        sendVerificationEmail: async (email) => {
          sent.push(email);
        },
      }
    );

    await service.resendVerification(EMAIL);

    expect(created).toHaveLength(1);
    expect(created[0]?.nutricionistaId).toBe(OWNER_ID);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(EMAIL);
    expect(sent[0]?.token).toBeTruthy();
    expect(created[0]?.tokenHash).toBe(tokenHash(sent[0]?.token ?? ""));
    expect(created[0]?.expiraEm.getTime()).toBeGreaterThan(Date.now());
  });
});

describe("authService.resendVerification — falha do SES (A2)", () => {
  it("não lança quando o envio falha: a falha fica só no log", async () => {
    const logSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      const service = createAuthService(
        {
          nutritionists: nutritionistsMock({
            findNutritionistByEmail: async () => ({
              id: OWNER_ID,
              email: EMAIL,
              nome: "Maria",
              prefixoNome: null,
              senhaHash: "hash",
              papel: "NUTRICIONISTA",
              bloqueadoEm: null,
              bloqueioMotivo: null,
              deveTrocarSenhaEm: null,
              deletadoEm: null,
              ultimoLoginEm: null,
              restauradaEm: null,
              emailVerificadoEm: null,
              assinatura: null,
            }),
          }),
          sessions: sessionsMock(),
          passwordResets: passwordResetsMock(),
          emailVerifications: emailVerificationsMock(),
        },
        {
          sendResetEmail: async () => undefined,
          sendVerificationEmail: async () => {
            throw new Error("SES fora do ar");
          },
        }
      );

      await expect(service.resendVerification(EMAIL)).resolves.toBeUndefined();
      expect(logSpy).toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
    }
  });
});

describe("authService.requestPasswordReset", () => {
  it("não faz nada quando o e-mail não existe", async () => {
    const created: unknown[] = [];
    const sent: PasswordResetEmail[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock({
          createPasswordReset: async (data) => {
            created.push(data);
            return undefined;
          },
        }),
        emailVerifications: emailVerificationsMock(),
      },
      {
        sendResetEmail: async (email) => {
          sent.push(email);
        },
        sendVerificationEmail: async () => undefined,
      }
    );

    await service.requestPasswordReset(EMAIL);

    expect(created).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("cria o reset com o hash do token e envia o token por e-mail", async () => {
    const created: Array<{
      nutricionistaId: string;
      tokenHash: string;
      expiraEm: Date;
    }> = [];
    const sent: PasswordResetEmail[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: "hash",
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: new Date(),
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock({
          createPasswordReset: async (data) => {
            created.push(data);
            return undefined;
          },
        }),
        emailVerifications: emailVerificationsMock(),
      },
      {
        sendResetEmail: async (email) => {
          sent.push(email);
        },
        sendVerificationEmail: async () => undefined,
      }
    );

    await service.requestPasswordReset(EMAIL);

    expect(created).toHaveLength(1);
    expect(created[0]?.nutricionistaId).toBe(OWNER_ID);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(EMAIL);
    expect(sent[0]?.token).toBeTruthy();
    expect(created[0]?.tokenHash).toBe(tokenHash(sent[0]?.token ?? ""));
    expect(created[0]?.expiraEm.getTime()).toBeGreaterThan(Date.now());
  });
});

describe("authService.requestPasswordReset — falha do SES (A2)", () => {
  it("não lança quando o envio falha para e-mail existente: a falha fica só no log", async () => {
    const logSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      const service = createAuthService(
        {
          nutritionists: nutritionistsMock({
            findNutritionistByEmail: async () => ({
              id: OWNER_ID,
              email: EMAIL,
              nome: "Maria",
              prefixoNome: null,
              senhaHash: "hash",
              papel: "NUTRICIONISTA",
              bloqueadoEm: null,
              bloqueioMotivo: null,
              deveTrocarSenhaEm: null,
              deletadoEm: null,
              ultimoLoginEm: null,
              restauradaEm: null,
              emailVerificadoEm: new Date(),
              assinatura: null,
            }),
          }),
          sessions: sessionsMock(),
          passwordResets: passwordResetsMock(),
          emailVerifications: emailVerificationsMock(),
        },
        {
          sendResetEmail: async () => {
            throw new Error("SES fora do ar");
          },
          sendVerificationEmail: async () => undefined,
        }
      );

      await expect(
        service.requestPasswordReset(EMAIL)
      ).resolves.toBeUndefined();
      expect(logSpy).toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
    }
  });
});

describe("authService.resetPassword", () => {
  it("responde false quando o token é inválido", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(service.resetPassword("token", "nova-senha")).resolves.toBe(
      false
    );
  });

  it("responde false quando o reset já foi usado", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock({
          findValidPasswordReset: async () => ({
            id: "reset-id",
            nutricionistaId: OWNER_ID,
          }),
          claimPasswordReset: async () => 0,
        }),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(service.resetPassword("token", "nova-senha")).resolves.toBe(
      false
    );
  });

  it("atualiza a senha, revoga as sessões e responde true", async () => {
    const updated: Array<{ id: string; senhaHash: string }> = [];
    const revoked: string[] = [];
    const cleared: string[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          clearDeveTrocarSenha: async (id) => {
            cleared.push(id);
            return { id };
          },
          updatePassword: async (id, senhaHash) => {
            updated.push({ id, senhaHash });
            return {
              id,
              email: EMAIL,
              senhaHash,
              nome: "Maria",
              prefixoNome: null,
              crn: null,
              logoPath: null,
              papel: "NUTRICIONISTA",
              bloqueadoEm: null,
              bloqueioMotivo: null,
              deveTrocarSenhaEm: null,
              deletadoEm: null,
              ultimoLoginEm: null,
              restauradaEm: null,
              emailVerificadoEm: null,
              criadoEm: new Date(),
              atualizadoEm: new Date(),
            };
          },
        }),
        sessions: sessionsMock({
          revokeSessions: async (nutricionistaId) => {
            revoked.push(nutricionistaId);
            return 1;
          },
        }),
        passwordResets: passwordResetsMock({
          findValidPasswordReset: async () => ({
            id: "reset-id",
            nutricionistaId: OWNER_ID,
          }),
        }),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.resetPassword("token", "nova-senha");

    expect(result).toBe(true);
    expect(updated).toHaveLength(1);
    expect(updated[0]?.id).toBe(OWNER_ID);
    expect(
      await argon2.verify(updated[0]?.senhaHash ?? "", "nova-senha")
    ).toBe(true);
    expect(revoked).toEqual([OWNER_ID]);
    // A senha nova foi escolhida pelo próprio usuário: a troca
    // obrigatória de um eventual reset do admin é limpa.
    expect(cleared).toEqual([OWNER_ID]);
  });
});

describe("authService.refresh", () => {
  it("responde null quando a sessão não é válida", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(service.refresh("refresh-invalido")).resolves.toBeNull();
  });

  it("responde null quando a rotação não atualiza nenhuma sessão", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          findValidSession: async () => ({
            id: SESSION_ID,
            nutricionistaId: OWNER_ID,
            criadoEm: new Date(),
          }),
          rotateSession: async () => 0,
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(service.refresh("refresh-valido")).resolves.toBeNull();
  });

  it("rotaciona o token e devolve o novo refresh token", async () => {
    const rotated: Array<{
      id: string;
      refreshTokenHash: string;
      newRefreshTokenHash: string;
    }> = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          findValidSession: async () => ({
            id: SESSION_ID,
            nutricionistaId: OWNER_ID,
            criadoEm: new Date(),
          }),
          rotateSession: async (
            id,
            refreshTokenHash,
            newRefreshTokenHash
          ) => {
            rotated.push({ id, refreshTokenHash, newRefreshTokenHash });
            return 1;
          },
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.refresh("refresh-antigo");

    expect(result).not.toBeNull();
    expect(result?.sessionId).toBe(SESSION_ID);
    expect(result?.refreshToken).toBeTruthy();
    expect(result?.refreshToken).not.toBe("refresh-antigo");
    expect(rotated).toHaveLength(1);
    expect(rotated[0]?.refreshTokenHash).toBe(tokenHash("refresh-antigo"));
    expect(rotated[0]?.newRefreshTokenHash).toBe(
      tokenHash(result?.refreshToken ?? "")
    );
  });
});

describe("authService.refresh — reuso e validade absoluta (M1)", () => {
  it("reuso de refresh token já rotacionado revoga todas as sessões e audita", async () => {
    const revokedAll: string[] = [];
    const recorded: AuditRecordInput[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          findValidSession: async () => null,
          findRotatedRefreshToken: async (hash) =>
            hash === tokenHash("refresh-antigo")
              ? { sessaoId: SESSION_ID, nutricionistaId: OWNER_ID }
              : null,
          revokeSessions: async (nutricionistaId) => {
            revokedAll.push(nutricionistaId);
            return 3;
          },
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
        audit: {
          record: async (input) => {
            recorded.push(input);
            return undefined;
          },
        },
      },
      noEmails()
    );

    await expect(service.refresh("refresh-antigo")).resolves.toBeNull();
    expect(revokedAll).toEqual([OWNER_ID]);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      nutricionistaId: OWNER_ID,
      acao: "REFRESH_TOKEN_REUTILIZADO",
      entidade: "sessao",
      entidadeId: SESSION_ID,
      sucesso: false,
    });
  });

  it("token desconhecido não revoga nada", async () => {
    const revokedAll: string[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          revokeSessions: async (nutricionistaId) => {
            revokedAll.push(nutricionistaId);
            return 1;
          },
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(service.refresh("refresh-inventado")).resolves.toBeNull();
    expect(revokedAll).toHaveLength(0);
  });

  it("a renovação não passa do teto absoluto de 30 dias desde o login", async () => {
    const criadoEm = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000);
    let expiraEm: Date | undefined;
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          findValidSession: async () => ({
            id: SESSION_ID,
            nutricionistaId: OWNER_ID,
            criadoEm,
          }),
          rotateSession: async (_id, _old, _new, expiry) => {
            expiraEm = expiry;
            return 1;
          },
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.refresh("refresh-valido");

    expect(result).not.toBeNull();
    // Sem o teto, renovar no dia 29 daria validade até o dia 59.
    expect(expiraEm?.getTime()).toBe(
      criadoEm.getTime() + 30 * 24 * 60 * 60 * 1000
    );
  });

  it("sessão além do teto absoluto não renova, mesmo com expiraEm futuro", async () => {
    let rotations = 0;
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          findValidSession: async () => ({
            id: SESSION_ID,
            nutricionistaId: OWNER_ID,
            criadoEm: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
          }),
          rotateSession: async () => {
            rotations += 1;
            return 1;
          },
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(service.refresh("refresh-valido")).resolves.toBeNull();
    expect(rotations).toBe(0);
  });
});

describe("authService.revokeOtherSessions (M1)", () => {
  it("encerra as outras sessões e mantém a atual", async () => {
    const calls: Array<[string, string | undefined]> = [];
    const recorded: AuditRecordInput[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          findSessionOwner: async () => OWNER_ID,
          revokeSessions: async (nutricionistaId, exceptSessionId) => {
            calls.push([nutricionistaId, exceptSessionId]);
            return 2;
          },
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
        audit: {
          record: async (input) => {
            recorded.push(input);
            return undefined;
          },
        },
      },
      noEmails()
    );

    await expect(service.revokeOtherSessions(SESSION_ID)).resolves.toBe(2);
    expect(calls).toEqual([[OWNER_ID, SESSION_ID]]);
    expect(recorded[0]).toMatchObject({
      nutricionistaId: OWNER_ID,
      acao: "SESSOES_ENCERRADAS",
      entidade: "sessao",
      entidadeId: SESSION_ID,
    });
  });

  it("responde null quando a sessão atual não é válida", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({ findSessionOwner: async () => null }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    await expect(service.revokeOtherSessions(SESSION_ID)).resolves.toBeNull();
  });
});

describe("authService.revokeSession", () => {
  it("revoga pelo id da sessão", async () => {
    const revoked: Array<Record<string, unknown>> = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          revokeSession: async (where) => {
            revoked.push(where);
            return 1;
          },
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.revokeSession(SESSION_ID, undefined);

    expect(result).toBe(1);
    expect(revoked).toEqual([{ id: SESSION_ID }]);
  });

  it("revoga pelo hash do refresh token", async () => {
    const revoked: Array<Record<string, unknown>> = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          revokeSession: async (where) => {
            revoked.push(where);
            return 1;
          },
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.revokeSession(undefined, "refresh-token");

    expect(result).toBe(1);
    expect(revoked).toEqual([
      { refreshTokenHash: tokenHash("refresh-token") },
    ]);
  });

  it("responde 0 sem revogar nada quando não há sessão nem token", async () => {
    const revoked: Array<Record<string, unknown>> = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock({
          revokeSession: async (where) => {
            revoked.push(where);
            return 1;
          },
        }),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
      },
      noEmails()
    );

    const result = await service.revokeSession(undefined, undefined);

    expect(result).toBe(0);
    expect(revoked).toHaveLength(0);
  });
});

describe("authService registra auditoria", () => {
  function auditMock(recorded: AuditRecordInput[]): AuditRecorder {
    return {
      record: async (input) => {
        recorded.push(input);
        return undefined;
      },
    };
  }

  function serviceWithAudit(recorded: AuditRecordInput[]) {
    return createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: new Date(),
            assinatura: null,
          }),
        }),
        sessions: sessionsMock({
          findValidSession: async () => ({
            id: SESSION_ID,
            nutricionistaId: OWNER_ID,
            criadoEm: new Date(),
          }),
        }),
        passwordResets: passwordResetsMock({
          findValidPasswordReset: async () => ({
            id: "reset-id",
            nutricionistaId: OWNER_ID,
          }),
        }),
        emailVerifications: emailVerificationsMock(),
        audit: auditMock(recorded),
      },
      noEmails()
    );
  }

  it("registra LOGIN_SUCESSO no login", async () => {
    const recorded: AuditRecordInput[] = [];
    const service = serviceWithAudit(recorded);

    await service.login({ email: EMAIL, senha: "senha-certa" });

    expect(recorded).toEqual([
      {
        nutricionistaId: OWNER_ID,
        acao: "LOGIN_SUCESSO",
        entidade: "nutricionista",
        entidadeId: OWNER_ID,
      },
    ]);
  });

  it("registra LOGIN_FALHA sem ator e sem e-mail cru quando o e-mail não existe", async () => {
    const previousSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
    try {
      const recorded: AuditRecordInput[] = [];
      const service = createAuthService(
        {
          nutritionists: nutritionistsMock(),
          sessions: sessionsMock(),
          passwordResets: passwordResetsMock(),
          emailVerifications: emailVerificationsMock(),
          audit: auditMock(recorded),
        },
        noEmails()
      );

      await service.login({ email: "Ninguem@Example.com", senha: "qualquer" });
      await service.login({ email: "ninguem@example.com", senha: "outra" });
      await service.login({ email: "outra@example.com", senha: "qualquer" });

      expect(recorded).toHaveLength(3);
      for (const event of recorded) {
        expect(event).toMatchObject({
          nutricionistaId: null,
          acao: "LOGIN_FALHA",
          entidade: "autenticacao",
          entidadeId: null,
          sucesso: false,
        });
        // Só o hash com pepper, nunca o endereço tentado.
        expect(event.detalhes).toMatch(
          /^e-mail tentado \(hash\): [0-9a-f]{16}$/
        );
        expect(event.detalhes).not.toContain("@");
      }
      // Mesmo e-mail (normalizado) correlaciona; e-mail diferente, não.
      expect(recorded[0]?.detalhes).toBe(recorded[1]?.detalhes);
      expect(recorded[2]?.detalhes).not.toBe(recorded[0]?.detalhes);
    } finally {
      if (previousSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = previousSecret;
    }
  });

  it("LOGIN_FALHA omite o detalhe sem SESSION_SECRET válido", async () => {
    const previousSecret = process.env.SESSION_SECRET;
    delete process.env.SESSION_SECRET;
    try {
      const recorded: AuditRecordInput[] = [];
      const service = createAuthService(
        {
          nutritionists: nutritionistsMock(),
          sessions: sessionsMock(),
          passwordResets: passwordResetsMock(),
          emailVerifications: emailVerificationsMock(),
          audit: auditMock(recorded),
        },
        noEmails()
      );

      const result = await service.login({
        email: "ninguem@example.com",
        senha: "qualquer",
      });

      expect(result).toBeNull();
      expect(recorded).toHaveLength(1);
      expect(recorded[0]?.detalhes).toBeUndefined();
    } finally {
      if (previousSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = previousSecret;
    }
  });

  it("registra LOGIN_FALHA com o ator quando a senha está errada", async () => {
    const recorded: AuditRecordInput[] = [];
    const service = serviceWithAudit(recorded);

    await service.login({ email: EMAIL, senha: "senha-errada" });

    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.acao).toBe("LOGIN_FALHA");
    expect(recorded[0]?.nutricionistaId).toBe(OWNER_ID);
    expect(recorded[0]?.sucesso).toBe(false);
    expect(recorded[0]?.detalhes ?? "").not.toContain(EMAIL);
  });

  it("registra LOGOUT ao revogar a sessão", async () => {
    const recorded: AuditRecordInput[] = [];
    const service = serviceWithAudit(recorded);

    await service.revokeSession(SESSION_ID, undefined);

    expect(recorded).toEqual([
      {
        nutricionistaId: OWNER_ID,
        acao: "LOGOUT",
        entidade: "sessao",
        entidadeId: SESSION_ID,
      },
    ]);
  });

  it("registra SENHA_REDEFINIDA no reset com token válido", async () => {
    const recorded: AuditRecordInput[] = [];
    const service = serviceWithAudit(recorded);

    await service.resetPassword("token", "nova-senha");

    expect(recorded).toEqual([
      {
        nutricionistaId: OWNER_ID,
        acao: "SENHA_REDEFINIDA",
        entidade: "nutricionista",
        entidadeId: OWNER_ID,
      },
    ]);
  });

  it("registra SENHA_RESET_FALHA com token inválido", async () => {
    const recorded: AuditRecordInput[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
        audit: auditMock(recorded),
      },
      noEmails()
    );

    await service.resetPassword("token-invalido", "nova-senha");

    expect(recorded).toEqual([
      {
        nutricionistaId: null,
        acao: "SENHA_RESET_FALHA",
        entidade: "autenticacao",
        entidadeId: null,
        sucesso: false,
      },
    ]);
  });
});

describe("authService — limite por conta (rate limiting)", () => {
  // Relógio manual injetado nos limitadores: determinístico, sem
  // depender de tempo real.
  function relogioManual() {
    let agora = 1_000_000;
    return {
      agora: () => agora,
      avancar: (ms: number) => {
        agora += ms;
      },
    };
  }

  async function servicoComConta(relogio: ReturnType<typeof relogioManual>) {
    const senhaHash = await hashedPassword("senha-certa");
    return createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async (email: string) =>
            email === EMAIL
              ? {
                  id: OWNER_ID,
                  email: EMAIL,
                  nome: "Maria",
                  prefixoNome: null,
                  senhaHash,
                  papel: "NUTRICIONISTA" as const,
                  bloqueadoEm: null,
                  bloqueioMotivo: null,
                  deveTrocarSenhaEm: null,
                  deletadoEm: null,
                  ultimoLoginEm: null,
                  restauradaEm: null,
                  emailVerificadoEm: new Date(),
                  assinatura: null,
                }
              : null,
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock(),
        accountLimits: {
          login: new AccountRateLimiter(LOGIN_ACCOUNT_LIMIT, relogio.agora),
          forgotPassword: new AccountRateLimiter(EMAIL_ACCOUNT_LIMIT, relogio.agora),
          resendVerification: new AccountRateLimiter(EMAIL_ACCOUNT_LIMIT, relogio.agora),
        },
      },
      noEmails()
    );
  }

  it("login: após 5 falhas na conta, nem a senha certa entra até o bloqueio acabar", async () => {
    const relogio = relogioManual();
    const service = await servicoComConta(relogio);

    for (let i = 0; i < 5; i++) {
      await expect(
        service.login({ email: EMAIL, senha: "senha-errada" })
      ).resolves.toBeNull();
    }
    await expect(
      service.login({ email: EMAIL, senha: "senha-certa" })
    ).resolves.toEqual({ limitado: true, retryAfterMs: 60_000 });

    // Outra conta não é afetada pelo bloqueio desta.
    await expect(
      service.login({ email: "joao@example.com", senha: "qualquer" })
    ).resolves.toBeNull();

    // Passado o bloqueio, a senha certa entra e zera o histórico.
    relogio.avancar(60_000);
    const result = await service.login({ email: EMAIL, senha: "senha-certa" });
    expect(result).not.toBeNull();
    if (!result || !("nutricionista" in result)) {
      throw new Error("esperava login com sessão");
    }
    // Histórico zerado: uma falha nova não bloqueia (a semântica
    // completa do reset está nos testes de accountRateLimit).
    await expect(
      service.login({ email: EMAIL, senha: "senha-errada" })
    ).resolves.toBeNull();
    // Várias verificações Argon2id seguidas: timeout folgado para não
    // depender da carga da máquina (o comportamento é determinístico).
  }, 30_000);

  it("login: e-mail inexistente bloqueia igual (sem revelar se a conta existe)", async () => {
    const relogio = relogioManual();
    const service = await servicoComConta(relogio);

    for (let i = 0; i < 5; i++) {
      await expect(
        service.login({ email: "ninguem@example.com", senha: "qualquer" })
      ).resolves.toBeNull();
    }
    await expect(
      service.login({ email: "ninguem@example.com", senha: "qualquer" })
    ).resolves.toEqual({ limitado: true, retryAfterMs: 60_000 });
  });

  it("forgot: acima de 3 pedidos para o mesmo e-mail, para de enviar em silêncio", async () => {
    const relogio = relogioManual();
    const created: unknown[] = [];
    const sent: PasswordResetEmail[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: "hash",
            papel: "NUTRICIONISTA" as const,
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: new Date(),
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock({
          createPasswordReset: async (data) => {
            created.push(data);
            return undefined;
          },
        }),
        emailVerifications: emailVerificationsMock(),
        accountLimits: {
          forgotPassword: new AccountRateLimiter(EMAIL_ACCOUNT_LIMIT, relogio.agora),
        },
      },
      {
        sendResetEmail: async (email) => {
          sent.push(email);
        },
        sendVerificationEmail: async () => undefined,
      }
    );

    for (let i = 0; i < 5; i++) await service.requestPasswordReset(EMAIL);
    expect(created).toHaveLength(3);
    expect(sent).toHaveLength(3);

    // Passado o bloqueio de 15 min, volta a enviar.
    relogio.avancar(15 * 60_000);
    await service.requestPasswordReset(EMAIL);
    expect(created).toHaveLength(4);
    expect(sent).toHaveLength(4);
  });

  it("resend: acima de 3 pedidos para o mesmo e-mail, para de enviar em silêncio", async () => {
    const relogio = relogioManual();
    const created: unknown[] = [];
    const sent: VerificationEmail[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          findNutritionistByEmail: async () => ({
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            senhaHash: "hash",
            papel: "NUTRICIONISTA" as const,
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            deletadoEm: null,
            ultimoLoginEm: null,
            restauradaEm: null,
            emailVerificadoEm: null,
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        emailVerifications: emailVerificationsMock({
          createEmailVerification: async (data) => {
            created.push(data);
            return undefined;
          },
        }),
        accountLimits: {
          resendVerification: new AccountRateLimiter(EMAIL_ACCOUNT_LIMIT, relogio.agora),
        },
      },
      {
        sendResetEmail: async () => undefined,
        sendVerificationEmail: async (email) => {
          sent.push(email);
        },
      }
    );

    for (let i = 0; i < 5; i++) await service.resendVerification(EMAIL);
    expect(created).toHaveLength(3);
    expect(sent).toHaveLength(3);
  });
});
