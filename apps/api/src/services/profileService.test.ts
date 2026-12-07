import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { S3Client } from "@aws-sdk/client-s3";
import { DEFAULT_ACTIVITY_FACTORS } from "@salgaapp/shared";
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
    updatePassword: async () => ({
      id: OWNER_ID,
      email: EMAIL,
      senhaHash: "hash",
      nome: "Maria",
      crn: null,
      papel: "NUTRICIONISTA",
      criadoEm: new Date(),
      atualizadoEm: new Date(),
    }),
    findProfile: async () => ({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      crn: "CRN-1",
      papel: "NUTRICIONISTA",
    }),
    updateProfile: async () => ({
      id: OWNER_ID,
      email: EMAIL,
      nome: "Maria",
      crn: "CRN-1",
      papel: "NUTRICIONISTA",
    }),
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
    findSettings: async () => ({
      formulaPadrao: "mifflin",
      fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
    }),
    updateSettings: async () => ({
      formulaPadrao: "mifflin",
      fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
    }),
    ...overrides,
  };
}

function storageMock(key = "logos/owner-id/logo.jpg"): LogoStorage {
  return {
    upload: async () => key,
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
      crn: "CRN-1",
      role: "NUTRICIONISTA",
      logoPath: null,
    });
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
          crn: "CRN-1",
          papel: "NUTRICIONISTA",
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
      crn: "CRN-1",
      role: "NUTRICIONISTA",
      logoPath: null,
    });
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
        file: Readable.from([Buffer.from("x")]),
      })
    ).resolves.toBeNull();
  });

  it("delega o upload ao storage com o id do nutricionista", async () => {
    const uploaded: Array<{
      nutritionistId: string;
      filename: string;
      mimetype: string;
    }> = [];
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: {
        upload: async (input) => {
          uploaded.push(input);
          return "logos/owner-id/nova-logo.png";
        },
      },
    });

    const result = await service.uploadLogo(SESSION_ID, {
      filename: "logo.png",
      mimetype: "image/png",
      file: Readable.from([Buffer.from("x")]),
    });

    expect(result).toBe("logos/owner-id/nova-logo.png");
    expect(uploaded).toHaveLength(1);
    expect(uploaded[0]?.nutritionistId).toBe(OWNER_ID);
    expect(uploaded[0]?.filename).toBe("logo.png");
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

  it("devolve as configurações com os fatores padrão", async () => {
    const service = createProfileService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(),
      settings: settingsMock(),
      storage: storageMock(),
    });

    const result = await service.getSettings(SESSION_ID);

    expect(result).toEqual({
      formulaPadrao: "mifflin",
      fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
    });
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
          formulaPadrao: "harris_benedict",
          fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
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

  it("lança erro quando o bucket não está configurado", async () => {
    delete process.env.S3_BUCKET;
    const storage = createS3LogoStorage(fakeClient([]));

    await expect(
      storage.upload({
        nutritionistId: OWNER_ID,
        filename: "logo.png",
        mimetype: "image/png",
        file: Readable.from([Buffer.from("x")]),
      })
    ).rejects.toThrow("S3_BUCKET e um tipo de imagem válido são obrigatórios.");
  });

  it("lança erro quando o tipo da imagem não é permitido", async () => {
    const storage = createS3LogoStorage(fakeClient([]));

    await expect(
      storage.upload({
        nutritionistId: OWNER_ID,
        filename: "logo.gif",
        mimetype: "image/gif",
        file: Readable.from([Buffer.from("x")]),
      })
    ).rejects.toThrow("S3_BUCKET e um tipo de imagem válido são obrigatórios.");
  });

  it("lança erro quando a logo passa de 5 MB", async () => {
    const storage = createS3LogoStorage(fakeClient([]));

    await expect(
      storage.upload({
        nutritionistId: OWNER_ID,
        filename: "logo.png",
        mimetype: "image/png",
        file: Readable.from([Buffer.alloc(5 * 1024 * 1024 + 1)]),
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
      file: Readable.from([Buffer.from("conteudo-da-logo")]),
    });

    expect(key).toMatch(/^logos\/owner-id\/[0-9a-f-]+\.jpg$/);
    expect(captured).toHaveLength(1);
    const input = commandInput(captured[0]);
    expect(input["Bucket"]).toBe("bucket-teste");
    expect(input["Key"]).toBe(key);
    expect(input["ContentType"]).toBe("image/jpeg");
    expect((input["Body"] as Buffer).toString()).toBe("conteudo-da-logo");
  });
});
