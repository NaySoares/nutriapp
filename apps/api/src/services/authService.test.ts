import argon2 from "argon2";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PasswordResetEmail } from "../email.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { PasswordResetRepository } from "../repositories/passwordResetRepository.js";
import type { AuditRecordInput } from "../repositories/auditRepository.js";
import type { AuditRecorder } from "./auditService.js";
import {
  createAuthService,
  tokenHash,
} from "./authService.js";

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
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA",
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
    }),
    updateEmail: async (_id: string, email: string) => ({
      id: OWNER_ID,
      email,
      nome: "Maria",
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA",
    }),
    resetPasswordToDefault: async () => ({
      id: OWNER_ID,
      nome: "Maria",
      email: EMAIL,
      crn: null,
      papel: "NUTRICIONISTA" as const,
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: new Date(),
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    clearDeveTrocarSenha: async () => ({ id: OWNER_ID }),
    findProfile: async () => null,
    updateProfile: async () => ({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA",
    }),
    updateLogoPath: async (_id: string, logoPath: string | null) => ({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      crn: null,
      logoPath,
      papel: "NUTRICIONISTA",
    }),
    listAllWithSubscription: async () => [],
    countAllWithSubscription: async () => 0,
    findAllWithSubscription: async () => [],
    findWithSubscription: async () => null,
    countAdmins: async () => 1,
    updatePapel: async (
      id: string,
      papel: "NUTRICIONISTA" | "ADMINISTRADOR"
    ) => ({
      id,
      nome: "Maria",
      email: EMAIL,
      crn: null,
      papel,
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    bloquear: async (id: string, motivo: string) => ({
      id,
      nome: "Maria",
      email: EMAIL,
      crn: null,
      papel: "NUTRICIONISTA" as const,
      bloqueadoEm: new Date(),
      bloqueioMotivo: motivo,
      deveTrocarSenhaEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    desbloquear: async (id: string) => ({
      id,
      nome: "Maria",
      email: EMAIL,
      crn: null,
      papel: "NUTRICIONISTA" as const,
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    ...overrides,
  };
}

function sessionsMock(
  overrides: Partial<SessionRepository> = {}
): SessionRepository {
  return {
    createSession: async () => ({ id: SESSION_ID, nutricionistaId: OWNER_ID }),
    findValidSession: async () => null,
    findSessionOwner: async () => OWNER_ID,
    rotateSession: async () => 1,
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

function noEmail(): (email: PasswordResetEmail) => Promise<void> {
  return async () => undefined;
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
  it("normaliza o e-mail, guarda o hash da senha e cria a sessão", async () => {
    const created: Array<{ email: string; senhaHash: string; nome: string }> = [];
    const createdSessions: Array<{ refreshTokenHash: string }> = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock({
          create: async (data) => {
            created.push(data);
            return { id: OWNER_ID, nome: data.nome, email: data.email };
          },
        }),
        sessions: sessionsMock({
          createSession: async (data) => {
            createdSessions.push(data);
            return { id: SESSION_ID, nutricionistaId: OWNER_ID };
          },
        }),
        passwordResets: passwordResetsMock(),
      },
      noEmail()
    );

    const result = await service.register({
      email: "MARIA@Example.COM",
      senha: "senha-secreta",
      nome: "Maria",
    });

    expect(created).toHaveLength(1);
    expect(created[0]?.email).toBe(EMAIL);
    expect(
      await argon2.verify(created[0]?.senhaHash ?? "", "senha-secreta")
    ).toBe(true);
    expect(result.nutricionist.email).toBe(EMAIL);
    expect(result.session.id).toBe(SESSION_ID);
    expect(result.session.refreshToken).toBeTruthy();
    expect(createdSessions).toHaveLength(1);
    expect(createdSessions[0]?.refreshTokenHash).toBe(
      tokenHash(result.session.refreshToken)
    );
  });

  it("inicia o teste gratuito de 15 dias na conta nova", async () => {
    const upserts: Array<{ id: string; data: unknown }> = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        subscriptions: {
          upsertByNutritionistId: async (id: string, data: unknown) => {
            upserts.push({ id, data });
            return null as never;
          },
        } as never,
      },
      noEmail()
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
        subscriptions: {
          upsertByNutritionistId: async () => {
            throw new Error("banco fora do ar");
          },
        } as never,
      },
      noEmail()
    );

    const result = await service.register({
      email: EMAIL,
      senha: "senha-secreta",
      nome: "Maria",
    });

    expect(result.nutricionist.email).toBe(EMAIL);
    expect(result.session.id).toBe(SESSION_ID);
  });
});

describe("authService.login", () => {
  it("responde null quando o e-mail não existe", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
      },
      noEmail()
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
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
      },
      noEmail()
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
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
      },
      noEmail()
    );

    const result = await service.login({ email: EMAIL, senha: "senha-certa" });

    expect(result).not.toBeNull();
    if (!result || "bloqueado" in result) {
      throw new Error("esperava login com sessão");
    }
    expect(result.nutricionista).toEqual({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      role: "NUTRICIONISTA",
    });
    expect(result.nutricionista).not.toHaveProperty("senhaHash");
    expect(result.session.id).toBe(SESSION_ID);
    expect(result.session.refreshToken).toBeTruthy();
    expect(result.acesso).toEqual({
      bloqueado: false,
      assinaturaCancelada: false,
      deveTrocarSenha: false,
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
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: new Date("2026-12-11T10:00:00.000Z"),
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
      },
      noEmail()
    );

    const result = await service.login({ email: EMAIL, senha: "senha-certa" });

    if (!result || "bloqueado" in result) {
      throw new Error("esperava login com sessão");
    }
    expect(result.acesso).toEqual({
      bloqueado: false,
      assinaturaCancelada: false,
      deveTrocarSenha: true,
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
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: new Date("2026-12-10T10:00:00.000Z"),
            bloqueioMotivo: "Uso indevido da conta.",
            deveTrocarSenhaEm: null,
            assinatura: null,
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
      },
      noEmail()
    );

    const result = await service.login({ email: EMAIL, senha: "senha-certa" });

    expect(result).toEqual({
      bloqueado: true,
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
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            assinatura: { status: "cancelada" },
          }),
        }),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
      },
      noEmail()
    );

    const result = await service.login({ email: EMAIL, senha: "senha-certa" });

    if (!result || "bloqueado" in result) {
      throw new Error("esperava login com sessão");
    }
    expect(result.acesso).toEqual({
      bloqueado: false,
      assinaturaCancelada: true,
      deveTrocarSenha: false,
    });
    expect(result.session.id).toBe(SESSION_ID);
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
      },
      async (email) => {
        sent.push(email);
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
            senhaHash: "hash",
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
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
      },
      async (email) => {
        sent.push(email);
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

describe("authService.resetPassword", () => {
  it("responde false quando o token é inválido", async () => {
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
      },
      noEmail()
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
      },
      noEmail()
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
              crn: null,
              logoPath: null,
              papel: "NUTRICIONISTA",
              bloqueadoEm: null,
              bloqueioMotivo: null,
              deveTrocarSenhaEm: null,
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
      },
      noEmail()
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
      },
      noEmail()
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
          }),
          rotateSession: async () => 0,
        }),
        passwordResets: passwordResetsMock(),
      },
      noEmail()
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
      },
      noEmail()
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
      },
      noEmail()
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
      },
      noEmail()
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
      },
      noEmail()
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
            senhaHash: await hashedPassword("senha-certa"),
            papel: "NUTRICIONISTA",
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            assinatura: null,
          }),
        }),
        sessions: sessionsMock({
          findValidSession: async () => ({
            id: SESSION_ID,
            nutricionistaId: OWNER_ID,
          }),
        }),
        passwordResets: passwordResetsMock({
          findValidPasswordReset: async () => ({
            id: "reset-id",
            nutricionistaId: OWNER_ID,
          }),
        }),
        audit: auditMock(recorded),
      },
      noEmail()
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

  it("registra LOGIN_FALHA sem ator quando o e-mail não existe", async () => {
    const recorded: AuditRecordInput[] = [];
    const service = createAuthService(
      {
        nutritionists: nutritionistsMock(),
        sessions: sessionsMock(),
        passwordResets: passwordResetsMock(),
        audit: auditMock(recorded),
      },
      noEmail()
    );

    await service.login({ email: "ninguem@example.com", senha: "qualquer" });

    expect(recorded).toEqual([
      {
        nutricionistaId: null,
        acao: "LOGIN_FALHA",
        entidade: "autenticacao",
        entidadeId: null,
        sucesso: false,
        detalhes: "ninguem@example.com",
      },
    ]);
  });

  it("registra LOGIN_FALHA com o ator quando a senha está errada", async () => {
    const recorded: AuditRecordInput[] = [];
    const service = serviceWithAudit(recorded);

    await service.login({ email: EMAIL, senha: "senha-errada" });

    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.acao).toBe("LOGIN_FALHA");
    expect(recorded[0]?.nutricionistaId).toBe(OWNER_ID);
    expect(recorded[0]?.sucesso).toBe(false);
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
        audit: auditMock(recorded),
      },
      noEmail()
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
