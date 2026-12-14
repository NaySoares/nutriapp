import { createHmac, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  createAccessToken,
  readAccessToken,
  validateSessionSecrets,
} from "./sessionSecret.js";

const SEGREDO_ATUAL = "segredo-atual-com-mais-de-32-caracteres";
const SEGREDO_ANTERIOR = "segredo-anterior-com-mais-de-32-chars";

const envOriginal = { ...process.env };

afterEach(() => {
  process.env = { ...envOriginal };
});

function tokenAssinadoCom(segredo: string, sessionId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sessionId,
      exp: Math.floor(Date.now() / 1000) + 15 * 60,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", segredo)
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

describe("validateSessionSecrets (B2)", () => {
  it("falha rápido sem SESSION_SECRET", () => {
    expect(() => validateSessionSecrets({})).toThrow(/SESSION_SECRET/);
  });

  it("falha rápido com SESSION_SECRET fraco (curto)", () => {
    expect(() =>
      validateSessionSecrets({ SESSION_SECRET: "curto" }),
    ).toThrow(/fraco/);
  });

  it("em produção, recusa o segredo de desenvolvimento do compose", () => {
    expect(() =>
      validateSessionSecrets({
        NODE_ENV: "production",
        SESSION_SECRET: "local-development-secret-change-me-please-32",
      }),
    ).toThrow(/produção/);
  });

  it("falha com SESSION_SECRET_PREVIOUS fraco ou igual ao atual", () => {
    expect(() =>
      validateSessionSecrets({
        SESSION_SECRET: SEGREDO_ATUAL,
        SESSION_SECRET_PREVIOUS: "curto",
      }),
    ).toThrow(/SESSION_SECRET_PREVIOUS/);
    expect(() =>
      validateSessionSecrets({
        SESSION_SECRET: SEGREDO_ATUAL,
        SESSION_SECRET_PREVIOUS: SEGREDO_ATUAL,
      }),
    ).toThrow(/igual/);
  });

  it("aceita atual sozinho e atual + anterior", () => {
    expect(validateSessionSecrets({ SESSION_SECRET: SEGREDO_ATUAL })).toEqual(
      { current: SEGREDO_ATUAL },
    );
    expect(
      validateSessionSecrets({
        SESSION_SECRET: SEGREDO_ATUAL,
        SESSION_SECRET_PREVIOUS: SEGREDO_ANTERIOR,
      }),
    ).toEqual({ current: SEGREDO_ATUAL, previous: SEGREDO_ANTERIOR });
    // Anterior vazio (como no .env.example) conta como ausente.
    expect(
      validateSessionSecrets({
        SESSION_SECRET: SEGREDO_ATUAL,
        SESSION_SECRET_PREVIOUS: "",
      }),
    ).toEqual({ current: SEGREDO_ATUAL });
  });
});

describe("access token com rotação de segredo (B2)", () => {
  it("token assinado com o segredo anterior continua verificando", () => {
    process.env.SESSION_SECRET = SEGREDO_ATUAL;
    process.env.SESSION_SECRET_PREVIOUS = SEGREDO_ANTERIOR;
    const sessionId = randomUUID();

    expect(
      readAccessToken(tokenAssinadoCom(SEGREDO_ANTERIOR, sessionId)),
    ).toBe(sessionId);
    expect(readAccessToken(tokenAssinadoCom(SEGREDO_ATUAL, sessionId))).toBe(
      sessionId,
    );
  });

  it("token novo é assinado com o segredo atual, não com o anterior", () => {
    process.env.SESSION_SECRET = SEGREDO_ATUAL;
    process.env.SESSION_SECRET_PREVIOUS = SEGREDO_ANTERIOR;
    const sessionId = randomUUID();
    const token = createAccessToken(sessionId);

    // Sem o anterior configurado, o token novo continua válido:
    // ele foi assinado com o atual.
    delete process.env.SESSION_SECRET_PREVIOUS;
    expect(readAccessToken(token)).toBe(sessionId);
    // E um token do anterior deixa de verificar sem o anterior.
    expect(
      readAccessToken(tokenAssinadoCom(SEGREDO_ANTERIOR, sessionId)),
    ).toBeUndefined();
  });

  it("token assinado com segredo desconhecido é recusado", () => {
    process.env.SESSION_SECRET = SEGREDO_ATUAL;
    delete process.env.SESSION_SECRET_PREVIOUS;
    expect(
      readAccessToken(
        tokenAssinadoCom("outro-segredo-com-mais-de-32-caracteres", randomUUID()),
      ),
    ).toBeUndefined();
  });
});
