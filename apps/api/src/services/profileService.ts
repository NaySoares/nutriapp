import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import argon2 from "argon2";
import { randomUUID } from "node:crypto";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { SettingsRepository } from "../repositories/settingsRepository.js";
import { ChangePasswordInput, DEFAULT_SETTINGS, NutritionistUpdate, SettingsUpdate, nomeComPrefixo, type CadastroNutricionista, type CadastroUpdate, type PrefixoNome, type User } from "@salgaapp/shared";
import type { AuditRecorder } from "./auditService.js";
import { descreverAlteracoesConfiguracoes } from "./auditDetails.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";
import {
  acessoAssinaturaParaResposta,
  avaliarAcessoAssinatura,
  cobrancaAsaasConfigurada,
} from "./acessoAssinatura.js";

const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);

/**
 * Erro de validação do upload cuja mensagem é segura para o cliente
 * (formato/tamanho). Qualquer outro erro (ex.: bucket não configurado,
 * falha do S3) é interno: o controller devolve mensagem genérica e o
 * detalhe fica só no log do servidor (B1).
 */
export class LogoUploadError extends Error {}

/**
 * Formato real da imagem pelos magic bytes (M7), ou null se o conteúdo
 * não for PNG, JPEG ou WebP. SVG não é aceito (é XML e pode embutir
 * script): cai em null como qualquer outro conteúdo. A extensão e o
 * mimetype declarados pelo cliente não provam nada — quem decide é o
 * conteúdo.
 */
export function detectLogoType(body: Buffer): { mimetype: string; extension: string } | null {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (body.byteLength >= png.length && png.every((byte, index) => body[index] === byte)) {
    return { mimetype: "image/png", extension: "png" };
  }
  if (body.byteLength >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) {
    return { mimetype: "image/jpeg", extension: "jpg" };
  }
  if (
    body.byteLength >= 12 &&
    body.toString("ascii", 0, 4) === "RIFF" &&
    body.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { mimetype: "image/webp", extension: "webp" };
  }
  return null;
}

export type LogoUpload = {
  filename: string;
  mimetype: string;
  // Bytes já lidos pelo controller dentro da iteração do multipart.
  // Guardar o stream para ler depois trava a requisição: o busboy só
  // avança para a próxima parte quando o arquivo é consumido.
  body: Buffer;
};

export type LogoDownload = {
  body: Buffer;
  contentType: string;
};

export type LogoStorage = {
  upload: (input: { nutritionistId: string; filename: string; mimetype: string; body: Buffer }) => Promise<string>;
  download: (key: string) => Promise<LogoDownload | null>;
  remove: (key: string) => Promise<void>;
};

// Timeout de cada operação no S3: sem ele, uma falha de rede/credencial
// pode segurar a requisição por minutos nos retries do SDK e o front
// só vê timeout, sem log útil no servidor.
const S3_TIMEOUT_MS = 10_000;

export function createS3LogoStorage(
  client = new S3Client({
    // AWS_REGION é a região do bucket da logo; SES_REGION entra como
    // reserva porque as duas vivem na mesma conta/região hoje.
    region:
      process.env.AWS_REGION ??
      process.env.AWS_DEFAULT_REGION ??
      process.env.SES_REGION,
    maxAttempts: 2,
  })
) {
  const bucket = () => {
    const value = process.env.S3_BUCKET;
    if (!value) throw new Error("S3_BUCKET não configurado para o upload de logo.");
    return value;
  };

  return {
    async upload(input: LogoUpload & { nutritionistId: string }): Promise<string> {
      const body = input.body;
      if (body.byteLength > MAX_LOGO_BYTES) {
        throw new LogoUploadError("A logo deve ter no máximo 5 MB.");
      }
      // M7: o conteúdo precisa ser de fato PNG/JPEG/WebP e bater com o
      // mimetype e a extensão declarados — arquivo renomeado (ex.: HTML
      // ou SVG com script chamado de logo.png) é recusado aqui, antes
      // de qualquer acesso ao bucket.
      const detected = detectLogoType(body);
      const declaredExtension = input.filename.split(".").pop()?.toLowerCase() ?? "";
      const extensionMatches =
        detected !== null &&
        (declaredExtension === detected.extension ||
          (detected.extension === "jpg" && declaredExtension === "jpeg"));
      if (!detected || detected.mimetype !== input.mimetype || !allowedTypes.has(input.mimetype) || !extensionMatches) {
        throw new LogoUploadError("Envie uma imagem PNG, JPEG ou WebP válida.");
      }
      const key = `logos/${input.nutritionistId}/${randomUUID()}.${detected.extension}`;
      await client.send(
        new PutObjectCommand({
          Bucket: bucket(),
          Key: key,
          Body: body,
          ContentType: detected.mimetype
        }),
        { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) }
      );
      return key;
    },

    async download(key: string): Promise<LogoDownload | null> {
      try {
        const response = await client.send(
          new GetObjectCommand({
            Bucket: bucket(),
            Key: key,
          }),
          { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) }
        );
        if (!response.Body) return null;
        const body = await streamToBuffer(response.Body as NodeJS.ReadableStream);
        // B8/M7: o Content-Type sai do conteúdo validado, não da
        // extensão da chave. Objeto antigo com conteúdo que não é
        // imagem aceita não é servido.
        const detected = detectLogoType(body);
        if (!detected) return null;
        return { body, contentType: detected.mimetype };
      } catch {
        return null;
      }
    },

    async remove(key: string): Promise<void> {
      // Lança em falha de propósito: a fila de exclusão da retenção
      // depende do erro para manter a linha e tentar de novo na
      // próxima passada. Quem troca/remove a logo na tela trata
      // como best-effort no chamador.
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket(),
          Key: key,
        }),
        { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) }
      );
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
  // Opcional: sem ele vale a presença da chave do Asaas no ambiente
  // (bloqueio sem pagar só com a cobrança configurada).
  cobrancaConfigurada?: boolean;
};

export function createProfileService({
  sessions,
  nutritionists,
  settings,
  storage = createS3LogoStorage(),
  audit,
  cobrancaConfigurada = cobrancaAsaasConfigurada(),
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
    async getAcesso(sessionId: string, personaAlvoId?: string | null): Promise<
      | ({
          bloqueado: boolean;
          assinaturaCancelada: boolean;
          deveTrocarSenha: boolean;
        } & ReturnType<typeof acessoAssinaturaParaResposta>)
      | null
    > {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return null;
      const nutritionistId = dono.ownerId;
      const row = await nutritionists.findWithSubscription(nutritionistId);
      if (!row) return null;
      return {
        bloqueado: row.bloqueadoEm !== null,
        assinaturaCancelada: row.assinatura?.status === "cancelada",
        deveTrocarSenha: row.deveTrocarSenhaEm !== null,
        // Somente-leitura por assinatura (bloqueio sem pagar,
        // decisão de 2026-12-18): estado, motivo e tolerância para
        // o aviso em tela. Em persona vale o estado do alvo (as
        // mutações em nome dele também são recusadas no guard).
        ...acessoAssinaturaParaResposta(
          avaliarAcessoAssinatura({
            papel: row.papel,
            restauradaEm: row.restauradaEm,
            assinatura: row.assinatura,
            cobrancaConfigurada,
          }),
        ),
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
     * Dados de cadastro do próprio dono da sessão (CPF, ano de
     * nascimento, telefone e endereço — Configurações > Conta). Sem
     * persona: o controller bloqueia as rotas /me/cadastro com o header
     * de persona, como senha e logo — CPF e endereço são identidade do
     * nutricionista, o admin não lê nem altera. Null sem sessão.
     */
    async getCadastro(sessionId: string): Promise<CadastroNutricionista | null> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return null;
      return nutritionists.findCadastro(nutritionistId);
    },

    /**
     * Atualiza os dados de cadastro do dono da sessão. A auditoria
     * registra só que houve atualização — nunca os valores (CPF não vai
     * para log nem auditoria). Null sem sessão.
     */
    async updateCadastro(
      sessionId: string,
      data: CadastroUpdate,
    ): Promise<CadastroNutricionista | null> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) return null;
      const result = await nutritionists.updateCadastro(nutritionistId, data);
      await audit?.record({
        nutricionistaId: nutritionistId,
        acao: "PERFIL_ATUALIZADO",
        entidade: "perfil",
        entidadeId: nutritionistId,
        detalhes: "Dados de cadastro atualizados",
      });
      return result;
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
      if (profile?.logoPath) {
        // Best-effort: a logo nova já está gravada; a antiga órfã
        // não desfaz a troca.
        try {
          await storage.remove(profile.logoPath);
        } catch {
          // Objeto antigo fica no bucket sem referência.
        }
      }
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
      if (profile?.logoPath) {
        // Best-effort: a coluna já foi limpa.
        try {
          await storage.remove(profile.logoPath);
        } catch {
          // Objeto fica no bucket sem referência.
        }
      }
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
      throw new LogoUploadError("A logo deve ter no máximo 5 MB.");
    }
  }
  return Buffer.concat(chunks);
}

export type ProfileService = ReturnType<typeof createProfileService>;
