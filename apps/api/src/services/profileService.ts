import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import argon2 from "argon2";
import { randomUUID } from "node:crypto";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { SettingsRepository } from "../repositories/settingsRepository.js";
import { ChangePasswordInput, DEFAULT_SETTINGS, NutritionistUpdate, SettingsUpdate, nomeComPrefixo, type PrefixoNome, type User } from "@salgaapp/shared";
import type { AuditRecorder } from "./auditService.js";
import { descreverAlteracoesConfiguracoes } from "./auditDetails.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";

const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);
const contentTypeByExtension = new Map([
  ["jpg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
]);

export type LogoUpload = {
  filename: string;
  mimetype: string;
  file: NodeJS.ReadableStream;
};

export type LogoDownload = {
  body: Buffer;
  contentType: string;
};

export type LogoStorage = {
  upload: (input: { nutritionistId: string; filename: string; mimetype: string; file: NodeJS.ReadableStream }) => Promise<string>;
  download: (key: string) => Promise<LogoDownload | null>;
  remove: (key: string) => Promise<void>;
};

export function createS3LogoStorage(client = new S3Client({ region: process.env.AWS_REGION ?? process.env.AWS_DEFAULT_REGION })) {
  const bucket = () => {
    const value = process.env.S3_BUCKET;
    if (!value) throw new Error("S3_BUCKET e um tipo de imagem válido são obrigatórios.");
    return value;
  };

  return {
    async upload(input: LogoUpload & { nutritionistId: string }): Promise<string> {
      const extension = allowedTypes.get(input.mimetype);
      const bucketName = bucket();
      if (!extension) throw new Error("S3_BUCKET e um tipo de imagem válido são obrigatórios.");
      const body = await streamToBuffer(input.file);
      if (body.byteLength > MAX_LOGO_BYTES) throw new Error("A logo deve ter no máximo 5 MB.");
      const key = `logos/${input.nutritionistId}/${randomUUID()}.${extension}`;
      await client.send(new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: body,
        ContentType: input.mimetype
      }));
      return key;
    },

    async download(key: string): Promise<LogoDownload | null> {
      const extension = key.split(".").pop() ?? "";
      const contentType = contentTypeByExtension.get(extension) ?? "application/octet-stream";
      try {
        const response = await client.send(new GetObjectCommand({
          Bucket: bucket(),
          Key: key,
        }));
        if (!response.Body) return null;
        const body = await streamToBuffer(response.Body as NodeJS.ReadableStream);
        return { body, contentType };
      } catch {
        return null;
      }
    },

    async remove(key: string): Promise<void> {
      try {
        await client.send(new DeleteObjectCommand({
          Bucket: bucket(),
          Key: key,
        }));
      } catch {
        // Remoção do objeto é best-effort: a coluna já foi limpa.
      }
    },
  } satisfies LogoStorage;
}

type ProfileServiceDependencies = {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
  settings: SettingsRepository;
  storage?: LogoStorage;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
};

export function createProfileService({
  sessions,
  nutritionists,
  settings,
  storage = createS3LogoStorage(),
  audit,
}: ProfileServiceDependencies) {
  return {
    // Espelho do modo persona (ver docs/decisoes.md): com o header, o
    // perfil e o acesso são os do nutricionista-alvo. Sem sessão ou com
    // persona inválida, null — o controller responde 404/401 e nunca cai
    // de volta para os dados do dono da sessão.
    async getProfile(sessionId: string, personaAlvoId?: string | null): Promise<User | null> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return null;
      const nutritionistId = dono.ownerId;
      const profile = await nutritionists.findProfile(nutritionistId);
      return profile ? toUser(profile) : null;
    },

    // Acesso do usuário da sessão (ver docs/decisoes.md): lido pelo
    // GET /me a cada carregamento do app logado. O bloqueio vale mesmo
    // com sessão válida — a sessão de um usuário bloqueado é revogada
    // no bloqueio, e este é o segundo portão (corrida ou sessão antiga).
    async getAcesso(sessionId: string, personaAlvoId?: string | null): Promise<{
      bloqueado: boolean;
      assinaturaCancelada: boolean;
      deveTrocarSenha: boolean;
    } | null> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return null;
      const nutritionistId = dono.ownerId;
      const row = await nutritionists.findWithSubscription(nutritionistId);
      if (!row) return null;
      return {
        bloqueado: row.bloqueadoEm !== null,
        assinaturaCancelada: row.assinatura?.status === "cancelada",
        deveTrocarSenha: row.deveTrocarSenhaEm !== null,
      };
    },

    async updateProfile(sessionId: string, data: NutritionistUpdate, personaAlvoId?: string | null) {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return null;
      const nutritionistId = dono.ownerId;

      const result = await nutritionists.updateProfile(nutritionistId, data);

      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PERFIL_ATUALIZADO",
        entidade: "perfil",
        entidadeId: nutritionistId,
        detalhes: comDetalhesPersona(dono, nomeComPrefixo(result.nome, result.prefixoNome)),
      });
      return toUser(result);
    },

    /**
     * Troca de senha: verifica a senha atual e grava o hash Argon2 da nova.
     * Revoga as outras sessões (a atual continua válida). Retorna null sem
     * sessão, false com a senha atual incorreta e true quando troca.
     * Bloqueada em modo persona no controller (ver personaHeader.ts): o
     * admin nunca troca a senha do nutricionista-alvo.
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
      // Troca bem-sucedida limpa a troca obrigatória de um eventual
      // reset do admin — só aqui a flag é limpa (ver docs/decisoes.md).
      await nutritionists.clearDeveTrocarSenha(nutritionistId);
      await sessions.revokeSession({
        nutricionistaId: nutritionistId,
        id: { not: sessionId },
      });
      await audit?.record({
        nutricionistaId: nutritionistId,
        acao: "SENHA_ALTERADA",
        entidade: "perfil",
        entidadeId: nutritionistId,
      });
      return true;
    },

    /**
     * Envia a logo para o S3 e grava a chave no perfil. Retorna a chave
     * gravada, ou null sem sessão. A chave antiga, se houver, é removida
     * do bucket (best-effort) para não acumular arquivos órfãos.
     * Bloqueado em modo persona no controller (ver personaHeader.ts).
     */
    async uploadLogo(sessionId: string, input: LogoUpload) {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return null;

      const profile = await nutritionists.findProfile(nutritionistId);
      const key = await storage.upload({ ...input, nutritionistId });
      await nutritionists.updateLogoPath(nutritionistId, key);
      if (profile?.logoPath) await storage.remove(profile.logoPath);
      await audit?.record({
        nutricionistaId: nutritionistId,
        acao: "LOGO_ENVIADA",
        entidade: "logo",
        entidadeId: nutritionistId,
      });
      return key;
    },

    /** Bytes da logo com o content-type, ou null sem sessão, sem logo ou sem o objeto. Em persona, a logo do alvo. */
    async getLogo(sessionId: string, personaAlvoId?: string | null): Promise<LogoDownload | null> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return null;
      const nutritionistId = dono.ownerId;
      const profile = await nutritionists.findProfile(nutritionistId);
      if (!profile?.logoPath) return null;
      return storage.download(profile.logoPath);
    },

    /** Remove a logo: limpa a coluna e apaga o objeto do bucket (best-effort). */
    async removeLogo(sessionId: string): Promise<boolean> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return false;
      const profile = await nutritionists.findProfile(nutritionistId);
      await nutritionists.updateLogoPath(nutritionistId, null);
      if (profile?.logoPath) await storage.remove(profile.logoPath);
      await audit?.record({
        nutricionistaId: nutritionistId,
        acao: "LOGO_REMOVIDA",
        entidade: "logo",
        entidadeId: nutritionistId,
      });
      return true;
    },

    async getSettings(sessionId: string, personaAlvoId?: string | null) {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return null;
      const nutritionistId = dono.ownerId;
      return nutritionistId ? settings.findSettings(nutritionistId) : null;
    },

    async updateSettings(sessionId: string, data: SettingsUpdate, personaAlvoId?: string | null) {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return null;
      const nutritionistId = dono.ownerId;
      // A tela envia o formulário inteiro no PATCH: o detalhe da auditoria
      // é o diff contra o que estava gravado, não a lista de campos enviados
      // (que mostraria todas as opções mesmo sem nenhuma mudança real).
      const antes = (await settings.findSettings(nutritionistId)) ?? DEFAULT_SETTINGS;
      const result = await settings.updateSettings(nutritionistId, data);
      const detalhes = descreverAlteracoesConfiguracoes(antes, data);
      if (detalhes) {
        await audit?.record({
          nutricionistaId: dono.auditId,
          acao: "CONFIGURACOES_ATUALIZADAS",
          entidade: "configuracoes",
          entidadeId: nutritionistId,
          detalhes: comDetalhesPersona(dono, detalhes),
        });
      }
      return result;
    }
  };
}

// Todo: padronizar em um idioma só
// O banco guarda `papel` (enum PapelNutricionista); na API e no web o
// campo se chama `role` (ver `User` no shared). A logo é a chave do
// arquivo no S3, gravada em `logo_path` (`POST /me/logo`).
function toUser(profile: {
  id: string;
  email: string;
  nome: string;
  prefixoNome: PrefixoNome | null;
  crn: string | null;
  logoPath: string | null;
  papel: "NUTRICIONISTA" | "ADMINISTRADOR";
}): User {
  return {
    id: profile.id,
    nome: profile.nome,
    prefixoNome: profile.prefixoNome,
    email: profile.email,
    role: profile.papel,
    crn: profile.crn,
    logoPath: profile.logoPath,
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
