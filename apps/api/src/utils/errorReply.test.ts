import { describe, expect, it } from "vitest";
import type { FastifyReply } from "fastify";
import { sendErrorReply } from "./errorReply.js";

type ReplyCapture = {
  statusCode: number | null;
  payload: unknown;
};

function createReply(): { reply: FastifyReply; capture: ReplyCapture } {
  const capture: ReplyCapture = { statusCode: null, payload: undefined };
  const reply = {
    status(code: number) {
      capture.statusCode = code;
      return this;
    },
    send(payload: unknown) {
      capture.payload = payload;
      return this;
    },
  } as unknown as FastifyReply;
  return { reply, capture };
}

describe("sendErrorReply", () => {
  it("responde 401 NAO_AUTENTICADO para UNAUTHORIZED", () => {
    const { reply, capture } = createReply();

    sendErrorReply({ success: false, reason: "UNAUTHORIZED" }, reply);

    expect(capture.statusCode).toBe(401);
    expect(capture.payload).toEqual({
      codigo: "NAO_AUTENTICADO",
      mensagem: "É necessário estar autenticado.",
    });
  });

  it("responde 404 NAO_ENCONTRADO para NOT_FOUND", () => {
    const { reply, capture } = createReply();

    sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);

    expect(capture.statusCode).toBe(404);
    expect(capture.payload).toEqual({
      codigo: "NAO_ENCONTRADO",
      mensagem: "Registro não encontrado.",
    });
  });

  it("responde 400 DADOS_INVALIDOS com os detalhes informados", () => {
    const { reply, capture } = createReply();
    const detalhes = { campo: "email", erro: "inválido" };

    sendErrorReply(
      { success: false, reason: "INVALID_INPUT" },
      reply,
      detalhes
    );

    expect(capture.statusCode).toBe(400);
    expect(capture.payload).toEqual({
      codigo: "DADOS_INVALIDOS",
      mensagem: "Os dados enviados são inválidos.",
      detalhes,
    });
  });

  it("responde 400 DADOS_INVALIDOS com detalhes padrão quando não informados", () => {
    const { reply, capture } = createReply();

    sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply);

    expect(capture.statusCode).toBe(400);
    expect(capture.payload).toEqual({
      codigo: "DADOS_INVALIDOS",
      mensagem: "Os dados enviados são inválidos.",
      detalhes: { erro: "Dados inválidos" },
    });
  });

  it("INVALID_INPUT com mensagem do serviço mostra a explicação ao usuário", () => {
    const { reply, capture } = createReply();

    sendErrorReply(
      {
        success: false,
        reason: "INVALID_INPUT",
        mensagem: "O arquivo tem 2.001 linhas e o limite é de 2.000.",
      },
      reply
    );

    expect(capture.statusCode).toBe(400);
    expect(capture.payload).toEqual({
      codigo: "DADOS_INVALIDOS",
      mensagem: "O arquivo tem 2.001 linhas e o limite é de 2.000.",
      detalhes: { erro: "Dados inválidos" },
    });
  });

  it("responde 404 PACIENTE_NAO_ENCONTRADO para PATIENT_NOT_FOUND", () => {
    const { reply, capture } = createReply();

    sendErrorReply({ success: false, reason: "PATIENT_NOT_FOUND" }, reply);

    expect(capture.statusCode).toBe(404);
    expect(capture.payload).toEqual({
      codigo: "PACIENTE_NAO_ENCONTRADO",
      mensagem: "Paciente não encontrado ou não pertence a este nutricionista.",
    });
  });

  it("responde 400 ERRO_INTERNO com os detalhes informados para CUSTOM_ERROR", () => {
    const { reply, capture } = createReply();
    const detalhes = { campo: "senha" };

    sendErrorReply(
      { success: false, reason: "CUSTOM_ERROR" },
      reply,
      detalhes
    );

    expect(capture.statusCode).toBe(400);
    expect(capture.payload).toEqual({
      codigo: "ERRO_INTERNO",
      mensagem: "Ocorreu um erro verifque o campo 'detalhes'.",
      detalhes,
    });
  });

  it("responde 500 ERRO_DESCONHECIDO para CUSTOM_ERROR sem detalhes", () => {
    const { reply, capture } = createReply();

    sendErrorReply({ success: false, reason: "CUSTOM_ERROR" }, reply);

    expect(capture.statusCode).toBe(500);
    expect(capture.payload).toEqual({
      codigo: "ERRO_DESCONHECIDO",
      mensagem: "Ocorreu um erro desconhecido.",
    });
  });

  it("responde 409 CONFLITO_AGENDAMENTO para SCHEDULE_CONFLICT", () => {
    const { reply, capture } = createReply();

    sendErrorReply({ success: false, reason: "SCHEDULE_CONFLICT" }, reply);

    expect(capture.statusCode).toBe(409);
    expect(capture.payload).toEqual({
      codigo: "CONFLITO_AGENDAMENTO",
      mensagem: "Já existe um agendamento para o mesmo horário.",
    });
  });

  it("responde 422 CONSULTA_NAO_CANCELADA para NAO_CANCELADA", () => {
    const { reply, capture } = createReply();

    sendErrorReply({ success: false, reason: "NAO_CANCELADA" }, reply);

    expect(capture.statusCode).toBe(422);
    expect(capture.payload).toEqual({
      codigo: "CONSULTA_NAO_CANCELADA",
      mensagem:
        "Somente consultas canceladas podem ser excluídas. Cancele a consulta antes de excluí-la.",
    });
  });

  it("responde 422 PERSONA_INVALIDA para PERSONA_INVALIDA", () => {
    const { reply, capture } = createReply();

    sendErrorReply({ success: false, reason: "PERSONA_INVALIDA" }, reply);

    expect(capture.statusCode).toBe(422);
    expect(capture.payload).toEqual({
      codigo: "PERSONA_INVALIDA",
      mensagem:
        "Modo persona inválido: só um administrador pode agir em nome de um nutricionista existente, diferente dele mesmo.",
    });
  });

  it("responde 500 ERRO_DESCONHECIDO para motivos desconhecidos", () => {
    const { reply, capture } = createReply();

    sendErrorReply({ success: false, reason: "OUTRO_ERRO" }, reply);

    expect(capture.statusCode).toBe(500);
    expect(capture.payload).toEqual({
      codigo: "ERRO_DESCONHECIDO",
      mensagem: "Ocorreu um erro desconhecido.",
    });
  });
});
