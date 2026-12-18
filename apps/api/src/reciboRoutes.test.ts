import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";
import {
  RATE_LIMIT_ERROR_CODE,
  RECIBO_VERIFICACAO_RATE_LIMIT,
} from "./rateLimit.js";

// Mesmo mock de rateLimit.test.ts: o app importa o Prisma Client de
// verdade e o client gerado pode não existir neste ambiente.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const CODIGO_VALIDO = "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP";
const CODIGO_CANCELADO = "SALG-PQRS-TUVW-XYZA-BCDE-FGHJ";

function linhaRecibo(codigo: string) {
  if (codigo !== CODIGO_VALIDO && codigo !== CODIGO_CANCELADO) return null;
  return {
    id: "abc12345-0000-0000-0000-000000000000",
    tipo: "receita",
    valor: { toNumber: () => 250 },
    data: new Date("2026-12-05T00:00:00.000Z"),
    // O cancelado é o lançamento que voltou para pendente depois de o
    // recibo já ter sido emitido com código.
    status: codigo === CODIGO_VALIDO ? "pago" : "pendente",
    pacienteNome: "Maria Clara Silva",
    nfseNumero: codigo === CODIGO_VALIDO ? "000123" : null,
    paciente: { nome: "Maria Clara Silva" },
    nutricionista: { nome: "Ana Nutri", prefixoNome: "dra", crn: "123456" },
  };
}

function prismaStub(): PrismaClient {
  return {
    // Consentimento LGPD vigente: sem ele o guard recusa as rotas
    // privadas/admin (ver middleware/consentimento.ts).
    consentimento: {
      findFirst: async () => ({
        versaoTermo: "1",
        aceitoEm: new Date("2026-12-18T10:00:00.000Z"),
        ip: "127.0.0.1",
      }),
    },
    lancamentoFinanceiro: {
      findUnique: async ({
        where,
      }: {
        where: { codigoVerificadorRecibo: string };
      }) => linhaRecibo(where.codigoVerificadorRecibo),
    },
  } as unknown as PrismaClient;
}

async function verificar(
  app: FastifyInstance,
  codigo: string,
  ip = "203.0.113.10",
) {
  return app.inject({
    method: "POST",
    url: "/public/recibos/verificar",
    remoteAddress: ip,
    payload: { codigo },
    headers: { "content-type": "application/json" },
  });
}

describe("conferência pública do recibo (layout R1)", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp(prismaStub(), {
      sendResetEmail: async () => undefined,
      sendVerificationEmail: async () => undefined,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("código válido devolve só o mínimo: profissional, valor, data, iniciais e NFS-e", async () => {
    const response = await verificar(app, CODIGO_VALIDO);

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["x-robots-tag"]).toContain("noindex");
    expect(response.json()).toEqual({
      recibo: {
        status: "valido",
        numero: "abc12345",
        profissionalNome: "Dra. Ana Nutri",
        crn: "123456",
        valor: 250,
        data: "2026-12-05",
        pacienteIniciais: "M. S.",
        nfseNumero: "000123",
      },
    });
    // LGPD: nome completo do paciente nunca sai na resposta pública.
    expect(response.body).not.toContain("Maria");
    expect(response.body).not.toContain("Silva");
  });

  it("aceita o código digitado em minúsculas e sem hífens", async () => {
    const response = await verificar(
      app,
      CODIGO_VALIDO.toLowerCase().replace(/-/g, ""),
    );
    expect(response.statusCode).toBe(200);
    expect(response.json().recibo.status).toBe("valido");
  });

  it("lançamento que deixou de ser receita paga responde cancelado", async () => {
    const response = await verificar(app, CODIGO_CANCELADO);
    expect(response.statusCode).toBe(200);
    expect(response.json().recibo.status).toBe("cancelado");
  });

  it("código inexistente, malformado e vazio têm a mesma resposta genérica", async () => {
    const inexistente = await verificar(
      app,
      "SALG-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ",
    );
    const malformado = await verificar(app, "recibo-123");
    const vazio = await verificar(app, "");

    for (const response of [inexistente, malformado, vazio]) {
      expect(response.statusCode).toBe(404);
      expect(response.headers["cache-control"]).toBe("no-store");
    }
    expect(inexistente.json()).toEqual(malformado.json());
    expect(malformado.json()).toEqual(vazio.json());
    expect(inexistente.json().codigo).toBe("RECIBO_NAO_ENCONTRADO");
  });

  it("rate limit por IP barra varredura de códigos", async () => {
    const ip = "203.0.113.77";
    for (let i = 0; i < RECIBO_VERIFICACAO_RATE_LIMIT.max; i++) {
      const response = await verificar(
        app,
        "SALG-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ",
        ip,
      );
      expect(response.statusCode).toBe(404);
    }
    const limited = await verificar(
      app,
      "SALG-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ",
      ip,
    );
    expect(limited.statusCode).toBe(429);
    expect(limited.json().codigo).toBe(RATE_LIMIT_ERROR_CODE);
    // Outro IP continua podendo conferir.
    const outro = await verificar(app, CODIGO_VALIDO, "203.0.113.78");
    expect(outro.statusCode).toBe(200);
  });
});
