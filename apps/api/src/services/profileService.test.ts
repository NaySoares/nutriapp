import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import argon2 from "argon2";
import type { S3Client } from "@aws-sdk/client-s3";
import { DEFAULT_ACTIVITY_FACTORS, DEFAULT_SETTINGS } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import {
  createProfileService,
  createS3LogoStorage,
  type LogoStorage,
} from "./profileService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";
const EMAIL = "maria@example.com";

function sessionsMock(ownerId: string | null): SessionRepository {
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
    findProfile: async () => ({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      prefixoNome: null,
      crn: "CRN-1",
      logoPath: null,
      papel: "NUTRICIONISTA",
      deletadoEm: null,
      restauradaEm: null,
    }),
    updateProfile: async () => ({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      prefixoNome: null,
      crn: "CRN-1",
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
      crn: "CRN-1",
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
      crn: "CRN-1",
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
      crn: "CRN-1",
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
      crn: "CRN-1",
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

function settingsMock(
  overrides: Partial<SettingsRepository> = {}
): SettingsRepository {
  return {
    findNutritionistSettings: async () => ({
      formulaPadrao: "mifflin",
      fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
      timezone: "America/Sao_Paulo",
    }),
    findSettings: async () => ({ ...DEFAULT_SETTINGS }),
    updateSettings: async () => ({ ...DEFAULT_SETTINGS }),
    ...overrides,
  };
}

function storageMock(key = "logos/owner-id/logo.jpg"): LogoStorage {
  return {
    upload: async () => key,
    download: async (storedKey: string) =>
      storedKey === key
        ? { body: Buffer.from("logo-bytes"), contentType: "image/jpeg" }
        : null,
    remove: async () => undefined,
  };
}

describe("profileService.getProfile", () => {
  it("responde null quando a sessão não tem dono", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(service.getProfile(SESSION_ID)).resolves.toBeNull();
  });

  it("devolve o perfil do nutricionista da sessão", async () => {
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    const result = await service.getProfile(SESSION_ID);

    expect(result).toEqual({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      prefixoNome: null,
      crn: "CRN-1",
      role: "NUTRICIONISTA",
      logoPath: null,
    });
  });
});

describe("profileService cadastro (CPF, nascimento, telefone, endereço)", () => {
  it("lê e atualiza os dados de cadastro do dono, sem CPF na auditoria", async () => {
    const auditRecords: unknown[] = [];
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
      audit: {
        record: async (input: unknown) => {
          auditRecords.push(input);
        },
      } as never,
    });

    await expect(service.getCadastro(SESSION_ID)).resolves.toMatchObject({
      cpf: null,
    });

    const atualizado = await service.updateCadastro(SESSION_ID, {
      cpf: "52998224725",
      anoNascimento: 1990,
      enderecoCidade: "Belém",
      enderecoUf: "PA",
    });
    expect(atualizado).toMatchObject({
      cpf: "52998224725",
      anoNascimento: 1990,
      enderecoCidade: "Belém",
      enderecoUf: "PA",
    });
    // Auditoria registra a atualização, nunca os valores.
    expect(JSON.stringify(auditRecords)).not.toContain("52998224725");
    expect(auditRecords).toEqual([
      expect.objectContaining({
        acao: "PERFIL_ATUALIZADO",
        detalhes: "Dados de cadastro atualizados",
      }),
    ]);
  });

  it("responde null sem dono da sessão", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });
    await expect(service.getCadastro(SESSION_ID)).resolves.toBeNull();
    await expect(
      service.updateCadastro(SESSION_ID, { cpf: "52998224725" }),
    ).resolves.toBeNull();
  });
});

describe("profileService.updateProfile", () => {
  it("responde null quando a sessão não tem dono", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(
      service.updateProfile(SESSION_ID, { nome: "Maria Souza" })
    ).resolves.toBeNull();
  });

  it("atualiza o perfil e devolve o resultado", async () => {
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        updateProfile: async () => ({
          id: OWNER_ID,
          email: EMAIL,
          nome: "Maria Souza",
          prefixoNome: null,
          crn: "CRN-1",
          logoPath: null,
          papel: "NUTRICIONISTA",
          deletadoEm: null,
          restauradaEm: null,
        }),
      }),
      settings: settingsMock(),
      storage: storageMock(),
    });

    const result = await service.updateProfile(SESSION_ID, {
      nome: "Maria Souza",
    });

    expect(result).toEqual({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria Souza",
      prefixoNome: null,
      crn: "CRN-1",
      role: "NUTRICIONISTA",
      logoPath: null,
    });
  });

  it("grava o prefixo Dr./Dra. separado do nome e devolve no perfil", async () => {
    const recebidos: unknown[] = [];
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        updateProfile: async (_id, data) => {
          recebidos.push(data);
          return {
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria Souza",
            prefixoNome: data.prefixoNome ?? null,
            crn: "CRN-1",
            logoPath: null,
            papel: "NUTRICIONISTA" as const,
            deletadoEm: null,
            restauradaEm: null,
          };
        },
      }),
      settings: settingsMock(),
      storage: storageMock(),
    });

    const comPrefixo = await service.updateProfile(SESSION_ID, {
      nome: "Maria Souza",
      prefixoNome: "dra",
    });
    expect(recebidos[0]).toEqual({ nome: "Maria Souza", prefixoNome: "dra" });
    expect(comPrefixo?.nome).toBe("Maria Souza");
    expect(comPrefixo?.prefixoNome).toBe("dra");

    // Voltar para "Nenhum" é prefixoNome null (não ausência do campo).
    const semPrefixo = await service.updateProfile(SESSION_ID, {
      prefixoNome: null,
    });
    expect(recebidos[1]).toEqual({ prefixoNome: null });
    expect(semPrefixo?.prefixoNome).toBeNull();
  });
});

describe("profileService.uploadLogo", () => {
  it("responde null quando a sessão não tem dono", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(
      service.uploadLogo(SESSION_ID, {
        filename: "logo.png",
        mimetype: "image/png",
        body: Buffer.from("x"),
      })
    ).resolves.toBeNull();
  });

  it("delega o upload ao storage com o id do nutricionista e grava a chave no perfil", async () => {
    const uploaded: Array<{
      nutritionistId: string;
      filename: string;
      mimetype: string;
    }> = [];
    const persisted: string[] = [];
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        updateLogoPath: async (_id: string, logoPath: string | null) => {
          persisted.push(logoPath ?? "");
          return {
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            crn: "CRN-1",
            logoPath,
            papel: "NUTRICIONISTA",
            deletadoEm: null,
            restauradaEm: null,
          };
        },
      }),
      settings: settingsMock(),
      storage: {
        upload: async (input) => {
          uploaded.push(input);
          return "logos/owner-id/nova-logo.png";
        },
        download: async () => null,
        remove: async () => undefined,
      },
    });

    const result = await service.uploadLogo(SESSION_ID, {
      filename: "logo.png",
      mimetype: "image/png",
      body: Buffer.from("x"),
    });

    expect(result).toBe("logos/owner-id/nova-logo.png");
    expect(uploaded).toHaveLength(1);
    expect(uploaded[0]?.nutritionistId).toBe(OWNER_ID);
    expect(uploaded[0]?.filename).toBe("logo.png");
    expect(persisted).toEqual(["logos/owner-id/nova-logo.png"]);
  });
});

describe("profileService.getLogo", () => {
  it("responde null quando a sessão não tem dono", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(service.getLogo(SESSION_ID)).resolves.toBeNull();
  });

  it("responde null quando o perfil não tem logo", async () => {
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(service.getLogo(SESSION_ID)).resolves.toBeNull();
  });

  it("devolve os bytes e o content-type da logo gravada", async () => {
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findProfile: async () => ({
          id: OWNER_ID,
          email: EMAIL,
          nome: "Maria",
          prefixoNome: null,
          crn: "CRN-1",
          logoPath: "logos/owner-id/logo.jpg",
          papel: "NUTRICIONISTA",
          deletadoEm: null,
          restauradaEm: null,
        }),
      }),
      settings: settingsMock(),
      storage: storageMock(),
    });

    const result = await service.getLogo(SESSION_ID);

    expect(result?.contentType).toBe("image/jpeg");
    expect(result?.body.toString()).toBe("logo-bytes");
  });
});

describe("profileService.removeLogo", () => {
  it("responde false quando a sessão não tem dono", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(service.removeLogo(SESSION_ID)).resolves.toBe(false);
  });

  it("limpa a coluna e remove o objeto antigo do storage", async () => {
    const persisted: Array<string | null> = [];
    const removed: string[] = [];
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findProfile: async () => ({
          id: OWNER_ID,
          email: EMAIL,
          nome: "Maria",
          prefixoNome: null,
          crn: "CRN-1",
          logoPath: "logos/owner-id/logo-antiga.jpg",
          papel: "NUTRICIONISTA",
          deletadoEm: null,
          restauradaEm: null,
        }),
        updateLogoPath: async (_id: string, logoPath: string | null) => {
          persisted.push(logoPath);
          return {
            id: OWNER_ID,
            email: EMAIL,
            nome: "Maria",
            prefixoNome: null,
            crn: "CRN-1",
            logoPath,
            papel: "NUTRICIONISTA",
            deletadoEm: null,
            restauradaEm: null,
          };
        },
      }),
      settings: settingsMock(),
      storage: {
        upload: async () => "logos/owner-id/logo.jpg",
        download: async () => null,
        remove: async (key: string) => {
          removed.push(key);
        },
      },
    });

    await expect(service.removeLogo(SESSION_ID)).resolves.toBe(true);
    expect(persisted).toEqual([null]);
    expect(removed).toEqual(["logos/owner-id/logo-antiga.jpg"]);
  });
});

describe("profileService.getSettings", () => {
  it("responde null quando a sessão não tem dono", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(service.getSettings(SESSION_ID)).resolves.toBeNull();
  });

  it("devolve as configurações completas com os padrões", async () => {
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    const result = await service.getSettings(SESSION_ID);

    expect(result).toEqual({ ...DEFAULT_SETTINGS });
    expect(result?.timezone).toBe("America/Sao_Paulo");
  });
});

describe("profileService.updateSettings", () => {
  it("responde null quando a sessão não tem dono", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(
      service.updateSettings(SESSION_ID, { formulaPadrao: "harris_benedict" })
    ).resolves.toBeNull();
  });

  it("atualiza e devolve as configurações", async () => {
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(),
      settings: settingsMock({
        updateSettings: async () => ({
          ...DEFAULT_SETTINGS,
          formulaPadrao: "harris_benedict",
        }),
      }),
      storage: storageMock(),
    });

    const result = await service.updateSettings(SESSION_ID, {
      formulaPadrao: "harris_benedict",
    });

    expect(result?.formulaPadrao).toBe("harris_benedict");
  });
});

describe("profileService.changePassword", () => {
  const SENHA_ATUAL = "senha-atual-123";

  async function hashAtual() {
    return argon2.hash(SENHA_ATUAL, { type: argon2.argon2id });
  }

  it("responde null quando a sessão não tem dono", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(
      service.changePassword(SESSION_ID, {
        senhaAtual: SENHA_ATUAL,
        senhaNova: "senha-nova-12345",
      }),
    ).resolves.toBeNull();
  });

  it("responde false quando a senha atual está incorreta", async () => {
    const senhaHash = await hashAtual();
    const updatePassword = vi.fn<
      (id: string, senhaHash: string) => Promise<undefined>
    >();
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findSenhaHash: async () => ({ id: OWNER_ID, senhaHash }),
        updatePassword: updatePassword as never,
      }),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(
      service.changePassword(SESSION_ID, {
        senhaAtual: "senha-errada-123",
        senhaNova: "senha-nova-12345",
      }),
    ).resolves.toBe(false);
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it("troca a senha, grava o hash novo e revoga as outras sessões", async () => {
    const senhaHash = await hashAtual();
    const updatePassword = vi.fn<
      (id: string, senhaHash: string) => Promise<undefined>
    >();
    const revokeSession = vi.fn(async () => 1);
    const serviceWithSpy = createProfileService({
      sessions: {
        ...sessionsMock(OWNER_ID),
        revokeSession,
      },
      nutritionists: nutritionistsMock({
        findSenhaHash: async () => ({ id: OWNER_ID, senhaHash }),
        updatePassword: updatePassword as never,
      }),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(
      serviceWithSpy.changePassword(SESSION_ID, {
        senhaAtual: SENHA_ATUAL,
        senhaNova: "senha-nova-12345",
      }),
    ).resolves.toBe(true);

    expect(updatePassword).toHaveBeenCalledTimes(1);
    const hashNovo = updatePassword.mock.calls[0]?.[1] as string;
    expect(hashNovo).not.toBe(SENHA_ATUAL);
    expect(await argon2.verify(hashNovo, "senha-nova-12345")).toBe(true);
    // Revoga as outras sessões, mas mantém a atual.
    expect(revokeSession).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      id: { not: SESSION_ID },
    });
  });

  it("limpa a troca obrigatória do reset do admin ao trocar a senha", async () => {
    const senhaHash = await hashAtual();
    const clearDeveTrocarSenha = vi.fn(async (id: string) => ({ id }));
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findSenhaHash: async () => ({ id: OWNER_ID, senhaHash }),
        clearDeveTrocarSenha: clearDeveTrocarSenha as never,
      }),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(
      service.changePassword(SESSION_ID, {
        senhaAtual: SENHA_ATUAL,
        senhaNova: "senha-nova-12345",
      }),
    ).resolves.toBe(true);
    expect(clearDeveTrocarSenha).toHaveBeenCalledWith(OWNER_ID);
  });
});

describe("createS3LogoStorage", () => {
  const previousBucket = process.env.S3_BUCKET;

  beforeEach(() => {
    process.env.S3_BUCKET = "bucket-teste";
  });

  afterEach(() => {
    if (previousBucket === undefined) delete process.env.S3_BUCKET;
    else process.env.S3_BUCKET = previousBucket;
  });

  function fakeClient(captured: unknown[]) {
    return {
      send: async (command: unknown) => {
        captured.push(command);
        return {};
      },
    } as unknown as S3Client;
  }

  function commandInput(command: unknown): Record<string, unknown> {
    return (command as { input: Record<string, unknown> }).input;
  }

  const pngBytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from("resto-do-png"),
  ]);
  const jpegBytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.from("resto-do-jpeg"),
  ]);
  const webpBytes = Buffer.concat([
    Buffer.from("RIFF"),
    Buffer.from([0x10, 0x00, 0x00, 0x00]),
    Buffer.from("WEBP"),
    Buffer.from("resto-do-webp"),
  ]);

  it("lança erro quando o bucket não está configurado", async () => {
    delete process.env.S3_BUCKET;
    const storage = createS3LogoStorage(fakeClient([]));

    await expect(
      storage.upload({
        nutritionistId: OWNER_ID,
        filename: "logo.png",
        mimetype: "image/png",
        body: pngBytes,
      })
    ).rejects.toThrow("S3_BUCKET não configurado para o upload de logo.");
  });

  it("lança erro quando o tipo da imagem não é permitido", async () => {
    const storage = createS3LogoStorage(fakeClient([]));

    await expect(
      storage.upload({
        nutritionistId: OWNER_ID,
        filename: "logo.gif",
        mimetype: "image/gif",
        body: Buffer.from("GIF89a"),
      })
    ).rejects.toThrow("Envie uma imagem PNG, JPEG ou WebP válida.");
  });

  it("recusa arquivo renomeado com conteúdo falso (HTML/SVG com script chamado de .png)", async () => {
    const captured: unknown[] = [];
    const storage = createS3LogoStorage(fakeClient(captured));

    await expect(
      storage.upload({
        nutritionistId: OWNER_ID,
        filename: "logo.png",
        mimetype: "image/png",
        body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      })
    ).rejects.toThrow("Envie uma imagem PNG, JPEG ou WebP válida.");
    expect(captured).toHaveLength(0);
  });

  it("recusa quando o conteúdo não bate com a extensão/mimetype declarados", async () => {
    const captured: unknown[] = [];
    const storage = createS3LogoStorage(fakeClient(captured));

    await expect(
      storage.upload({
        nutritionistId: OWNER_ID,
        filename: "logo.jpg",
        mimetype: "image/jpeg",
        body: pngBytes,
      })
    ).rejects.toThrow("Envie uma imagem PNG, JPEG ou WebP válida.");
    expect(captured).toHaveLength(0);
  });

  it("aceita WebP válido pelos magic bytes", async () => {
    const captured: unknown[] = [];
    const storage = createS3LogoStorage(fakeClient(captured));

    const key = await storage.upload({
      nutritionistId: OWNER_ID,
      filename: "logo.webp",
      mimetype: "image/webp",
      body: webpBytes,
    });

    expect(key).toMatch(/^logos\/owner-id\/[0-9a-f-]+\.webp$/);
    expect(commandInput(captured[0])["ContentType"]).toBe("image/webp");
  });

  it("lança erro quando a logo passa de 5 MB", async () => {
    const storage = createS3LogoStorage(fakeClient([]));

    await expect(
      storage.upload({
        nutritionistId: OWNER_ID,
        filename: "logo.png",
        mimetype: "image/png",
        body: Buffer.alloc(5 * 1024 * 1024 + 1),
      })
    ).rejects.toThrow("A logo deve ter no máximo 5 MB.");
  });

  it("envia o arquivo ao S3 e devolve a chave gerada", async () => {
    const captured: unknown[] = [];
    const storage = createS3LogoStorage(fakeClient(captured));

    const key = await storage.upload({
      nutritionistId: OWNER_ID,
      filename: "logo.jpg",
      mimetype: "image/jpeg",
      body: jpegBytes,
    });

    expect(key).toMatch(/^logos\/owner-id\/[0-9a-f-]+\.jpg$/);
    expect(captured).toHaveLength(1);
    const input = commandInput(captured[0]);
    expect(input["Bucket"]).toBe("bucket-teste");
    expect(input["Key"]).toBe(key);
    expect(input["ContentType"]).toBe("image/jpeg");
    expect(input["Body"]).toEqual(jpegBytes);
  });

  it("download devolve o Content-Type do conteúdo validado, não da extensão da chave", async () => {
    const client = {
      send: async () => ({ Body: Readable.from([pngBytes]) }),
    } as unknown as S3Client;
    const storage = createS3LogoStorage(client);

    const result = await storage.download("logos/owner-id/logo.jpg");

    expect(result?.contentType).toBe("image/png");
    expect(result?.body).toEqual(pngBytes);
  });

  it("download não serve objeto antigo com conteúdo que não é imagem aceita", async () => {
    const client = {
      send: async () => ({
        Body: Readable.from([Buffer.from("<html><script>alert(1)</script></html>")]),
      }),
    } as unknown as S3Client;
    const storage = createS3LogoStorage(client);

    await expect(storage.download("logos/owner-id/logo.png")).resolves.toBeNull();
  });
});

describe("profileService — auditoria", () => {
  function serviceWithAudit(overrides: {
    nutritionists?: Partial<NutritionistRepository>;
    sessions?: SessionRepository;
  } = {}) {
    const record = vi.fn(async () => {});
    const service = createProfileService({
      sessions: overrides.sessions ?? sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(overrides.nutritionists),
      settings: settingsMock(),
      storage: storageMock(),
      audit: { record },
    });
    return { service, record };
  }

  it("registra a atualização do perfil com o nome", async () => {
    const { service, record } = serviceWithAudit({
      nutritionists: {
        updateProfile: async () => ({
          id: OWNER_ID,
          email: EMAIL,
          nome: "Maria Souza",
          prefixoNome: null,
          crn: "CRN-1",
          logoPath: null,
          papel: "NUTRICIONISTA",
          deletadoEm: null,
          restauradaEm: null,
        }),
      },
    });

    const result = await service.updateProfile(SESSION_ID, { nome: "Maria Souza" });
    expect(result?.nome).toBe("Maria Souza");
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "PERFIL_ATUALIZADO",
      entidade: "perfil",
      entidadeId: OWNER_ID,
      detalhes: "Maria Souza",
    });
  });

  it("registra a troca de senha sem guardar nenhum dado da senha", async () => {
    const senhaHash = await argon2.hash("senha-atual-123", { type: argon2.argon2id });
    const { service, record } = serviceWithAudit({
      nutritionists: {
        findSenhaHash: async () => ({ id: OWNER_ID, senhaHash }),
        updatePassword: async () => undefined as never,
      },
    });

    const result = await service.changePassword(SESSION_ID, {
      senhaAtual: "senha-atual-123",
      senhaNova: "senha-nova-12345",
    });
    expect(result).toBe(true);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "SENHA_ALTERADA",
      entidade: "perfil",
      entidadeId: OWNER_ID,
    });
  });

  it("registra as configurações alteradas com os rótulos dos campos", async () => {
    const { service, record } = serviceWithAudit();

    const result = await service.updateSettings(SESSION_ID, {
      formulaPadrao: "harris_benedict",
      timezone: "America/Recife",
    });
    expect(result).not.toBeNull();
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "CONFIGURACOES_ATUALIZADAS",
      entidade: "configuracoes",
      entidadeId: OWNER_ID,
      detalhes:
        "Fórmula padrão: Mifflin → Harris Benedict; Fuso horário: America/Sao_Paulo → America/Recife",
    });
  });

  it("não registra auditoria quando a atualização não muda nada", async () => {
    const { service, record } = serviceWithAudit();

    await service.updateSettings(SESSION_ID, {
      formulaPadrao: "mifflin",
    });
    expect(record).not.toHaveBeenCalled();
  });

  it("registra só o campo que mudou quando a tela envia o formulário inteiro", async () => {
    const { service, record } = serviceWithAudit();

    await service.updateSettings(SESSION_ID, {
      ...DEFAULT_SETTINGS,
      timezone: "America/Recife",
    });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "CONFIGURACOES_ATUALIZADAS",
      entidade: "configuracoes",
      entidadeId: OWNER_ID,
      detalhes: "Fuso horário: America/Sao_Paulo → America/Recife",
    });
  });

  it("registra só o lembrete alterado, com o subcampo que mudou", async () => {
    const { service, record } = serviceWithAudit();

    await service.updateSettings(SESSION_ID, {
      lembretes: {
        ...DEFAULT_SETTINGS.lembretes,
        consulta: {
          ...DEFAULT_SETTINGS.lembretes.consulta,
          canal: "ambos",
        },
      },
    });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "CONFIGURACOES_ATUALIZADAS",
      entidade: "configuracoes",
      entidadeId: OWNER_ID,
      detalhes:
        "Lembretes — Consulta: canal Apenas no sistema → No e-mail e sistema",
    });
  });

  it("registra o envio e a remoção da logo", async () => {
    const { service, record } = serviceWithAudit();

    await service.uploadLogo(SESSION_ID, {
      filename: "logo.png",
      mimetype: "image/png",
      body: Buffer.from("x"),
    });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "LOGO_ENVIADA",
      entidade: "logo",
      entidadeId: OWNER_ID,
    });

    await service.removeLogo(SESSION_ID);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "LOGO_REMOVIDA",
      entidade: "logo",
      entidadeId: OWNER_ID,
    });
  });
});

describe("profileService.getAcesso", () => {
  function serviceWithRow(
    row: {
      id: string;
      nome: string;
      prefixoNome: "dr" | "dra" | null;
      email: string;
      crn: string | null;
      papel: "NUTRICIONISTA" | "ADMINISTRADOR";
      bloqueadoEm: Date | null;
      bloqueioMotivo: string | null;
      deveTrocarSenhaEm: Date | null;
      deletadoEm: Date | null;
      ultimoLoginEm: Date | null;
      restauradaEm: Date | null;
      criadoEm: Date;
      atualizadoEm: Date;
      assinatura: {
        planoId: string;
        status: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
        currentPeriodEnd: Date | null;
        cancelAtPeriodEnd: boolean;
        cancelamentoMotivo: string | null;
        trialInicioEm: Date | null;
        trialFimEm: Date | null;
      } | null;
    } | null,
    cobrancaConfigurada = false
  ) {
    return createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findWithSubscription: async () => row,
      }),
      settings: settingsMock(),
      storage: storageMock(),
      cobrancaConfigurada,
    });
  }

  const baseRow = {
    id: OWNER_ID,
    nome: "Maria",
    prefixoNome: null,
    email: EMAIL,
    crn: "CRN-1",
    papel: "NUTRICIONISTA" as const,
    bloqueadoEm: null,
    bloqueioMotivo: null,
    deveTrocarSenhaEm: null,
    deletadoEm: null,
    ultimoLoginEm: null,
    restauradaEm: null,
    criadoEm: new Date(),
    atualizadoEm: new Date(),
    assinatura: {
      planoId: "unico",
      status: "ativa" as const,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      cancelamentoMotivo: null,
      trialInicioEm: null,
      trialFimEm: null,
    },
  };

  it("responde null quando a sessão não tem dono", async () => {
    const service = createProfileService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    await expect(service.getAcesso(SESSION_ID)).resolves.toBeNull();
  });

  it("devolve acesso limpo para usuário sem bloqueio e assinatura ativa", async () => {
    const service = serviceWithRow(baseRow);

    await expect(service.getAcesso(SESSION_ID)).resolves.toEqual({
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

  it("devolve bloqueado quando o usuário está bloqueado", async () => {
    const service = serviceWithRow({
      ...baseRow,
      bloqueadoEm: new Date("2026-12-10T10:00:00.000Z"),
      bloqueioMotivo: "Uso indevido da conta.",
      deveTrocarSenhaEm: null,
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
    });

    await expect(service.getAcesso(SESSION_ID)).resolves.toEqual({
      bloqueado: true,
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

  it("devolve assinaturaCancelada quando a assinatura está cancelada", async () => {
    const service = serviceWithRow({
      ...baseRow,
      assinatura: {
        planoId: "unico",
        status: "cancelada" as const,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: "Inadimplência reiterada.",
        trialInicioEm: null,
        trialFimEm: null,
      },
    });

    await expect(service.getAcesso(SESSION_ID)).resolves.toEqual({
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
  });

  it("devolve deveTrocarSenha quando a senha foi resetada pelo admin", async () => {
    const service = serviceWithRow({
      ...baseRow,
      deveTrocarSenhaEm: new Date("2026-12-11T10:00:00.000Z"),
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
    });

    await expect(service.getAcesso(SESSION_ID)).resolves.toEqual({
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

  it("com Asaas configurado, atraso na tolerância e cancelada vão no acesso", async () => {
    const DIA = 24 * 60 * 60 * 1000;
    const tolerancia = serviceWithRow(
      {
        ...baseRow,
        assinatura: {
          planoId: "unico",
          status: "inadimplente" as const,
          currentPeriodEnd: new Date(Date.now() - 3 * DIA),
          cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
        },
      },
      true,
    );
    await expect(tolerancia.getAcesso(SESSION_ID)).resolves.toMatchObject({
      somenteLeitura: false,
      acessoAssinatura: "tolerancia",
      diasRestantesTolerancia: 4,
    });

    const cancelada = serviceWithRow(
      {
        ...baseRow,
        assinatura: {
          planoId: "unico",
          status: "cancelada" as const,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
        },
      },
      true,
    );
    await expect(cancelada.getAcesso(SESSION_ID)).resolves.toMatchObject({
      somenteLeitura: true,
      acessoAssinatura: "somente_leitura",
      motivoSomenteLeitura: "cancelada",
    });
  });
});

describe("profileService em modo persona", () => {
  const ADMIN_ID = "admin-id";
  const ALVO_ID = "00000000-0000-4000-8000-000000000010";

  function nutritionistsEmPersona(
    overrides: Partial<NutritionistRepository> = {},
  ) {
    return nutritionistsMock({
      findProfile: async (id: string) => {
        if (id === ADMIN_ID)
          return {
            id: ADMIN_ID,
            email: "admin@salgaapp.local",
            nome: "Admin",
            prefixoNome: null,
            crn: null,
            logoPath: null,
            papel: "ADMINISTRADOR" as const,
            deletadoEm: null,
            restauradaEm: null,
          };
        if (id === ALVO_ID)
          return {
            id: ALVO_ID,
            email: "ana@example.com",
            nome: "Ana Souza",
            prefixoNome: "dra" as const,
            crn: "CRN-3 12345",
            logoPath: null,
            papel: "NUTRICIONISTA" as const,
            deletadoEm: null,
            restauradaEm: null,
          };
        return null;
      },
      ...overrides,
    });
  }

  function serviceEmPersona(
    record = vi.fn(async () => {}),
    sessionsOwner: string | null = ADMIN_ID,
  ) {
    return {
      service: createProfileService({
        sessions: sessionsMock(sessionsOwner),
        nutritionists: nutritionistsEmPersona(),
        settings: settingsMock(),
        storage: storageMock(),
        audit: { record },
      }),
      record,
    };
  }

  it("getProfile devolve o perfil do alvo", async () => {
    const { service } = serviceEmPersona();

    const result = await service.getProfile(SESSION_ID, ALVO_ID);

    expect(result).toEqual({
      id: ALVO_ID,
      email: "ana@example.com",
      nome: "Ana Souza",
      prefixoNome: "dra",
      crn: "CRN-3 12345",
      role: "NUTRICIONISTA",
      logoPath: null,
    });
  });

  it("updateProfile atualiza o alvo e audita no id do admin", async () => {
    const { record } = serviceEmPersona();
    const updateProfile = vi.fn(async (_id: string, data: { nome?: string }) => ({
      id: ALVO_ID,
      email: "ana@example.com",
      nome: data.nome ?? "Ana Souza",
      crn: "CRN-3 12345",
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
      deletadoEm: null,
      restauradaEm: null,
    }));
    const serviceComUpdate = createProfileService({
      sessions: sessionsMock(ADMIN_ID),
      nutritionists: nutritionistsEmPersona({
        updateProfile,
      } as never),
      settings: settingsMock(),
      storage: storageMock(),
      audit: { record },
    });

    const result = await serviceComUpdate.updateProfile(
      SESSION_ID,
      { nome: "Ana Souza Lima" },
      ALVO_ID,
    );

    expect(result?.nome).toBe("Ana Souza Lima");
    expect(updateProfile).toHaveBeenCalledWith(ALVO_ID, {
      nome: "Ana Souza Lima",
    });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: ADMIN_ID,
      acao: "PERFIL_ATUALIZADO",
      entidade: "perfil",
      entidadeId: ALVO_ID,
      detalhes: "Ana Souza Lima — em modo persona, em nome de Ana Souza",
    });
  });

  it("getSettings devolve as configurações do alvo", async () => {
    const findSettings = vi.fn(async () => ({
      ...DEFAULT_SETTINGS,
      valorConsultaBase: 250,
    }));
    const service = createProfileService({
      sessions: sessionsMock(ADMIN_ID),
      nutritionists: nutritionistsEmPersona(),
      settings: settingsMock({ findSettings }),
      storage: storageMock(),
    });

    const result = await service.getSettings(SESSION_ID, ALVO_ID);

    expect(findSettings).toHaveBeenCalledWith(ALVO_ID);
    expect(result?.valorConsultaBase).toBe(250);
  });

  it("rejeita persona quando quem chama não é administrador", async () => {
    const { service } = serviceEmPersona(vi.fn(async () => {}), OWNER_ID);

    await expect(service.getProfile(SESSION_ID, ALVO_ID)).resolves.toBeNull();
  });
});
