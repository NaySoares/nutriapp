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
import { sendErrorReply } from "../utils/errorReply.js";
import { personaAlvoId } from "../utils/personaHeader.js";

/**
 * Diário alimentar (pacote 5 — ver docs/decisoes.md): rotas do
 * paciente no aplicativo (Bearer, atrás do guard de sessão — sem o
 * guard de permissão, porque o atendimento pausado não bloqueia o
 * diário) e leitura da nutricionista na ficha (sessão web + CSRF +
 * persona). Respostas validadas com os schemas do shared; erro de
 * validação devolve a mensagem amigável do campo, nunca o JSON cru.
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
      const id = registroDiarioIdSchema.safeParse(
        (request.params as { id?: string }).id,
      );
      if (!id.success) {
        return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      }
      const result = await service.excluirRegistro(
        requirePacienteSession(request),
        id.data,
      );
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(pacienteAppOkResponseSchema.parse(result.data));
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
