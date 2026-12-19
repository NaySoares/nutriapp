import type { FastifyReply, FastifyRequest } from "fastify";
import {
  atalhosPlanoDiarioResponseSchema,
  buscaAlimentosDiarioResponseSchema,
  dataDiarioSchema,
  diarioCalendarioResponseSchema,
  diarioDiaResponseSchema,
  mesDiarioSchema,
  pacienteAppOkResponseSchema,
  patientIdSchema,
  registroDiarioIdSchema,
  registroDiarioInputSchema,
  registroDiarioResponseSchema,
} from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { requirePacienteSession } from "../middleware/pacienteAuth.js";
import type { DiarioService } from "../services/diarioService.js";
import { FotoUploadError } from "../services/fotoRefeicaoStorage.js";
import { sendErrorReply } from "../utils/errorReply.js";
import { personaAlvoId } from "../utils/personaHeader.js";

/**
 * Diário alimentar (pacote 5 — ver docs/decisoes.md): rotas do
 * paciente no aplicativo (Bearer, atrás do guard de sessão — sem o
 * guard de permissão, porque o atendimento pausado não bloqueia o
 * diário) e leitura da nutricionista na ficha (sessão web + CSRF +
 * persona). Respostas validadas com os schemas do shared; erro de
 * validação devolve a mensagem amigável do campo, nunca o JSON cru.
 *
 * Foto da refeição (fechamento de 2026-12-19): upload multipart do
 * paciente, remoção e download autenticado dos dois lados — a foto
 * nunca tem URL pública e a chave do objeto não sai da API.
 */
export function createDiarioController(service: DiarioService) {
  function dadosInvalidos(
    reply: FastifyReply,
    mensagem: string,
    detalhes: unknown,
  ) {
    return reply.status(400).send({
      codigo: "DADOS_INVALIDOS",
      mensagem,
      detalhes,
    });
  }

  function queryData(request: FastifyRequest, reply: FastifyReply) {
    const parsed = dataDiarioSchema.safeParse(
      (request.query as { data?: string }).data,
    );
    if (!parsed.success) {
      dadosInvalidos(
        reply,
        "Informe o dia do diário no formato AAAA-MM-DD.",
        parsed.error.flatten(),
      );
      return null;
    }
    return parsed.data;
  }

  function queryMes(request: FastifyRequest, reply: FastifyReply) {
    const parsed = mesDiarioSchema.safeParse(
      (request.query as { mes?: string }).mes,
    );
    if (!parsed.success) {
      dadosInvalidos(
        reply,
        "Informe o mês do calendário no formato AAAA-MM.",
        parsed.error.flatten(),
      );
      return null;
    }
    return parsed.data;
  }

  function registroIdDaRota(request: FastifyRequest) {
    return registroDiarioIdSchema.safeParse(
      (request.params as { id?: string }).id,
    );
  }

  function enviarFoto(
    reply: FastifyReply,
    download: { body: Buffer; contentType: string },
  ) {
    return reply
      .header("Content-Type", download.contentType)
      .header("Content-Disposition", "inline")
      .header("Cache-Control", "private, no-store")
      .send(download.body);
  }

  /** Falha de armazenamento: detalhe só no log, resposta amigável. */
  function armazenamentoIndisponivel(
    request: FastifyRequest,
    reply: FastifyReply,
    error: unknown,
    mensagem: string,
  ) {
    request.log.error(
      { err: error },
      "Falha de armazenamento da foto da refeição",
    );
    return reply.status(502).send({
      codigo: "ARMAZENAMENTO_INDISPONIVEL",
      mensagem,
    });
  }

  function corpoRegistro(request: FastifyRequest, reply: FastifyReply) {
    const parsed = registroDiarioInputSchema.safeParse(request.body);
    if (!parsed.success) {
      dadosInvalidos(
        reply,
        parsed.error.issues[0]?.message ?? "Os dados enviados são inválidos.",
        parsed.error.flatten(),
      );
      return null;
    }
    return parsed.data;
  }

  return {
    // --- Paciente no aplicativo ---

    diaDoPaciente: async (request: FastifyRequest, reply: FastifyReply) => {
      const data = queryData(request, reply);
      if (!data) return;
      const result = await service.diaDoPaciente(
        requirePacienteSession(request),
        data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(diarioDiaResponseSchema.parse(result.data));
    },

    calendarioDoPaciente: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const mes = queryMes(request, reply);
      if (!mes) return;
      const result = await service.calendarioDoPaciente(
        requirePacienteSession(request),
        mes,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(diarioCalendarioResponseSchema.parse(result.data));
    },

    criarRegistro: async (request: FastifyRequest, reply: FastifyReply) => {
      const input = corpoRegistro(request, reply);
      if (!input) return;
      const result = await service.criarRegistro(
        requirePacienteSession(request),
        input,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply
        .status(201)
        .send(registroDiarioResponseSchema.parse({ registro: result.data }));
    },

    atualizarRegistro: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const id = registroDiarioIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const input = corpoRegistro(request, reply);
      if (!input) return;
      const result = await service.atualizarRegistro(
        requirePacienteSession(request),
        id.data,
        input,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(
        registroDiarioResponseSchema.parse({ registro: result.data }),
      );
    },

    excluirRegistro: async (request: FastifyRequest, reply: FastifyReply) => {
      const id = registroIdDaRota(request);
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      try {
        const result = await service.excluirRegistro(
          requirePacienteSession(request),
          id.data,
        );
        if (!result.success) return sendErrorReply(result, reply);
        return reply.send(pacienteAppOkResponseSchema.parse(result.data));
      } catch (error) {
        // A foto sai do bucket antes da linha: se o armazenamento
        // falhar, o registro continua lá para tentar de novo.
        return armazenamentoIndisponivel(
          request,
          reply,
          error,
          "Não conseguimos excluir este registro agora. Tente de novo daqui a pouco.",
        );
      }
    },

    /**
     * Envio (ou troca) da foto da refeição: multipart com o arquivo
     * (`arquivo`, JPEG/PNG até 5 MB). O arquivo é consumido DENTRO da
     * iteração das partes — guardar o stream para ler depois trava o
     * parser (lição do upload de logo).
     */
    enviarFoto: async (request: FastifyRequest, reply: FastifyReply) => {
      const id = registroIdDaRota(request);
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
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
          }
        }
      } catch (error) {
        if (isFileTooLargeError(error)) {
          return reply.status(400).send({
            codigo: "VALIDACAO_INVALIDA",
            mensagem: "A foto deve ter no máximo 5 MB. Tente uma foto menor.",
          });
        }
        request.log.error(
          { err: error },
          "Falha ao ler o upload da foto da refeição",
        );
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem:
            "Não conseguimos ler a foto enviada. Confira a foto e tente de novo.",
        });
      }
      if (!arquivo) {
        return reply.status(400).send({
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Escolha a foto da refeição para enviar.",
        });
      }
      try {
        const result = await service.enviarFoto(
          requirePacienteSession(request),
          id.data,
          arquivo,
        );
        if (!result.success) return sendErrorReply(result, reply);
        return reply.send(
          registroDiarioResponseSchema.parse({ registro: result.data }),
        );
      } catch (error) {
        if (error instanceof FotoUploadError) {
          return reply.status(400).send({
            codigo: "VALIDACAO_INVALIDA",
            mensagem: error.message,
          });
        }
        return armazenamentoIndisponivel(
          request,
          reply,
          error,
          "Não conseguimos enviar sua foto agora. Tente de novo daqui a pouco — seu registro continua salvo.",
        );
      }
    },

    removerFoto: async (request: FastifyRequest, reply: FastifyReply) => {
      const id = registroIdDaRota(request);
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      try {
        const result = await service.removerFoto(
          requirePacienteSession(request),
          id.data,
        );
        if (!result.success) return sendErrorReply(result, reply);
        return reply.send(
          registroDiarioResponseSchema.parse({ registro: result.data }),
        );
      } catch (error) {
        return armazenamentoIndisponivel(
          request,
          reply,
          error,
          "Não conseguimos remover a foto agora. Tente de novo daqui a pouco.",
        );
      }
    },

    baixarFotoDoPaciente: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const id = registroIdDaRota(request);
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await service.baixarFotoDoPaciente(
        requirePacienteSession(request),
        id.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return enviarFoto(reply, result.data);
    },

    buscarAlimentos: async (request: FastifyRequest, reply: FastifyReply) => {
      const q = (request.query as { q?: string }).q ?? "";
      if (q.trim().length < 2) {
        return dadosInvalidos(
          reply,
          "Digite pelo menos 2 letras para buscar o alimento.",
          { q: "Busca curta demais." },
        );
      }
      const result = await service.buscarAlimentos(
        requirePacienteSession(request),
        q,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(buscaAlimentosDiarioResponseSchema.parse(result.data));
    },

    atalhosDoPlano: async (request: FastifyRequest, reply: FastifyReply) => {
      const result = await service.atalhosDoPlano(
        requirePacienteSession(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(atalhosPlanoDiarioResponseSchema.parse(result.data));
    },

    // --- Nutricionista na web (somente leitura) ---

    diaNaFicha: async (request: FastifyRequest, reply: FastifyReply) => {
      const pacienteId = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!pacienteId.success) {
        return sendErrorReply(
          { success: false, reason: "PATIENT_NOT_FOUND" },
          reply,
        );
      }
      const data = queryData(request, reply);
      if (!data) return;
      const result = await service.diaNaFicha(
        requireSession(request),
        pacienteId.data,
        data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(diarioDiaResponseSchema.parse(result.data));
    },

    baixarFotoNaFicha: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const pacienteId = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      const registroId = registroDiarioIdSchema.safeParse(
        (request.params as { registroId?: string }).registroId,
      );
      if (!pacienteId.success || !registroId.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await service.baixarFotoNaFicha(
        requireSession(request),
        pacienteId.data,
        registroId.data,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return enviarFoto(reply, result.data);
    },

    calendarioNaFicha: async (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const pacienteId = patientIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!pacienteId.success) {
        return sendErrorReply(
          { success: false, reason: "PATIENT_NOT_FOUND" },
          reply,
        );
      }
      const mes = queryMes(request, reply);
      if (!mes) return;
      const result = await service.calendarioNaFicha(
        requireSession(request),
        pacienteId.data,
        mes,
        personaAlvoId(request),
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(diarioCalendarioResponseSchema.parse(result.data));
    },
  };
}

function isFileTooLargeError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "FST_REQ_FILE_TOO_LARGE" || code === "FST_FILES_LIMIT";
}
