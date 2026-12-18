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
const SENHA_CORRETA = "senha-correta-123";
/** Hash Argon2id de "senha-correta-123" (gerado uma vez, fixo no teste). */
const SENHA_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$muNWYrXfnA27s8I6Mybd7Q$vTzA61lzvng0kkrYS7Bzyzim4RGqZsRLttAcF7EDlnQ";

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
    findSenhaHash: async () => ({ id: OWNER_ID, senhaHash: SENHA_HASH }),
    updatePassword: async () => ({} as never),
    markEmailVerified: async (id: string) => ({ id }),
    updateEmail: async (_id: string, email: string) => ({
      id: OWNER_ID,
      email,
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
      deletadoEm: null,
      restauradaEm: null,
    }),
    resetPasswordToDefault: async () => ({} as never),
    clearDeveTrocarSenha: async () => ({ id: OWNER_ID }),
    findProfile: async () => ({
      id: OWNER_ID,
      email: EMAIL_ATUAL,
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
      deletadoEm: null,
      restauradaEm: null,
    }),
    updateProfile: async () => ({} as never),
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
    updateLogoPath: async () => ({} as never),
    listAllWithSubscription: async () => [],
    findAtivos: async () => [],
    countAllWithSubscription: async () => 0,
    findAllWithSubscription: async () => [],
    findWithSubscription: async () => null,
    countAdmins: async () => 1,
    updatePapel: async () => ({} as never),
    bloquear: async () => ({} as never),
    desbloquear: async () => ({} as never),
    registrarUltimoLogin: async (id: string) => ({ id }),
    listContasApagadas: async () => [],
    listContasInativas: async () => [],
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
    findValidCancelEmailChange: async () => null,
    claimCancelEmailChange: async () => 1,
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

    const result = await service.requestEmailChange(SESSION_ID, EMAIL_NOVO, SENHA_CORRETA);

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

  it("recusa o pedido com a senha atual incorreta, sem criar pedido nem enviar e-mail", async () => {
    const createEmailChange = vi.fn(async () => ({}));
    const sendConfirmation = vi.fn(async () => undefined);
    const { service } = buildService({
      emailChanges: emailChangesMock({ createEmailChange }),
      sendConfirmation,
    });

    const result = await service.requestEmailChange(SESSION_ID, EMAIL_NOVO, "senha-errada");

    expect(result).toEqual({ ok: false, motivo: "SENHA_INCORRETA" });
    expect(createEmailChange).not.toHaveBeenCalled();
    expect(sendConfirmation).not.toHaveBeenCalled();
  });

  it("normaliza o e-mail novo para minúsculas", async () => {
    const createEmailChange = vi.fn(
      async (data: { nutricionistaId: string; novoEmail: string; tokenHash: string; expiraEm: Date }) => data,
    );
    const { service } = buildService({
      emailChanges: emailChangesMock({ createEmailChange }),
    });

    await service.requestEmailChange(SESSION_ID, "Maria.Nova@Example.COM", SENHA_CORRETA);

    expect(createEmailChange.mock.calls[0]![0].novoEmail).toBe(EMAIL_NOVO);
  });

  it("recusa o pedido quando o novo e-mail é igual ao atual", async () => {
    const createEmailChange = vi.fn(async () => ({}));
    const { service } = buildService({
      emailChanges: emailChangesMock({ createEmailChange }),
    });

    const result = await service.requestEmailChange(SESSION_ID, EMAIL_ATUAL, SENHA_CORRETA);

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
    });

    const result = await service.requestEmailChange(SESSION_ID, EMAIL_NOVO, SENHA_CORRETA);

    expect(result).toEqual({ ok: false, motivo: "EMAIL_JA_CADASTRADO" });
    expect(createEmailChange).not.toHaveBeenCalled();
  });

  it("invalida o pedido pendente anterior ao criar um novo", async () => {
    const revokePendingEmailChanges = vi.fn(async () => 1);
    const { service } = buildService({
      emailChanges: emailChangesMock({ revokePendingEmailChanges }),
    });

    await service.requestEmailChange(SESSION_ID, EMAIL_NOVO, SENHA_CORRETA);

    expect(revokePendingEmailChanges).toHaveBeenCalledWith(OWNER_ID);
  });

  it("retorna null sem sessão", async () => {
    const { service } = buildService({ sessions: sessionsMock(null) });

    expect(await service.requestEmailChange(SESSION_ID, EMAIL_NOVO, SENHA_CORRETA)).toBeNull();
  });
});

describe("confirmEmailChange", () => {
  it("troca o e-mail, marca o token como usado, revoga todas as sessões e avisa o endereço antigo com o link de cancelamento", async () => {
    const claimEmailChange = vi.fn(
      async (
        _id: string,
        _tokenHash: string,
        _usadoEm: Date,
        reversao?: { emailAntigo: string; cancelTokenHash: string; cancelExpiraEm: Date },
      ) => {
        void _id;
        void _tokenHash;
        void _usadoEm;
        void reversao;
        return 1;
      },
    );
    const updateEmail = vi.fn(async (_id: string, email: string) => ({
      id: OWNER_ID,
      email,
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
      deletadoEm: null,
      restauradaEm: null,
    }));
    const markEmailVerified = vi.fn(async (id: string) => ({ id }));
    const revokeSessions = vi.fn(async () => 2);
    const sendNotification = vi.fn(async (email: EmailChangedNotificationEmail) => {
      void email;
    });
    const audit = auditMock();
    const { service } = buildService({
      sessions: { ...sessionsMock(), revokeSessions },
      emailChanges: emailChangesMock({
        findValidEmailChange: async () => ({ id: "pedido-id", nutricionistaId: OWNER_ID, novoEmail: EMAIL_NOVO }),
        claimEmailChange,
      }),
      nutritionists: nutritionistsMock({ updateEmail, markEmailVerified }),
      sendNotification,
      audit: audit.recorder,
    });

    const result = await service.confirmEmailChange(TOKEN);

    expect(result).toEqual({ email: EMAIL_NOVO });
    expect(claimEmailChange).toHaveBeenCalledWith(
      "pedido-id",
      tokenHash(TOKEN),
      expect.any(Date),
      expect.objectContaining({
        emailAntigo: EMAIL_ATUAL,
        cancelTokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
        cancelExpiraEm: expect.any(Date),
      }),
    );
    const reversao = claimEmailChange.mock.calls[0]![3]!;
    expect(reversao.cancelExpiraEm.getTime() - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(reversao.cancelExpiraEm.getTime() - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
    expect(updateEmail).toHaveBeenCalledWith(OWNER_ID, EMAIL_NOVO);
    expect(markEmailVerified).toHaveBeenCalledWith(OWNER_ID);
    expect(revokeSessions).toHaveBeenCalledWith(OWNER_ID);
    expect(sendNotification).toHaveBeenCalledOnce();
    const sent = sendNotification.mock.calls[0]![0];
    expect(sent.to).toBe(EMAIL_ATUAL);
    expect(sent.novoEmail).toBe(EMAIL_NOVO);
    expect(sent.cancelToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenHash(sent.cancelToken)).toBe(reversao.cancelTokenHash);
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
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
      deletadoEm: null,
      restauradaEm: null,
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

describe("cancelEmailChange", () => {
  function pedidoCancelavel() {
    return { id: "pedido-id", nutricionistaId: OWNER_ID, novoEmail: EMAIL_NOVO, emailAntigo: EMAIL_ATUAL };
  }

  it("volta o e-mail antigo, revoga todas as sessões e audita o cancelamento", async () => {
    const claimCancelEmailChange = vi.fn(async () => 1);
    const updateEmail = vi.fn(async (_id: string, email: string) => ({
      id: OWNER_ID,
      email,
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
      deletadoEm: null,
      restauradaEm: null,
    }));
    const revokeSessions = vi.fn(async () => 2);
    const audit = auditMock();
    const { service } = buildService({
      sessions: { ...sessionsMock(), revokeSessions },
      emailChanges: emailChangesMock({
        findValidCancelEmailChange: async () => pedidoCancelavel(),
        claimCancelEmailChange,
      }),
      nutritionists: nutritionistsMock({
        // O e-mail atual ainda é o novo: a troca a desfazer é esta.
        findProfile: async () => ({
          id: OWNER_ID,
          email: EMAIL_NOVO,
          nome: "Maria",
          prefixoNome: null,
          crn: null,
          logoPath: null,
          papel: "NUTRICIONISTA" as const,
          deletadoEm: null,
          restauradaEm: null,
        }),
        updateEmail,
      }),
      audit: audit.recorder,
    });

    const result = await service.cancelEmailChange(TOKEN);

    expect(result).toEqual({ email: EMAIL_ATUAL });
    expect(claimCancelEmailChange).toHaveBeenCalledWith("pedido-id", tokenHash(TOKEN), expect.any(Date));
    expect(updateEmail).toHaveBeenCalledWith(OWNER_ID, EMAIL_ATUAL);
    expect(revokeSessions).toHaveBeenCalledWith(OWNER_ID);
    expect(audit.records).toContainEqual(
      expect.objectContaining({ acao: "EMAIL_TROCA_CANCELADA", nutricionistaId: OWNER_ID }),
    );
  });

  it("retorna null com token inválido ou expirado, sem trocar o e-mail", async () => {
    const updateEmail = vi.fn(async () => ({} as never));
    const { service } = buildService({
      nutritionists: nutritionistsMock({ updateEmail }),
    });

    expect(await service.cancelEmailChange(TOKEN)).toBeNull();
    expect(updateEmail).not.toHaveBeenCalled();
  });

  it("retorna null quando o token já foi usado (corrida no claim)", async () => {
    const updateEmail = vi.fn(async () => ({} as never));
    const { service } = buildService({
      emailChanges: emailChangesMock({
        findValidCancelEmailChange: async () => pedidoCancelavel(),
        claimCancelEmailChange: async () => 0,
      }),
      nutritionists: nutritionistsMock({
        findProfile: async () => ({
          id: OWNER_ID,
          email: EMAIL_NOVO,
          nome: "Maria",
          prefixoNome: null,
          crn: null,
          logoPath: null,
          papel: "NUTRICIONISTA" as const,
          deletadoEm: null,
          restauradaEm: null,
        }),
        updateEmail,
      }),
    });

    expect(await service.cancelEmailChange(TOKEN)).toBeNull();
    expect(updateEmail).not.toHaveBeenCalled();
  });

  it("retorna null e não consome o token quando outra troca aconteceu depois", async () => {
    const claimCancelEmailChange = vi.fn(async () => 1);
    const updateEmail = vi.fn(async () => ({} as never));
    const { service } = buildService({
      emailChanges: emailChangesMock({
        findValidCancelEmailChange: async () => pedidoCancelavel(),
        claimCancelEmailChange,
      }),
      nutritionists: nutritionistsMock({
        // O e-mail atual já é um terceiro endereço: esta troca não é
        // mais a vigente, então não há o que desfazer.
        findProfile: async () => ({
          id: OWNER_ID,
          email: "outro@example.com",
          nome: "Maria",
          prefixoNome: null,
          crn: null,
          logoPath: null,
          papel: "NUTRICIONISTA" as const,
          deletadoEm: null,
          restauradaEm: null,
        }),
        updateEmail,
      }),
    });

    expect(await service.cancelEmailChange(TOKEN)).toBeNull();
    expect(claimCancelEmailChange).not.toHaveBeenCalled();
    expect(updateEmail).not.toHaveBeenCalled();
  });
});
