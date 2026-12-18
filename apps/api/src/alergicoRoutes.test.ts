import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";
import { createCsrfToken } from "./middleware/csrf.js";

// Mesmo padrão do prontuarioLembreteRoutes.test.ts: o app importa o Prisma
// Client de verdade (valor); sem o client gerado o módulo é mockado e o
// `buildApp` recebe um stub do Prisma.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const TEST_SECRET = "alergico-test-secret-com-32-caracteres";
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";
const NUTRI_ID = "00000000-0000-4000-8000-000000000002";

type StubAlergico = {
  id: string;
  nome: string;
  nomeBusca: string;
  criadoPor: string | null;
  arquivadoEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
};

let stubAlergicos: StubAlergico[] = [];

function filtrar(where: Record<string, unknown>): StubAlergico[] {
  return stubAlergicos.filter((row) => {
    if (row.arquivadoEm !== null) return false;
    if (typeof where.nomeBusca === "string" && row.nomeBusca !== where.nomeBusca)
      return false;
    const busca = (
      where.nomeBusca as { contains?: string } | undefined
    )?.contains;
    if (busca && !row.nomeBusca.includes(busca.toLowerCase())) return false;
    return true;
  });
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
    sessao: {
      findUnique: async (args: { where: { id: string } }) =>
        args.where.id === SESSION_ID
          ? { id: SESSION_ID, nutricionistaId: NUTRI_ID }
          : null,
    },
    // Guard somente-leitura da conta restaurada consulta o dono.
    nutricionista: {
      findUnique: async () => ({
        id: NUTRI_ID,
        nome: "Nutri Teste",
        prefixoNome: null,
        email: "nutri@example.com",
        crn: null,
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        bloqueioMotivo: null,
        deveTrocarSenhaEm: null,
        deletadoEm: null,
        ultimoLoginEm: null,
        restauradaEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
        assinatura: null,
      }),
    },
    alergico: {
      findMany: async (args: {
        where: Record<string, unknown>;
        orderBy: unknown;
        skip: number;
        take: number;
      }) => {
        const filtrados = filtrar(args.where).sort((a, b) =>
          a.nomeBusca.localeCompare(b.nomeBusca),
        );
        return filtrados.slice(args.skip, args.skip + args.take);
      },
      count: async (args: { where: Record<string, unknown> }) =>
        filtrar(args.where).length,
      findFirst: async (args: { where: Record<string, unknown> }) =>
        filtrar(args.where)[0] ?? null,
      create: async (args: { data: Record<string, unknown> }) => {
        const row: StubAlergico = {
          id: randomUUID(),
          nome: args.data.nome as string,
          nomeBusca: args.data.nomeBusca as string,
          criadoPor: (args.data.criadoPor as string | null) ?? null,
          arquivadoEm: null,
          criadoEm: new Date(),
          atualizadoEm: new Date(),
        };
        stubAlergicos.push(row);
        return row;
      },
    },
    auditoriaAcesso: {
      create: async () => ({ id: randomUUID() }),
    },
  } as unknown as PrismaClient;
}

// Replica o createAccessToken do authController (não exportado): o teste
// precisa de um cookie de acesso válido para a sessão do stub.
function accessToken(sessionId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sessionId,
      exp: Math.floor(Date.now() / 1000) + 15 * 60,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", TEST_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

function authHeaders() {
  // Mutação autenticada por cookie exige o token anti-CSRF
  // (double-submit): cookie + header com o mesmo valor.
  const csrf = createCsrfToken();
  return {
    cookie: `nutri_access=${accessToken(SESSION_ID)}; nutri_csrf=${csrf}`,
    "x-csrf-token": csrf,
  };
}

describe("alérgicos — rotas", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET = TEST_SECRET;
    app = await buildApp(prismaStub(), { sendResetEmail: async () => undefined, sendVerificationEmail: async () => undefined });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  beforeEach(() => {
    stubAlergicos = [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        nome: "Amendoim",
        nomeBusca: "amendoim",
        criadoPor: NUTRI_ID,
        arquivadoEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        nome: "Glúten",
        nomeBusca: "gluten",
        criadoPor: NUTRI_ID,
        arquivadoEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
  });

  it("GET /alergicos sem sessão devolve 401", async () => {
    const response = await app.inject({ method: "GET", url: "/alergicos" });
    expect(response.statusCode).toBe(401);
  });

  it("GET /alergicos lista o catálogo e filtra por q (sem acento)", async () => {
    const todos = await app.inject({
      method: "GET",
      url: "/alergicos",
      headers: authHeaders(),
    });
    expect(todos.statusCode).toBe(200);
    expect(todos.json().items.map((item: StubAlergico) => item.nome)).toEqual([
      "Amendoim",
      "Glúten",
    ]);

    const filtrados = await app.inject({
      method: "GET",
      url: "/alergicos?q=glut",
      headers: authHeaders(),
    });
    expect(filtrados.statusCode).toBe(200);
    expect(filtrados.json().items.map((item: StubAlergico) => item.nome)).toEqual([
      "Glúten",
    ]);
  });

  it("POST /alergicos cria e devolve 201; repetir o nome devolve o existente com jaExistia", async () => {
    const criado = await app.inject({
      method: "POST",
      url: "/alergicos",
      headers: authHeaders(),
      payload: { nome: "Leite e derivados" },
    });
    expect(criado.statusCode).toBe(201);
    expect(criado.json().alergico.nome).toBe("Leite e derivados");
    expect(criado.json().alergico.nomeBusca).toBe("leite e derivados");
    expect(criado.json().jaExistia).toBeUndefined();

    const repetido = await app.inject({
      method: "POST",
      url: "/alergicos",
      headers: authHeaders(),
      payload: { nome: "leite e derivados" },
    });
    expect(repetido.statusCode).toBe(201);
    expect(repetido.json().alergico.id).toBe(criado.json().alergico.id);
    expect(repetido.json().jaExistia).toBe(true);
    expect(stubAlergicos).toHaveLength(3);
  });

  it("POST /alergicos com nome vazio devolve 400", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/alergicos",
      headers: authHeaders(),
      payload: { nome: "   " },
    });
    expect(response.statusCode).toBe(400);
  });

  it("POST /alergicos sem sessão devolve 401", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/alergicos",
      payload: { nome: "Soja" },
    });
    expect(response.statusCode).toBe(401);
  });
});
