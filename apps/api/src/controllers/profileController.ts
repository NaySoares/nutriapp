import type { FastifyReply, FastifyRequest } from "fastify";
import { changePasswordSchema, nutritionistUpdateSchema, settingsUpdateSchema } from "@salgaapp/shared";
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

      let file: { filename: string; mimetype: string; file: NodeJS.ReadableStream } | null = null;
      for await (const part of request.parts()) {
        if (part.type !== "file") continue;
        const extension = part.filename.slice(part.filename.lastIndexOf(".")).toLowerCase();
        if (!allowedLogoExtensions.has(extension)) {
          return reply.status(400).send({
            codigo: "VALIDACAO_INVALIDA",
            mensagem: "Envie uma imagem PNG, JPEG ou WebP.",
          });
        }
        file = { filename: part.filename, mimetype: part.mimetype, file: part.file };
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
        // B1: só erro de validação (formato/tamanho) mostra a própria
        // mensagem. Erro interno (ex.: bucket não configurado, falha
        // do S3) devolve mensagem genérica — o detalhe vai só para o
        // log do servidor, sem vazar configuração ao cliente.
        if (error instanceof LogoUploadError) {
          return reply.status(400).send({
            codigo: "VALIDACAO_INVALIDA",
            mensagem: error.message,
          });
        }
        request.log.error(error);
        return reply.status(500).send({
          codigo: "ERRO_INTERNO",
          mensagem: "Não foi possível enviar a logo.",
        });
      }
    },

    /** Bytes da logo do nutricionista da sessão (404 sem logo). */
    getLogo: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const logo = await service.getLogo(sessionId, personaAlvoId(request));
      if (!logo) return reply.status(404).send({ codigo: "NAO_ENCONTRADO", mensagem: "Logo não encontrada." });
      // B8: logo é dado por usuário — cache só privado (nunca
      // compartilhado entre usuários) e revalidado a cada uso, para a
      // troca de logo aparecer na hora; nosniff impede o navegador de
      // reinterpretar os bytes como outro tipo de conteúdo.
      return reply
        .header("Content-Type", logo.contentType)
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "private, no-cache")
        .header("Content-Disposition", "inline")
        .send(logo.body);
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
