import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import argon2 from "argon2";
import { randomUUID } from "node:crypto";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { SettingsRepository } from "../repositories/settingsRepository.js";
import { ChangePasswordInput, NutritionistUpdate, SettingsUpdate, type User } from "@salgaapp/shared";

const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);

export type LogoUpload = {
  filename: string;
  mimetype: string;
  file: NodeJS.ReadableStream;
};

export type LogoStorage = {
  upload: (input: { nutritionistId: string; filename: string; mimetype: string; file: NodeJS.ReadableStream }) => Promise<string>;
};

export function createS3LogoStorage(client = new S3Client({ region: process.env.AWS_REGION ?? process.env.AWS_DEFAULT_REGION })) {
  return {
    async upload(input: LogoUpload & { nutritionistId: string }): Promise<string> {
      const extension = allowedTypes.get(input.mimetype);
      const bucket = process.env.S3_BUCKET;
      if (!extension || !bucket) throw new Error("S3_BUCKET e um tipo de imagem válido são obrigatórios.");
      const body = await streamToBuffer(input.file);
      if (body.byteLength > MAX_LOGO_BYTES) throw new Error("A logo deve ter no máximo 5 MB.");
      const key = `logos/${input.nutritionistId}/${randomUUID()}.${extension}`;
      await client.send(new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: input.mimetype
      }));
      return key;
    }
  } satisfies LogoStorage;
}

type ProfileServiceDependencies = {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
  settings: SettingsRepository;
  storage?: LogoStorage;
};

export function createProfileService({
  sessions,
  nutritionists,
  settings,
  storage = createS3LogoStorage(),
}: ProfileServiceDependencies) {
  return {
    async getProfile(sessionId: string): Promise<User | null> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return null;
      const profile = await nutritionists.findProfile(nutritionistId);
      return profile ? toUser(profile) : null;
    },

    async updateProfile(sessionId: string, data: NutritionistUpdate) {
      const nutritionistId = await sessions.findSessionOwner(sessionId);

      if (!nutritionistId) return null;

      const result = await nutritionists.updateProfile(nutritionistId, data);

      return toUser(result);
    },

    /**
     * Troca de senha: verifica a senha atual e grava o hash Argon2 da nova.
     * Revoga as outras sessões (a atual continua válida). Retorna null sem
     * sessão, false com a senha atual incorreta e true quando troca.
     */
    async changePassword(
      sessionId: string,
      input: ChangePasswordInput,
    ): Promise<boolean | null> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return null;

      const credentials = await nutritionists.findSenhaHash(nutritionistId);
      if (!credentials) return null;

      const currentOk = await argon2.verify(credentials.senhaHash, input.senhaAtual);
      if (!currentOk) return false;

      const senhaHash = await argon2.hash(input.senhaNova, {
        type: argon2.argon2id,
      });
      await nutritionists.updatePassword(nutritionistId, senhaHash);
      await sessions.revokeSession({
        nutricionistaId: nutritionistId,
        id: { not: sessionId },
      });
      return true;
    },

    async uploadLogo(sessionId: string, input: LogoUpload) {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return null;

      return storage.upload({ ...input, nutritionistId });
    },

    async getSettings(sessionId: string) {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      return nutritionistId ? settings.findSettings(nutritionistId) : null;
    },

    async updateSettings(sessionId: string, data: SettingsUpdate) {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      return nutritionistId ? settings.updateSettings(nutritionistId, data) : null;
    }
  };
}

// Todo: padronizar em um idioma só
// O banco guarda `papel` (enum PapelNutricionista); na API e no web o
// campo se chama `role` (ver `User` no shared). Não há coluna de logo no
// banco, então `logoPath` é sempre null até existir persistência de logo.
function toUser(profile: {
  id: string;
  email: string;
  nome: string;
  crn: string | null;
  papel: "NUTRICIONISTA" | "ADMINISTRADOR";
}): User {
  return {
    id: profile.id,
    nome: profile.nome,
    email: profile.email,
    role: profile.papel,
    crn: profile.crn,
    logoPath: null,
  };
}

async function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string | Uint8Array));
    if (chunks.reduce((total, item) => total + item.byteLength, 0) > MAX_LOGO_BYTES) {
      throw new Error("A logo deve ter no máximo 5 MB.");
    }
  }
  return Buffer.concat(chunks);
}

export type ProfileService = ReturnType<typeof createProfileService>;
