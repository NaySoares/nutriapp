import { describe, expect, it, vi } from "vitest";
import type { EmailChangeConfirmationEmail, EmailChangedNotificationEmail } from "../email.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { EmailChangeRepository } from "../repositories/emailChangeRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { createEmailChangeService } from "./emailChangeService.js";
import { tokenHash } from "./authService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";
const EMAIL_ATUAL = "maria@example.com";
const EMAIL_NOVO = "maria.nova@example.com";
const TOKEN = "a".repeat(43);

function sessionsMock(ownerId: string | null = OWNER_ID): SessionRepository {
  return {
    createSession: async () => ({ id: SESSION_ID, nutricionistaId: OWNER_ID }),
    findValidSession: async () => null,
    findSessionOwner: async () => ownerId,
    rotateSession: async () => 1,
    revokeSession: async () => 1,
    revokeSessions: async () => 1,
  };
}

function nutritionistsMock(
  overrides: Partial<NutritionistRepository> = {},
): NutritionistRepository {
  return {
    create: async () => ({ id: OWNER_ID, nome: "Maria", email: EMAIL_ATUAL }),
    findNutritionistByEmail: async () => null,
    findSenhaHash: async () => null,
    updatePassword: async () => ({} as never),
    updateEmail: async (_id: string, email: string) => ({
      id: OWNER_ID,
      email,
      nome: "Maria",
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
    }),
    resetPasswordToDefault: async () => ({} as never),
    clearDeveTrocarSenha: async () => ({ id: OWNER_ID }),
    findProfile: async () => ({
      id: OWNER_ID,
      email: EMAIL_ATUAL,
      nome: "Maria",
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
    }),
    updateProfile: async () => ({} as never),
    updateLogoPath: async () => ({} as never),
    listAllWithSubscription: async () => [],
    countAllWithSubscription: async () => 0,
    findAllWithSubscription: async () => [],
    findWithSubscription: async () => null,
    countAdmins: async () => 1,
    updatePapel: async () => ({} as never),
    bloquear: async () => ({} as never),
    desbloquear: async () => ({} as never),
    ...overrides,
  };
}

function emailChangesMock(
  overrides: Partial<EmailChangeRepository> = {},
): EmailChangeRepository {
  return {
    createEmailChange: async () => ({}),
    findValidEmailChange: async () => null,
    claimEmailChange: async () => 1,
    revokePendingEmailChanges: async () => 0,
    ...overrides,
  };
}

function auditMock(): { recorder: AuditRecorder; records: unknown[] } {
  const records: unknown[] = [];
  return {
    recorder: { record: async (input: unknown) => { records.push(input); } },
    records,
  };
}

function buildService(overrides: {
  sessions?: SessionRepository;
  nutritionists?: NutritionistRepository;
  emailChanges?: EmailChangeRepository;
  audit?: AuditRecorder;
  sendConfirmation?: (email: EmailChangeConfirmationEmail) => Promise<void>;
  sendNotification?: (email: EmailChangedNotificationEmail) => Promise<void>;
} = {}) {
  const sendConfirmation = overrides.sendConfirmation ?? (async () => undefined);
  const sendNotification = overrides.sendNotification ?? (async () => undefined);
  const service = createEmailChangeService(
    {
      sessions: overrides.sessions ?? sessionsMock(),
      nutritionists: overrides.nutritionists ?? nutritionistsMock(),
      emailChanges: overrides.emailChanges ?? emailChangesMock(),
      audit: overrides.audit,
    },
    sendConfirmation,
    sendNotification,
  );
  return { service, sendConfirmation, sendNotification };
}

describe("requestEmailChange", () => {
  it("cria o pedido com hash do token e envia a confirmação para o endereço novo", async () => {
    const createEmailChange = vi.fn(
      async (data: { nutricionistaId: string; novoEmail: string; tokenHash: string; expiraEm: Date }) => data,
    );
    const sendConfirmation = vi.fn(async (email: EmailChangeConfirmationEmail): Promise<void> => {
      void email;
    });
    const { service } = buildService({
      emailChanges: emailChangesMock({ createEmailChange }),
      sendConfirmation,
    });

    const result = await service.requestEmailChange(SESSION_ID, EMAIL_NOVO);

    expect(result).toEqual({ ok: true, novoEmail: EMAIL_NOVO });
    expect(createEmailChange).toHaveBeenCalledOnce();
    const data = createEmailChange.mock.calls[0]![0];
    expect(data.nutricionistaId).toBe(OWNER_ID);
    expect(data.novoEmail).toBe(EMAIL_NOVO);
    expect(data.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(data.expiraEm.getTime()).toBeGreaterThan(Date.now());
    expect(data.expiraEm.getTime() - Date.now()).toBeLessThanOrEqual(60 * 60 * 1000);
    expect(sendConfirmation).toHaveBeenCalledOnce();
    const sent = sendConfirmation.mock.calls[0]![0];
    expect(sent.to).toBe(EMAIL_NOVO);
    expect(tokenHash(sent.token)).toBe(data.tokenHash);
  });

  it("normaliza o e-mail novo para minúsculas", async () => {
    const createEmailChange = vi.fn(
      async (data: { nutricionistaId: string; novoEmail: string; tokenHash: string; expiraEm: Date }) => data,
    );
    const { service } = buildService({
      emailChanges: emailChangesMock({ createEmailChange }),
    });

    await service.requestEmailChange(SESSION_ID, "Maria.Nova@Example.COM");

    expect(createEmailChange.mock.calls[0]![0].novoEmail).toBe(EMAIL_NOVO);
  });

  it("recusa o pedido quando o novo e-mail é igual ao atual", async () => {
    const createEmailChange = vi.fn(async () => ({}));
    const { service } = buildService({
      emailChanges: emailChangesMock({ createEmailChange }),
    });

    const result = await service.requestEmailChange(SESSION_ID, EMAIL_ATUAL);

    expect(result).toEqual({ ok: false, motivo: "MESMO_EMAIL" });
    expect(createEmailChange).not.toHaveBeenCalled();
  });

  it("recusa o pedido quando o novo e-mail já é de outra conta", async () => {
    const createEmailChange = vi.fn(async () => ({}));
    const { service } = buildService({
      emailChanges: emailChangesMock({ createEmailChange }),
      nutritionists: nutritionistsMock({
        findNutritionistByEmail: async () => ({
          id: "outra-id",
          email: EMAIL_NOVO,
          nome: "Outra",
          senhaHash: "hash",
          papel: "NUTRICIONISTA" as const,
          bloqueadoEm: null,
          bloqueioMotivo: null,
          deveTrocarSenhaEm: null,
          assinatura: null,
        }),
      }),
    });

    const result = await service.requestEmailChange(SESSION_ID, EMAIL_NOVO);

    expect(result).toEqual({ ok: false, motivo: "EMAIL_JA_CADASTRADO" });
    expect(createEmailChange).not.toHaveBeenCalled();
  });

  it("invalida o pedido pendente anterior ao criar um novo", async () => {
    const revokePendingEmailChanges = vi.fn(async () => 1);
    const { service } = buildService({
      emailChanges: emailChangesMock({ revokePendingEmailChanges }),
    });

    await service.requestEmailChange(SESSION_ID, EMAIL_NOVO);

    expect(revokePendingEmailChanges).toHaveBeenCalledWith(OWNER_ID);
  });

  it("retorna null sem sessão", async () => {
    const { service } = buildService({ sessions: sessionsMock(null) });

    expect(await service.requestEmailChange(SESSION_ID, EMAIL_NOVO)).toBeNull();
  });
});

describe("confirmEmailChange", () => {
  it("troca o e-mail, marca o token como usado e avisa o endereço antigo", async () => {
    const claimEmailChange = vi.fn(async () => 1);
    const updateEmail = vi.fn(async (_id: string, email: string) => ({
      id: OWNER_ID,
      email,
      nome: "Maria",
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
    }));
    const sendNotification = vi.fn(async () => undefined);
    const audit = auditMock();
    const { service } = buildService({
      emailChanges: emailChangesMock({
        findValidEmailChange: async () => ({ id: "pedido-id", nutricionistaId: OWNER_ID, novoEmail: EMAIL_NOVO }),
        claimEmailChange,
      }),
      nutritionists: nutritionistsMock({ updateEmail }),
      sendNotification,
      audit: audit.recorder,
    });

    const result = await service.confirmEmailChange(TOKEN);

    expect(result).toEqual({ email: EMAIL_NOVO });
    expect(claimEmailChange).toHaveBeenCalledWith("pedido-id", tokenHash(TOKEN), expect.any(Date));
    expect(updateEmail).toHaveBeenCalledWith(OWNER_ID, EMAIL_NOVO);
    expect(sendNotification).toHaveBeenCalledWith({ to: EMAIL_ATUAL, novoEmail: EMAIL_NOVO });
    expect(audit.records).toContainEqual(
      expect.objectContaining({ acao: "EMAIL_TROCADO", nutricionistaId: OWNER_ID }),
    );
  });

  it("retorna null com token inválido ou expirado, sem trocar o e-mail", async () => {
    const updateEmail = vi.fn(async () => ({} as never));
    const { service } = buildService({
      nutritionists: nutritionistsMock({ updateEmail }),
    });

    expect(await service.confirmEmailChange(TOKEN)).toBeNull();
    expect(updateEmail).not.toHaveBeenCalled();
  });

  it("retorna null quando o token já foi usado (corrida no claim)", async () => {
    const updateEmail = vi.fn(async () => ({} as never));
    const { service } = buildService({
      emailChanges: emailChangesMock({
        findValidEmailChange: async () => ({ id: "pedido-id", nutricionistaId: OWNER_ID, novoEmail: EMAIL_NOVO }),
        claimEmailChange: async () => 0,
      }),
      nutritionists: nutritionistsMock({ updateEmail }),
    });

    expect(await service.confirmEmailChange(TOKEN)).toBeNull();
    expect(updateEmail).not.toHaveBeenCalled();
  });

  it("mantém a troca mesmo se o aviso ao endereço antigo falhar", async () => {
    const updateEmail = vi.fn(async (_id: string, email: string) => ({
      id: OWNER_ID,
      email,
      nome: "Maria",
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
    }));
    const { service } = buildService({
      emailChanges: emailChangesMock({
        findValidEmailChange: async () => ({ id: "pedido-id", nutricionistaId: OWNER_ID, novoEmail: EMAIL_NOVO }),
      }),
      nutritionists: nutritionistsMock({ updateEmail }),
      sendNotification: async () => {
        throw new Error("SES fora do ar");
      },
    });

    expect(await service.confirmEmailChange(TOKEN)).toEqual({ email: EMAIL_NOVO });
    expect(updateEmail).toHaveBeenCalledWith(OWNER_ID, EMAIL_NOVO);
  });
});
