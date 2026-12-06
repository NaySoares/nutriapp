import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyReply, FastifyRequest } from "fastify";
import { ACCESS_COOKIE } from "../controllers/authController.js";
import { authenticate, requireSession } from "./authenticate.js";

const TEST_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";

function makeToken(sessionId: string, exp: number, secret: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sessionId, exp })
  ).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

function createRequest(
  cookies: Record<string, string | undefined>
): FastifyRequest {
  return { cookies } as unknown as FastifyRequest;
}

function createReply(): {
  reply: FastifyReply;
  capture: { statusCode: number | null; payload: unknown };
} {
  const capture: { statusCode: number | null; payload: unknown } = {
    statusCode: null,
    payload: undefined,
  };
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

describe("authenticate", () => {
  const previousSecret = process.env.SESSION_SECRET;

  beforeAll(() => {
    process.env.SESSION_SECRET = TEST_SECRET;
  });

  afterAll(() => {
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("responde 401 quando não há cookie de acesso", async () => {
    const request = createRequest({});
    const { reply, capture } = createReply();

    await authenticate(request, reply);

    expect(capture.statusCode).toBe(401);
    expect(capture.payload).toEqual({
      codigo: "NAO_AUTENTICADO",
      mensagem: "É necessário estar autenticado.",
    });
    expect(request.authSession).toBeUndefined();
  });

  it("responde 401 quando o token está malformado", async () => {
    const request = createRequest({ [ACCESS_COOKIE]: "token-invalido" });
    const { reply, capture } = createReply();

    await authenticate(request, reply);

    expect(capture.statusCode).toBe(401);
    expect(request.authSession).toBeUndefined();
  });

  it("responde 401 quando a assinatura do token não confere", async () => {
    const token = makeToken(
      SESSION_ID,
      Math.floor(Date.now() / 1000) + 900,
      "outro-segredo-com-mais-de-32-caracteres"
    );
    const request = createRequest({ [ACCESS_COOKIE]: token });
    const { reply, capture } = createReply();

    await authenticate(request, reply);

    expect(capture.statusCode).toBe(401);
    expect(request.authSession).toBeUndefined();
  });

  it("responde 401 quando o token expirou", async () => {
    const token = makeToken(
      SESSION_ID,
      Math.floor(Date.now() / 1000) - 60,
      TEST_SECRET
    );
    const request = createRequest({ [ACCESS_COOKIE]: token });
    const { reply, capture } = createReply();

    await authenticate(request, reply);

    expect(capture.statusCode).toBe(401);
    expect(request.authSession).toBeUndefined();
  });

  it("anexa a sessão ao request quando o token é válido", async () => {
    const token = makeToken(
      SESSION_ID,
      Math.floor(Date.now() / 1000) + 900,
      TEST_SECRET
    );
    const request = createRequest({ [ACCESS_COOKIE]: token });
    const { reply, capture } = createReply();

    await authenticate(request, reply);

    expect(capture.statusCode).toBeNull();
    expect(request.authSession).toBe(SESSION_ID);
  });
});

describe("requireSession", () => {
  it("devolve o id da sessão anexada ao request", () => {
    const request = { authSession: SESSION_ID } as FastifyRequest;

    expect(requireSession(request)).toBe(SESSION_ID);
  });

  it("lança erro 401 quando não há sessão anexada", () => {
    const request = {} as FastifyRequest;

    let caught: unknown;
    try {
      requireSession(request);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as { statusCode?: number }).statusCode).toBe(401);
    expect((caught as Error).message).toBe(
      "É necessário estar autenticado."
    );
  });
});
