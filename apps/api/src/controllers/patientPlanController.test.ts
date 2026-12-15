import multipart from "@fastify/multipart";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PatientPlanService } from "../services/patientPlanService.js";
import { createPatientPlanController } from "./patientPlanController.js";

// Envio do plano por e-mail: o PDF chega em multipart e precisa ser
// consumido dentro do loop de parts (mesma lição do upload de logo —
// guardar o stream trava a requisição sem log e sem envio).
describe("POST /plans/:id/enviar-email", () => {
  let app: FastifyInstance | null = null;
  const PLAN_ID = "123e4567-e89b-12d3-a456-426614174010";

  afterEach(async () => {
    await app?.close();
    app = null;
  });

  async function buildTestApp(enviarEmail: PatientPlanService["enviarEmail"]) {
    app = Fastify({ logger: false });
    await app.register(multipart, {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    });
    app.addHook("onRequest", async (request) => {
      request.authSession = "sessao-1";
    });
    const controller = createPatientPlanController({
      enviarEmail,
    } as unknown as PatientPlanService);
    app.post("/plans/:id/enviar-email", controller.enviarEmail);
    await app.ready();
    return app;
  }

  function pdfBytes(size: number): Buffer {
    const buffer = Buffer.alloc(size, 0x61);
    Buffer.from("%PDF-1.4\n").copy(buffer);
    return buffer;
  }

  function multipartPayload(filename: string, body: Buffer) {
    const boundary = "----plano-email-test-boundary";
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="arquivo"; filename="${filename}"\r\n` +
          `Content-Type: application/pdf\r\n\r\n`
      ),
      body,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    return {
      payload,
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    };
  }

  it("aceita PDF grande (1,5 MB) sem travar e entrega os bytes ao serviço", async () => {
    const enviarEmail = vi.fn(
      async (
        _sessionId: string,
        _id: string,
        pdf: Buffer,
        filename: string
      ) => {
        expect(pdf.byteLength).toBe(1_500_000);
        expect(filename).toBe("plano-alimentar.pdf");
        return {
          success: true as const,
          data: { destinatario: "mariana@example.com" },
        };
      }
    );
    const testApp = await buildTestApp(
      enviarEmail as PatientPlanService["enviarEmail"]
    );

    const response = await testApp.inject({
      method: "POST",
      url: `/plans/${PLAN_ID}/enviar-email`,
      ...multipartPayload("plano-alimentar.pdf", pdfBytes(1_500_000)),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: "ok",
      destinatario: "mariana@example.com",
    });
    expect(enviarEmail).toHaveBeenCalledTimes(1);
  });

  it("recusa arquivo que não é PDF (magic bytes) sem chamar o serviço", async () => {
    const enviarEmail = vi.fn();
    const testApp = await buildTestApp(
      enviarEmail as unknown as PatientPlanService["enviarEmail"]
    );

    const response = await testApp.inject({
      method: "POST",
      url: `/plans/${PLAN_ID}/enviar-email`,
      ...multipartPayload("plano.pdf", Buffer.from("<html>oi</html>")),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().mensagem).toBe(
      "O arquivo do plano deve ser um PDF válido."
    );
    expect(enviarEmail).not.toHaveBeenCalled();
  });

  it("paciente sem e-mail vira 422 com a mensagem de cadastro", async () => {
    const enviarEmail = vi.fn(async () => ({
      success: false as const,
      reason: "PACIENTE_SEM_EMAIL" as const,
      mensagem:
        "Este paciente não tem e-mail cadastrado. Cadastre um e-mail na ficha do paciente para enviar o plano.",
    }));
    const testApp = await buildTestApp(
      enviarEmail as unknown as PatientPlanService["enviarEmail"]
    );

    const response = await testApp.inject({
      method: "POST",
      url: `/plans/${PLAN_ID}/enviar-email`,
      ...multipartPayload("plano.pdf", pdfBytes(2048)),
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().codigo).toBe("PACIENTE_SEM_EMAIL");
  });

  it("falha de envio vira 502 genérico, sem detalhe interno", async () => {
    const enviarEmail = vi.fn(async () => ({
      success: false as const,
      reason: "FALHA_ENVIO_EMAIL" as const,
      erro: new Error("SES: credencial inválida xyz"),
    }));
    const testApp = await buildTestApp(
      enviarEmail as unknown as PatientPlanService["enviarEmail"]
    );

    const response = await testApp.inject({
      method: "POST",
      url: `/plans/${PLAN_ID}/enviar-email`,
      ...multipartPayload("plano.pdf", pdfBytes(2048)),
    });

    expect(response.statusCode).toBe(502);
    expect(response.json().codigo).toBe("FALHA_ENVIO_EMAIL");
    expect(response.body).not.toContain("credencial");
  });
});
