import { describe, expect, it, vi } from "vitest";
import type { FastifyReply, FastifyRequest } from "fastify";
import { PERSONA_HEADER } from "@salgaapp/shared";
import { createEmailChangeController } from "./emailChangeController.js";
import type { EmailChangeService } from "../services/emailChangeService.js";

const SESSION_ID = "session-id";
const TOKEN = "a".repeat(43);

function replyMock() {
  const reply = {
    statusCode: 200,
    payload: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    send(payload: unknown) {
      this.payload = payload;
      return this;
    },
  };
  return reply as unknown as FastifyReply & { statusCode: number; payload: unknown };
}

function requestMock(body: unknown, headers: Record<string, string> = {}): FastifyRequest {
  return {
    authSession: SESSION_ID,
    body,
    headers,
  } as unknown as FastifyRequest;
}

function serviceMock(
  overrides: Partial<EmailChangeService> = {},
): EmailChangeService {
  return {
    requestEmailChange: async () => ({ ok: true as const, novoEmail: "novo@example.com" }),
    confirmEmailChange: async () => ({ email: "novo@example.com" }),
    ...overrides,
  };
}

describe("POST /me/email/change-request", () => {
  it("responde ok e repassa o e-mail novo ao serviço", async () => {
    const requestEmailChange = vi.fn(async () => ({ ok: true as const, novoEmail: "novo@example.com" }));
    const controller = createEmailChangeController(serviceMock({ requestEmailChange }));
    const reply = replyMock();

    await controller.request(requestMock({ novoEmail: "novo@example.com" }), reply);

    expect(requestEmailChange).toHaveBeenCalledWith(SESSION_ID, "novo@example.com");
    expect(reply.statusCode).toBe(200);
    expect(reply.payload).toMatchObject({ status: "ok" });
  });

  it("responde 400 com e-mail inválido", async () => {
    const controller = createEmailChangeController(serviceMock());
    const reply = replyMock();

    await controller.request(requestMock({ novoEmail: "nao-e-email" }), reply);

    expect(reply.statusCode).toBe(400);
    expect(reply.payload).toMatchObject({ codigo: "VALIDACAO_INVALIDA" });
  });

  it("responde 400 quando o novo e-mail é igual ao atual", async () => {
    const controller = createEmailChangeController(serviceMock({
      requestEmailChange: async () => ({ ok: false as const, motivo: "MESMO_EMAIL" as const }),
    }));
    const reply = replyMock();

    await controller.request(requestMock({ novoEmail: "atual@example.com" }), reply);

    expect(reply.statusCode).toBe(400);
    expect(reply.payload).toMatchObject({ codigo: "EMAIL_IGUAL_ATUAL" });
  });

  it("responde 409 quando o novo e-mail já é de outra conta", async () => {
    const controller = createEmailChangeController(serviceMock({
      requestEmailChange: async () => ({ ok: false as const, motivo: "EMAIL_JA_CADASTRADO" as const }),
    }));
    const reply = replyMock();

    await controller.request(requestMock({ novoEmail: "outra@example.com" }), reply);

    expect(reply.statusCode).toBe(409);
    expect(reply.payload).toMatchObject({ codigo: "EMAIL_JA_CADASTRADO" });
  });

  it("responde 401 sem sessão", async () => {
    const controller = createEmailChangeController(serviceMock({
      requestEmailChange: async () => null,
    }));
    const reply = replyMock();

    await controller.request(requestMock({ novoEmail: "novo@example.com" }), reply);

    expect(reply.statusCode).toBe(401);
    expect(reply.payload).toMatchObject({ codigo: "NAO_AUTENTICADO" });
  });

  it("responde 403 em modo persona", async () => {
    const requestEmailChange = vi.fn(async () => ({ ok: true as const, novoEmail: "novo@example.com" }));
    const controller = createEmailChangeController(serviceMock({ requestEmailChange }));
    const reply = replyMock();

    await controller.request(
      requestMock({ novoEmail: "novo@example.com" }, { [PERSONA_HEADER]: "alvo-id" }),
      reply,
    );

    expect(requestEmailChange).not.toHaveBeenCalled();
    expect(reply.statusCode).toBe(403);
    expect(reply.payload).toMatchObject({ codigo: "ACAO_BLOQUEADA_EM_PERSONA" });
  });
});

describe("POST /me/email/confirm", () => {
  it("responde ok com o novo e-mail quando o token é válido", async () => {
    const confirmEmailChange = vi.fn(async () => ({ email: "novo@example.com" }));
    const controller = createEmailChangeController(serviceMock({ confirmEmailChange }));
    const reply = replyMock();

    await controller.confirm(requestMock({ token: TOKEN }), reply);

    expect(confirmEmailChange).toHaveBeenCalledWith(TOKEN);
    expect(reply.statusCode).toBe(200);
    expect(reply.payload).toEqual({ status: "ok", email: "novo@example.com" });
  });

  it("responde 400 com token inválido ou expirado", async () => {
    const controller = createEmailChangeController(serviceMock({
      confirmEmailChange: async () => null,
    }));
    const reply = replyMock();

    await controller.confirm(requestMock({ token: TOKEN }), reply);

    expect(reply.statusCode).toBe(400);
    expect(reply.payload).toMatchObject({ codigo: "TOKEN_INVALIDO" });
  });

  it("responde 400 com token curto demais", async () => {
    const controller = createEmailChangeController(serviceMock());
    const reply = replyMock();

    await controller.confirm(requestMock({ token: "curto" }), reply);

    expect(reply.statusCode).toBe(400);
    expect(reply.payload).toMatchObject({ codigo: "VALIDACAO_INVALIDA" });
  });
});
