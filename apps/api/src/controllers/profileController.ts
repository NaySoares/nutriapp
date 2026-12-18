import type { FastifyReply, FastifyRequest } from "fastify";
import { cadastroUpdateSchema, changePasswordSchema, nutritionistUpdateSchema, settingsUpdateSchema } from "@salgaapp/shared";
import { LogoUploadError, type ProfileService } from "../services/profileService.js";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId, bloquearEmPersona } from "../utils/personaHeader.js";

const allowedLogoExtensions = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export function createProfileController(service: ProfileService) {
  return {
    get: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const profile = await service.getProfile(sessionId, personaAlvoId(request));
      if (!profile) return reply.status(404).send({ codigo: "NAO_ENCONTRADO", mensagem: "Perfil não encontrado." });

      const acesso = await service.getAcesso(sessionId, personaAlvoId(request));
      // Bloqueio com sessão ainda válida (corrida ou sessão antiga):
      // o /me é o segundo portão — recusa sem o motivo para o web
      // mostrar o modal e voltar para a página pública.
      if (acesso?.bloqueado) {
        return reply.status(403).send({
          codigo: "USUARIO_BLOQUEADO",
          mensagem: "Sua conta está bloqueada. Entre em contato com o administrador do sistema.",
        });
      }

      return reply.send({
        nutricionista: profile,
        acesso: acesso ?? {
          bloqueado: false,
          assinaturaCancelada: false,
          deveTrocarSenha: false,
          somenteLeitura: false,
          acessoAssinatura: "liberado",
          motivoSomenteLeitura: null,
          toleranciaAteEm: null,
          diasRestantesTolerancia: null,
          acessoAteEm: null,
        },
      });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const input = nutritionistUpdateSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem: "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });

      const profile = await service.updateProfile(sessionId, input.data, personaAlvoId(request));
      if (!profile) return unauthorized(reply);

      return reply.send({ nutricionista: profile });
    },

    /**
     * Dados de cadastro do dono da sessão (CPF, nascimento, telefone,
     * endereço). Bloqueado em modo persona, como senha e logo: o admin
     * não lê o CPF/endereço do nutricionista-alvo.
     */
    getCadastro: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return;
      const sessionId = requireSession(request);
      const cadastro = await service.getCadastro(sessionId);
      if (!cadastro) return unauthorized(reply);
      return reply.send({ cadastro });
    },

    updateCadastro: async (request: FastifyRequest, reply: FastifyReply) => {
      if (bloquearEmPersona(request, reply)) return;
      const sessionId = requireSession(request);
      const input = cadastroUpdateSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem:
          input.error.issues[0]?.message ?? "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });
      const cadastro = await service.updateCadastro(sessionId, input.data);
      if (!cadastro) return unauthorized(reply);
      return reply.send({ cadastro });
    },

    getSettings: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const settings = await service.getSettings(sessionId, personaAlvoId(request));
      if (!settings) return unauthorized(reply);
      return reply.send({ configuracoes: settings });
    },

    updateSettings: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      // Parcial: o cliente manda só o que mudou (antes validava com o schema
      // completo e exigia todos os campos).
      const input = settingsUpdateSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem: "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });
      const settings = await service.updateSettings(sessionId, input.data, personaAlvoId(request));
      if (!settings) return unauthorized(reply);
      return reply.send({ configuracoes: settings });
    },

    changePassword: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      // Bloqueado em modo persona (ver docs/decisoes.md): o admin nunca
      // troca a senha do nutricionista-alvo.
      if (bloquearEmPersona(request, reply)) return;
      const input = changePasswordSchema.safeParse(request.body);
      if (!input.success) return reply.status(400).send({
        codigo: "VALIDACAO_INVALIDA",
        mensagem: "Os dados enviados são inválidos.",
        detalhes: input.error.flatten()
      });
      const changed = await service.changePassword(sessionId, input.data);
      if (changed === null) return unauthorized(reply);
      if (!changed) return reply.status(400).send({
        codigo: "SENHA_ATUAL_INVALIDA",
        mensagem: "A senha atual está incorreta.",
      });
      return reply.send({ status: "ok" });
    },

    /**
     * Upload da logo do consultório. Recebe multipart/form-data com
     * `arquivo` (PNG, JPEG ou WebP, até 5 MB): envia para o S3 e grava a
     * chave no perfil. A logo antiga, se houver, é substituída.
     */
    uploadLogo: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      // Bloqueado em modo persona (ver docs/decisoes.md): a logo é parte
      // da identidade do nutricionista-alvo.
      if (bloquearEmPersona(request, reply)) return;

      let file: { filename: string; mimetype: string; body: Buffer } | null = null;
      try {
        for await (const part of request.parts()) {
          if (part.type !== "file") continue;
          // O arquivo precisa ser consumido DENTRO da iteração: o
          // busboy só avança para a próxima parte depois que o stream
          // é lido. Guardar o stream para ler depois do loop trava a
          // requisição para sempre (front em timeout, nada no S3 e
          // nenhum log, porque a requisição nunca termina nem erra).
          const body = await part.toBuffer();
          const extension = part.filename.slice(part.filename.lastIndexOf(".")).toLowerCase();
          if (!allowedLogoExtensions.has(extension)) {
            return reply.status(400).send({
              codigo: "VALIDACAO_INVALIDA",
              mensagem: "Envie uma imagem PNG, JPEG ou WebP.",
            });
          }
          file = { filename: part.filename, mimetype: part.mimetype, body };
        }
      } catch (error) {
        // toBuffer() lança quando o arquivo passa do limite do
        // multipart (5 MB): é erro de validação do usuário, não do
        // servidor.
        if (isFileTooLargeError(error)) {
          return reply.status(400).send({
            codigo: "VALIDACAO_INVALIDA",
            mensagem: "A logo deve ter no máximo 5 MB.",
          });
        }
        request.log.error({ err: error }, "Falha ao ler o upload da logo");
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Não foi possível ler o arquivo enviado. Tente novamente.",
        });
      }
      if (!file) {
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Selecione um arquivo de imagem.",
        });
      }

      try {
        const logoPath = await service.uploadLogo(sessionId, file);
        if (logoPath === null) return unauthorized(reply);
        return reply.send({ logoPath });
      } catch (error) {
        // Validação (formato/tamanho): mensagem segura para o cliente.
        if (error instanceof LogoUploadError) {
          return reply.status(400).send({
            codigo: "VALIDACAO_INVALIDA",
            mensagem: error.message,
          });
        }
        // Falha de armazenamento (S3 fora, bucket/credencial errados):
        // detalhe só no log do servidor, cliente recebe genérico.
        request.log.error({ err: error }, "Falha ao enviar a logo para o armazenamento");
        return reply.status(502).send({
          codigo: "ARMAZENAMENTO_INDISPONIVEL",
          mensagem: "Não foi possível enviar a logo agora. Tente novamente em alguns minutos.",
        });
      }
    },

    /** Bytes da logo do nutricionista da sessão (404 sem logo). */
    getLogo: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const logo = await service.getLogo(sessionId, personaAlvoId(request));
      if (!logo) return reply.status(404).send({ codigo: "NAO_ENCONTRADO", mensagem: "Logo não encontrada." });
      return reply.header("Content-Type", logo.contentType).send(logo.body);
    },

    /** Remove a logo do perfil (a coluna volta a null). */
    removeLogo: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      if (bloquearEmPersona(request, reply)) return;
      const removed = await service.removeLogo(sessionId);
      if (!removed) return unauthorized(reply);
      return reply.send({ status: "ok" });
    },
  };
}


function unauthorized(reply: FastifyReply) {
  return reply.status(401).send({ codigo: "NAO_AUTENTICADO", mensagem: "É necessário estar autenticado." });
}

function isFileTooLargeError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "FST_REQ_FILE_TOO_LARGE" || code === "FST_FILES_LIMIT";
}
