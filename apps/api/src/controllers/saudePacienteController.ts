import type { FastifyReply, FastifyRequest } from "fastify";
import {
  documentoPacienteIdSchema,
  documentoPacienteInputSchema,
  documentoPacienteResponseSchema,
  patientIdSchema,
  registroSaudeIdSchema,
  registroSaudeInputSchema,
  registroSaudeResponseSchema,
  saudePacienteResponseSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { requirePacienteSession } from "../middleware/pacienteAuth.js";
import { DocumentoUploadError } from "../services/documentoPacienteStorage.js";
import type {
  DownloadDocumento,
  SaudePacienteService,
} from "../services/saudePacienteService.js";
import { sendErrorReply } from "../utils/errorReply.js";
import { personaAlvoId } from "../utils/personaHeader.js";

/**
 * Saúde e evolução do paciente (pacote 7 — ver docs/decisoes.md):
 * anotação e documentos no aplicativo (Bearer próprio, atrás do
 * guard do paciente) e leitura/download na ficha (sessão web + CSRF
 * + persona). Atendimento pausado não bloqueia as rotas do paciente
 * aqui: a saúde é dele, como diário e metas.
 */
export function createSaudePacienteController(service: SaudePacienteService) {
  function pacienteIdDaRota(request: FastifyRequest) {
    return patientIdSchema.safeParse(
      (request.params as { id?: string }).id,
    );
  }

  function enviarDownload(reply: FastifyReply, download: DownloadDocumento) {
    const nome = download.nomeArquivo.replace(/["\r\n]/g, "");
    return reply
      .header("Content-Type", download.contentType)
      .header(
        "Content-Disposition",
        `attachment; filename="${nome}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      )
      .header("Cache-Control", "private, no-store")
      .send(download.body);
  }

  return {
    getFicha: async (request: FastifyRequest, reply: FastifyReply) => {
      const pacienteId = pacienteIdDaRota(request);
      if (!pacienteId.success) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          pacienteId.error.flatten(),
        );
      }
      const result = await service.getFicha(
        requireSession(request),
        pacienteId.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(saudePacienteResponseSchema.parse(result.data));
    },

    baixarDocumentoNaFicha: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const pacienteId = pacienteIdDaRota(request);
      const documentoId = documentoPacienteIdSchema.safeParse(
        (request.params as { documentoId?: string }).documentoId,
      );
      if (!pacienteId.success || !documentoId.success) {
        return sendErrorReply(
          { success: false, reason: "DOCUMENTO_NOT_FOUND" },
          reply,
        );
      }
      const result = await service.baixarDocumentoNaFicha(
        requireSession(request),
        pacienteId.data,
        documentoId.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return enviarDownload(reply, result.data);
    },

    listarDoPaciente: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const result = await service.listarDoPaciente(
        requirePacienteSession(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(saudePacienteResponseSchema.parse(result.data));
    },

    registrar: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = registroSaudeInputSchema.safeParse(request.body);
      if (!input.success) {
        return sendErrorReply(
          {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              input.error.issues[0]?.message ??
              "Confira os dados e tente de novo.",
          },
          reply,
          input.error.flatten(),
        );
      }
      const result = await service.registrar(
        requirePacienteSession(request),
        input.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(
        registroSaudeResponseSchema.parse({ registro: result.data }),
      );
    },

    excluirRegistro: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const registroId = registroSaudeIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!registroId.success) {
        return sendErrorReply(
          { success: false, reason: "REGISTRO_NOT_FOUND" },
          reply,
        );
      }
      const result = await service.excluirRegistro(
        requirePacienteSession(request),
        registroId.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ status: "ok" });
    },

    /**
     * Envio de exame/documento: multipart com o arquivo (`arquivo`,
     * PDF/JPEG/PNG até 5 MB) e os campos de texto (titulo, tipo,
     * dataDocumento, observacao). O arquivo é consumido DENTRO da
     * iteração das partes — guardar o stream para ler depois trava o
     * parser (lição do upload de logo).
     */
    enviarDocumento: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const campos: Record<string, string> = {};
      let arquivo: { filename: string; mimetype: string; body: Buffer } | null =
        null;
      try {
        for await (const part of request.parts()) {
          if (part.type === "file") {
            const body = await part.toBuffer();
            arquivo = {
              filename: part.filename,
              mimetype: part.mimetype,
              body,
            };
          } else {
            campos[part.fieldname] =
              typeof part.value === "string" ? part.value : "";
          }
        }
      } catch (error) {
        if (isFileTooLargeError(error)) {
          return reply.status(400).send({
            codigo: "VALIDACAO_INVALIDA",
            mensagem:
              "O documento deve ter no máximo 5 MB. Tente uma foto ou PDF menor.",
          });
        }
        request.log.error(
          { err: error },
          "Falha ao ler o upload de documento do paciente",
        );
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem:
            "Não conseguimos ler o arquivo enviado. Confira o documento e tente de novo.",
        });
      }
      if (!arquivo) {
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Escolha o exame ou documento para enviar.",
        });
      }
      const input = documentoPacienteInputSchema.safeParse({
        titulo: campos.titulo ?? "",
        tipo: campos.tipo || undefined,
        dataDocumento: campos.dataDocumento || null,
        observacao: campos.observacao || null,
      });
      if (!input.success) {
        return sendErrorReply(
          {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              input.error.issues[0]?.message ??
              "Confira os dados do documento e tente de novo.",
          },
          reply,
          input.error.flatten(),
        );
      }
      try {
        const result = await service.enviarDocumento(
          requirePacienteSession(request),
          input.data,
          arquivo,
        );
        if (!result.success) return sendErrorReply(result, reply);
        return reply
          .status(201)
          .send(
            documentoPacienteResponseSchema.parse({ documento: result.data }),
          );
      } catch (error) {
        if (error instanceof DocumentoUploadError) {
          return reply.status(400).send({
            codigo: "VALIDACAO_INVALIDA",
            mensagem: error.message,
          });
        }
        // Falha de armazenamento (bucket/credencial/rede): detalhe só
        // no log do servidor, paciente recebe mensagem amigável e
        // nada ficou gravado.
        request.log.error(
          { err: error },
          "Falha ao enviar documento do paciente para o armazenamento",
        );
        return reply.status(502).send({
          codigo: "ARMAZENAMENTO_INDISPONIVEL",
          mensagem:
            "Não conseguimos enviar seu documento agora. Tente de novo daqui a pouco — se continuar, fale com sua nutricionista pelo canal que vocês já usam.",
        });
      }
    },

    baixarDocumento: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const documentoId = documentoPacienteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!documentoId.success) {
        return sendErrorReply(
          { success: false, reason: "DOCUMENTO_NOT_FOUND" },
          reply,
        );
      }
      const result = await service.baixarDocumentoDoPaciente(
        requirePacienteSession(request),
        documentoId.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return enviarDownload(reply, result.data);
    },

    excluirDocumento: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const documentoId = documentoPacienteIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!documentoId.success) {
        return sendErrorReply(
          { success: false, reason: "DOCUMENTO_NOT_FOUND" },
          reply,
        );
      }
      try {
        const result = await service.excluirDocumento(
          requirePacienteSession(request),
          documentoId.data,
        );
        if (!result.success) return sendErrorReply(result, reply);
        return reply.send({ status: "ok" });
      } catch (error) {
        // O objeto sai antes da linha: se o armazenamento falhar, o
        // documento continua lá e o paciente tenta de novo.
        request.log.error(
          { err: error },
          "Falha ao excluir documento do paciente no armazenamento",
        );
        return reply.status(502).send({
          codigo: "ARMAZENAMENTO_INDISPONIVEL",
          mensagem:
            "Não conseguimos excluir seu documento agora. Tente de novo daqui a pouco — se continuar, fale com sua nutricionista pelo canal que vocês já usam.",
        });
      }
    },
  };
}

function isFileTooLargeError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "FST_REQ_FILE_TOO_LARGE" || code === "FST_FILES_LIMIT";
}
