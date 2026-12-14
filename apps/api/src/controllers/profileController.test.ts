import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import type { FastifyReply, FastifyRequest } from "fastify";
import { createProfileController } from "./profileController.js";
import { LogoUploadError, type ProfileService } from "../services/profileService.js";

const SESSION_ID = "session-id";

function replyMock() {
  const reply = {
    statusCode: 200,
    payload: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    header(name: string, value: string) {
      this.headers[name] = value;
      return this;
    },
    send(payload: unknown) {
      this.payload = payload;
      return this;
    },
  };
  return reply as unknown as FastifyReply & {
    statusCode: number;
    payload: unknown;
    headers: Record<string, string>;
  };
}

function serviceMock(overrides: Partial<ProfileService> = {}): ProfileService {
  return {
    uploadLogo: async () => "logos/owner-id/logo.png",
    getLogo: async () => ({
      body: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      contentType: "image/png",
    }),
    ...overrides,
  } as unknown as ProfileService;
}

function uploadRequestMock() {
  const logError = vi.fn();
  const request = {
    authSession: SESSION_ID,
    headers: {},
    log: { error: logError },
    parts: async function* () {
      yield {
        type: "file",
        filename: "logo.png",
        mimetype: "image/png",
        file: Readable.from([Buffer.from("bytes")]),
      };
    },
  } as unknown as FastifyRequest;
  return { request, logError };
}

describe("POST /me/logo", () => {
  it("erro interno de upload devolve mensagem genérica, sem vazar configuração (B1)", async () => {
    const controller = createProfileController(
      serviceMock({
        uploadLogo: async () => {
          throw new Error("S3_BUCKET não configurado para o upload de logo.");
        },
      }),
    );
    const { request, logError } = uploadRequestMock();
    const reply = replyMock();

    await controller.uploadLogo(request, reply);

    expect(reply.statusCode).toBe(500);
    expect(reply.payload).toEqual({
      codigo: "ERRO_INTERNO",
      mensagem: "Não foi possível enviar a logo.",
    });
    expect(JSON.stringify(reply.payload)).not.toContain("S3_BUCKET");
    // O detalhe fica só no log do servidor.
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it("erro de validação do arquivo mostra a mensagem de formato (400)", async () => {
    const controller = createProfileController(
      serviceMock({
        uploadLogo: async () => {
          throw new LogoUploadError("Envie uma imagem PNG, JPEG ou WebP válida.");
        },
      }),
    );
    const { request, logError } = uploadRequestMock();
    const reply = replyMock();

    await controller.uploadLogo(request, reply);

    expect(reply.statusCode).toBe(400);
    expect(reply.payload).toEqual({
      codigo: "VALIDACAO_INVALIDA",
      mensagem: "Envie uma imagem PNG, JPEG ou WebP válida.",
    });
    expect(logError).not.toHaveBeenCalled();
  });
});

describe("GET /me/logo", () => {
  it("responde com cache privado, nosniff e o Content-Type validado (B8)", async () => {
    const controller = createProfileController(serviceMock());
    const request = {
      authSession: SESSION_ID,
      headers: {},
      log: { error: vi.fn() },
    } as unknown as FastifyRequest;
    const reply = replyMock();

    await controller.getLogo(request, reply);

    expect(reply.statusCode).toBe(200);
    expect(reply.headers["Content-Type"]).toBe("image/png");
    expect(reply.headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(reply.headers["Cache-Control"]).toBe("private, no-cache");
    expect(reply.headers["Content-Disposition"]).toBe("inline");
  });
});
