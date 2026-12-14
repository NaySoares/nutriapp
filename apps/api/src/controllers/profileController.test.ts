import { Writable } from "node:stream";
import multipart from "@fastify/multipart";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LogoUploadError, type ProfileService } from "../services/profileService.js";
import { createProfileController } from "./profileController.js";

// Regressão do timeout no upload de logo: o controller guardava o
// stream do arquivo para ler depois do loop de `request.parts()`, e o
// busboy só avança para a próxima parte quando o arquivo é consumido —
// a requisição travava para sempre (front em timeout, nada no S3 e
// nenhum log). Estes testes sobem um Fastify mínimo com a rota real.
describe("POST /me/logo (upload da logo)", () => {
  let app: FastifyInstance | null = null;

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  async function buildTestApp(
    uploadLogo: ProfileService["uploadLogo"],
    logLines: string[] = []
  ) {
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString());
        callback();
      },
    });
    app = Fastify({ logger: { level: "error", stream } });
    await app.register(multipart, {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    });
    app.addHook("onRequest", async (request) => {
      request.authSession = "sessao-1";
    });
    const controller = createProfileController({
      uploadLogo,
    } as unknown as ProfileService);
    app.post("/me/logo", controller.uploadLogo);
    await app.ready();
    return app;
  }

  function pngBytes(size: number): Buffer {
    const buffer = Buffer.alloc(size, 0x61);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer);
    return buffer;
  }

  function multipartPayload(filename: string, contentType: string, body: Buffer) {
    const boundary = "----logo-test-boundary";
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="arquivo"; filename="${filename}"\r\n` +
          `Content-Type: ${contentType}\r\n\r\n`
      ),
      body,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    return {
      payload,
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    };
  }

  it("aceita logo grande (1,5 MB) sem travar e entrega os bytes ao serviço", async () => {
    const uploadLogo = vi.fn(async (_sessionId: string, input: { body: Buffer }) => {
      expect(input.body.byteLength).toBe(1_500_000);
      return "logos/nutri-1/logo.png";
    });
    const testApp = await buildTestApp(uploadLogo as ProfileService["uploadLogo"]);

    const response = await testApp.inject({
      method: "POST",
      url: "/me/logo",
      ...multipartPayload("logo.png", "image/png", pngBytes(1_500_000)),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ logoPath: "logos/nutri-1/logo.png" });
    expect(uploadLogo).toHaveBeenCalledTimes(1);
  });

  it("recusa arquivo acima de 5 MB com 400 de validação", async () => {
    const uploadLogo = vi.fn(async () => "logos/nutri-1/logo.png");
    const testApp = await buildTestApp(uploadLogo as ProfileService["uploadLogo"]);

    const response = await testApp.inject({
      method: "POST",
      url: "/me/logo",
      ...multipartPayload("logo.png", "image/png", pngBytes(6 * 1024 * 1024)),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().mensagem).toBe("A logo deve ter no máximo 5 MB.");
    expect(uploadLogo).not.toHaveBeenCalled();
  });

  it("recusa extensão não permitida com 400", async () => {
    const uploadLogo = vi.fn(async () => "logos/nutri-1/logo.gif");
    const testApp = await buildTestApp(uploadLogo as ProfileService["uploadLogo"]);

    const response = await testApp.inject({
      method: "POST",
      url: "/me/logo",
      ...multipartPayload("logo.gif", "image/gif", Buffer.from("GIF89a")),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().mensagem).toBe("Envie uma imagem PNG, JPEG ou WebP.");
    expect(uploadLogo).not.toHaveBeenCalled();
  });

  it("erro de validação do serviço vira 400 com a mensagem segura", async () => {
    const uploadLogo = vi.fn(async () => {
      throw new LogoUploadError("Envie uma imagem PNG, JPEG ou WebP válida.");
    });
    const testApp = await buildTestApp(uploadLogo as ProfileService["uploadLogo"]);

    const response = await testApp.inject({
      method: "POST",
      url: "/me/logo",
      ...multipartPayload("logo.png", "image/png", pngBytes(1024)),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      codigo: "VALIDACAO_INVALIDA",
      mensagem: "Envie uma imagem PNG, JPEG ou WebP válida.",
    });
  });

  it("falha de armazenamento vira 502 genérico e o detalhe fica no log", async () => {
    const logLines: string[] = [];
    const uploadLogo = vi.fn(async () => {
      throw new Error("S3_BUCKET não configurado para o upload de logo.");
    });
    const testApp = await buildTestApp(
      uploadLogo as ProfileService["uploadLogo"],
      logLines
    );

    const response = await testApp.inject({
      method: "POST",
      url: "/me/logo",
      ...multipartPayload("logo.png", "image/png", pngBytes(1024)),
    });

    expect(response.statusCode).toBe(502);
    expect(response.json().codigo).toBe("ARMAZENAMENTO_INDISPONIVEL");
    expect(response.body).not.toContain("S3_BUCKET");
    expect(logLines.join("")).toContain("S3_BUCKET não configurado");
    expect(logLines.join("")).toContain("Falha ao enviar a logo");
  });
});
