import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { buildApp } from "./app.js";
import { createCsrfToken } from "./middleware/csrf.js";

// Mesmo padrão do adminRoutes.test.ts: o app importa o Prisma Client de
// verdade (valor); sem o client gerado o módulo é mockado e o `buildApp`
// recebe um stub do Prisma.
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: { JsonNull: null },
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const TEST_SECRET = "test-session-secret-com-32-caracteres";
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";
const ADMIN_ID = "00000000-0000-4000-8000-000000000001";
const NUTRI_ID = "00000000-0000-4000-8000-000000000002";

// O papel do perfil devolvido pelo stub — cada teste escolhe qual usar.
let stubPapel: "NUTRICIONISTA" | "ADMINISTRADOR" = "ADMINISTRADOR";

type StubUser = {
  id: string;
  nome: string;
  email: string;
  crn: string | null;
  papel: "NUTRICIONISTA" | "ADMINISTRADOR";
  criadoEm: Date;
  atualizadoEm: Date;
  assinatura: {
    planoId: string;
    status: "ativa" | "inadimplente" | "cancelada" | "teste";
    currentPeriodEnd: Date | null;
  } | null;
};

function baseUsers(): StubUser[] {
  return [
    {
      id: ADMIN_ID,
      nome: "Admin",
      email: "admin@salgaapp.local",
      crn: null,
      papel: "ADMINISTRADOR",
      criadoEm: new Date("2026-11-01T10:00:00.000Z"),
      atualizadoEm: new Date("2026-11-01T10:00:00.000Z"),
      assinatura: null,
    },
    {
      id: NUTRI_ID,
      nome: "Ana Souza",
      email: "ana@example.com",
      crn: "CRN-3 12345",
      papel: "NUTRICIONISTA",
      criadoEm: new Date("2026-12-01T10:00:00.000Z"),
      atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
      assinatura: {
        planoId: "unico",
        status: "ativa",
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
      },
    },
  ];
}

let stubUsers: StubUser[] = baseUsers();

type StubNotificacao = {
  id: string;
  nutricionistaId: string;
  tipo: string;
  titulo: string;
  mensagem: string;
  lida: boolean;
  link: string | null;
  agendamentoId: string | null;
  pacienteId: string | null;
  acoes: unknown;
  remetenteId: string | null;
  loteId: string | null;
  chave: string;
  criadoEm: Date;
  atualizadoEm: Date;
};

let stubNotificacoes: StubNotificacao[] = [];

type StubDispensa = {
  id: string;
  nutricionistaId: string;
  chave: string;
  conteudoHash: string;
  titulo: string;
  mensagem: string;
  criadoEmOriginal: Date;
  remetenteId: string | null;
  loteId: string | null;
  dispensadaEm: Date;
};

let stubDispensas: StubDispensa[] = [];

function baseNotificacoes(): StubNotificacao[] {
  return [
    {
      id: "10000000-0000-4000-8000-000000000001",
      nutricionistaId: ADMIN_ID,
      tipo: "pagamento",
      titulo: "Pagamento pendente de Maria Silva",
      mensagem: "Consulta de 09/12/2026 — R$ 150,00 ainda não foi paga.",
      lida: false,
      link: "/app/financeiro",
      agendamentoId: "20000000-0000-4000-8000-000000000001",
      pacienteId: "30000000-0000-4000-8000-000000000001",
      acoes: null,
      remetenteId: null,
      loteId: null,
      chave: "pagamento:20000000-0000-4000-8000-000000000001",
      criadoEm: new Date("2026-12-09T12:00:00.000Z"),
      atualizadoEm: new Date("2026-12-09T12:00:00.000Z"),
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      nutricionistaId: ADMIN_ID,
      tipo: "consulta_vencida",
      titulo: "Consulta com João Santos vencida",
      mensagem: "Consulta de hoje às 09:00 ainda sem desfecho.",
      lida: false,
      link: "/app/agenda",
      agendamentoId: "20000000-0000-4000-8000-000000000002",
      pacienteId: "30000000-0000-4000-8000-000000000002",
      acoes: [
        { id: "concluir", rotulo: "Concluir", tipo: "concluir_consulta" },
        { id: "remarcar", rotulo: "Remarcar", tipo: "link", url: "/app/agenda" },
        { id: "falta", rotulo: "Marcar falta", tipo: "marcar_falta" },
      ],
      remetenteId: null,
      loteId: null,
      chave: "consulta-vencida:20000000-0000-4000-8000-000000000002:2026-12-09",
      criadoEm: new Date("2026-12-09T12:30:00.000Z"),
      atualizadoEm: new Date("2026-12-09T12:30:00.000Z"),
    },
  ];
}

function filtrarNotificacoes(
  where: Record<string, unknown> = {}
): StubNotificacao[] {
  return stubNotificacoes.filter((row) => {
    for (const [key, value] of Object.entries(where)) {
      if ((row as unknown as Record<string, unknown>)[key] !== value) {
        return false;
      }
    }
    return true;
  });
}

function filtrarDispensas(
  where: Record<string, unknown> = {}
): StubDispensa[] {
  return stubDispensas.filter((row) => {
    for (const [key, value] of Object.entries(where)) {
      if ((row as unknown as Record<string, unknown>)[key] !== value) {
        return false;
      }
    }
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
    nutricionista: {
      findUnique: async (args: { where: { id: string } }) => {
        const user = stubUsers.find((item) => item.id === args.where.id);
        if (!user) return null;
        return { ...user, papel: user.id === ADMIN_ID ? stubPapel : user.papel };
      },
      findMany: async () => stubUsers,
      count: async (args?: { where?: { papel?: string } }) =>
        args?.where?.papel
          ? stubUsers.filter((item) => item.papel === args.where?.papel).length
          : stubUsers.length,
      update: async (args: {
        where: { id: string };
        data: { papel: "NUTRICIONISTA" | "ADMINISTRADOR" };
      }) => {
        const user = stubUsers.find((item) => item.id === args.where.id);
        if (!user) throw new Error("registro não encontrado");
        user.papel = args.data.papel;
        return user;
      },
    },
    sessao: {
      create: async () => ({ id: SESSION_ID, nutricionistaId: ADMIN_ID }),
      findFirst: async () => null,
      findUnique: async () => ({ nutricionistaId: ADMIN_ID }),
    },
    resetSenha: {
      findFirst: async () => null,
    },
    configuracaoNutricionista: {
      findUnique: async () => null,
    },
    agendamento: {
      findMany: async () => [],
    },
    paciente: {
      findMany: async () => [],
      count: async () => 0,
    },
    medicao: {
      findFirst: async () => null,
    },
    lancamentoFinanceiro: {
      findMany: async () => [],
    },
    notificacao: {
      upsert: async (args: {
        where: { chave: string };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const existente = stubNotificacoes.find(
          (row) => row.chave === args.where.chave
        );
        if (existente) {
          Object.assign(existente, args.update, {
            atualizadoEm: new Date(),
          });
          return existente;
        }
        // O `create` usa `connect` nas relações (ver toCreateData): o
        // stub achata para os escalares, como o Prisma faria.
        const create = args.create as {
          nutricionista?: { connect: { id: string } };
          agendamento?: { connect: { id: string } };
          paciente?: { connect: { id: string } };
        };
        const row: StubNotificacao = {
          id: randomUUID(),
          ...(args.create as unknown as Omit<StubNotificacao, "id" | "criadoEm" | "atualizadoEm">),
          nutricionistaId: create.nutricionista?.connect.id ?? "",
          agendamentoId: create.agendamento?.connect.id ?? null,
          pacienteId: create.paciente?.connect.id ?? null,
          criadoEm: new Date(),
          atualizadoEm: new Date(),
        };
        stubNotificacoes.push(row);
        return row;
      },
      findMany: async (args: {
        where?: Record<string, unknown>;
        skip?: number;
        take?: number;
      }) => {
        const rows = filtrarNotificacoes(args.where).sort(
          (a, b) => b.criadoEm.getTime() - a.criadoEm.getTime()
        );
        return rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? rows.length));
      },
      count: async (args?: { where?: Record<string, unknown> }) =>
        filtrarNotificacoes(args?.where).length,
      findFirst: async (args: { where?: Record<string, unknown> }) =>
        filtrarNotificacoes(args.where)[0] ?? null,
      updateMany: async (args: {
        where?: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        const rows = filtrarNotificacoes(args.where);
        for (const row of rows) Object.assign(row, args.data);
        return { count: rows.length };
      },
      deleteMany: async (args: { where?: Record<string, unknown> }) => {
        const antes = stubNotificacoes.length;
        const remover = new Set(filtrarNotificacoes(args.where));
        stubNotificacoes = stubNotificacoes.filter((row) => !remover.has(row));
        return { count: antes - stubNotificacoes.length };
      },
    },
    notificacaoDispensada: {
      findUnique: async (args: {
        where: {
          nutricionistaId_chave: { nutricionistaId: string; chave: string };
        };
      }) =>
        stubDispensas.find(
          (row) =>
            row.nutricionistaId ===
              args.where.nutricionistaId_chave.nutricionistaId &&
            row.chave === args.where.nutricionistaId_chave.chave
        ) ?? null,
      upsert: async (args: {
        where: {
          nutricionistaId_chave: { nutricionistaId: string; chave: string };
        };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const chave = args.where.nutricionistaId_chave;
        const existente = stubDispensas.find(
          (row) =>
            row.nutricionistaId === chave.nutricionistaId &&
            row.chave === chave.chave
        );
        if (existente) {
          Object.assign(existente, args.update);
          return existente;
        }
        const row: StubDispensa = {
          id: randomUUID(),
          ...(args.create as unknown as Omit<
            StubDispensa,
            "id" | "dispensadaEm"
          >),
          dispensadaEm: new Date(),
        };
        stubDispensas.push(row);
        return row;
      },
      findMany: async (args: { where?: Record<string, unknown> }) =>
        filtrarDispensas(args.where),
      deleteMany: async (args: { where?: Record<string, unknown> }) => {
        const antes = stubDispensas.length;
        const remover = new Set(filtrarDispensas(args.where));
        stubDispensas = stubDispensas.filter((row) => !remover.has(row));
        return { count: antes - stubDispensas.length };
      },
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
    })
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

describe("GET /notifications", () => {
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

  it("lista as notificações com as ações e a contagem de não lidas", async () => {
    stubPapel = "ADMINISTRADOR";
    stubNotificacoes = baseNotificacoes();
    stubDispensas = [];

    const response = await app.inject({
      method: "GET",
      url: "/notifications",
      headers: authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.notificacoes.total).toBe(2);
    expect(body.notificacoes.naoLidas).toBe(2);
    // A mais recente primeiro.
    expect(body.notificacoes.items[0].tipo).toBe("consulta_vencida");
    expect(body.notificacoes.items[0].acoes).toHaveLength(3);
    expect(body.notificacoes.items[0].acoes[0]).toEqual({
      id: "concluir",
      rotulo: "Concluir",
      tipo: "concluir_consulta",
    });
    expect(body.notificacoes.items[1].tipo).toBe("pagamento");
  });

  it("responde 401 sem sessão", async () => {
    const response = await app.inject({ method: "GET", url: "/notifications" });
    expect(response.statusCode).toBe(401);
    expect(response.json().codigo).toBe("NAO_AUTENTICADO");
  });

  it("responde 400 com query inválida", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/notifications?page=0",
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().codigo).toBe("DADOS_INVALIDOS");
  });
});

describe("PATCH /notifications/:id/read, POST /notifications/read-all e DELETE /notifications/:id", () => {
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

  it("marca uma como lida, marca todas e remove", async () => {
    stubPapel = "ADMINISTRADOR";
    stubNotificacoes = baseNotificacoes();
    stubDispensas = [];
    const id = "10000000-0000-4000-8000-000000000001";

    const lida = await app.inject({
      method: "PATCH",
      url: `/notifications/${id}/read`,
      headers: authHeaders(),
    });
    expect(lida.statusCode).toBe(200);
    expect(lida.json().notificacao.lida).toBe(true);

    const todas = await app.inject({
      method: "POST",
      url: "/notifications/read-all",
      headers: authHeaders(),
    });
    expect(todas.statusCode).toBe(200);
    expect(todas.json().atualizadas).toBe(1);

    const removida = await app.inject({
      method: "DELETE",
      url: `/notifications/${id}`,
      headers: authHeaders(),
    });
    expect(removida.statusCode).toBe(200);

    const deNovo = await app.inject({
      method: "DELETE",
      url: `/notifications/${id}`,
      headers: authHeaders(),
    });
    expect(deNovo.statusCode).toBe(404);
  });

  it("responde 404 ao marcar como lida uma notificação inexistente", async () => {
    stubNotificacoes = baseNotificacoes();
    stubDispensas = [];
    const response = await app.inject({
      method: "PATCH",
      url: "/notifications/10000000-0000-4000-8000-000000000099/read",
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(404);
  });
});

describe("POST /admin/notificacoes e GET /admin/notificacoes", () => {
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

  it("admin envia aviso para todos (exceto ele mesmo) e lista os enviados", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubNotificacoes = [];
    stubDispensas = [];

    const criado = await app.inject({
      method: "POST",
      url: "/admin/notificacoes",
      headers: authHeaders(),
      payload: {
        titulo: "Manutenção programada",
        mensagem: "Sistema fora do ar no sábado.",
        destino: { tipo: "todos" },
      },
    });
    expect(criado.statusCode).toBe(200);
    expect(criado.json().aviso.total).toBe(1);
    expect(criado.json().aviso.titulo).toBe("Manutenção programada");

    const lista = await app.inject({
      method: "GET",
      url: "/admin/notificacoes",
      headers: authHeaders(),
    });
    expect(lista.statusCode).toBe(200);
    const body = lista.json();
    expect(body.avisos.total).toBe(1);
    expect(body.avisos.items[0].total).toBe(1);
    expect(body.avisos.items[0].lidas).toBe(0);
    expect(body.avisos.items[0].destinatarios[0].nome).toBe("Ana Souza");
  });

  it("responde 400 com corpo inválido", async () => {
    stubPapel = "ADMINISTRADOR";
    const response = await app.inject({
      method: "POST",
      url: "/admin/notificacoes",
      headers: authHeaders(),
      payload: { titulo: "", mensagem: "M", destino: { tipo: "todos" } },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().codigo).toBe("VALIDACAO_INVALIDA");
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";
    const response = await app.inject({
      method: "POST",
      url: "/admin/notificacoes",
      headers: authHeaders(),
      payload: {
        titulo: "Aviso",
        mensagem: "Mensagem.",
        destino: { tipo: "todos" },
      },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({
      codigo: "ACESSO_NEGADO",
      mensagem: "Acesso restrito a administradores.",
    });
  });

  it("responde 404 ao enviar para nutricionista inexistente", async () => {
    stubPapel = "ADMINISTRADOR";
    const response = await app.inject({
      method: "POST",
      url: "/admin/notificacoes",
      headers: authHeaders(),
      payload: {
        titulo: "Aviso",
        mensagem: "Mensagem.",
        destino: {
          tipo: "nutricionista",
          nutricionistaId: "00000000-0000-4000-8000-000000000099",
        },
      },
    });
    expect(response.statusCode).toBe(404);
  });
});

describe("GET /admin/email/status", () => {
  const previousSecret = process.env.SESSION_SECRET;
  const previousSesFrom = process.env.SES_FROM;
  const previousSesRegion = process.env.SES_REGION;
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
    if (previousSesFrom === undefined) delete process.env.SES_FROM;
    else process.env.SES_FROM = previousSesFrom;
    if (previousSesRegion === undefined) delete process.env.SES_REGION;
    else process.env.SES_REGION = previousSesRegion;
  });

  it("devolve configurado false sem as variáveis do SES", async () => {
    stubPapel = "ADMINISTRADOR";
    delete process.env.SES_FROM;
    delete process.env.SES_REGION;
    delete process.env.AWS_DEFAULT_REGION;

    const response = await app.inject({
      method: "GET",
      url: "/admin/email/status",
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ configurado: false });
  });

  it("devolve configurado true com remetente e região definidos", async () => {
    stubPapel = "ADMINISTRADOR";
    process.env.SES_FROM = "noreply@salgaapp.local";
    process.env.SES_REGION = "us-east-1";

    const response = await app.inject({
      method: "GET",
      url: "/admin/email/status",
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ configurado: true });
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";
    const response = await app.inject({
      method: "GET",
      url: "/admin/email/status",
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(403);
  });
});

describe("POST /notifications/clear-read", () => {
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

  it("apaga só as lidas e preserva as não lidas", async () => {
    stubPapel = "ADMINISTRADOR";
    stubNotificacoes = baseNotificacoes();
    stubDispensas = [];
    const id = "10000000-0000-4000-8000-000000000001";

    const lida = await app.inject({
      method: "PATCH",
      url: `/notifications/${id}/read`,
      headers: authHeaders(),
    });
    expect(lida.statusCode).toBe(200);

    const limpas = await app.inject({
      method: "POST",
      url: "/notifications/clear-read",
      headers: authHeaders(),
    });
    expect(limpas.statusCode).toBe(200);
    expect(limpas.json()).toEqual({ removidas: 1 });

    const lista = await app.inject({
      method: "GET",
      url: "/notifications",
      headers: authHeaders(),
    });
    expect(lista.json().notificacoes.total).toBe(1);
    expect(lista.json().notificacoes.items[0].tipo).toBe("consulta_vencida");
  });

  it("retorna 0 sem nenhuma lida", async () => {
    stubPapel = "ADMINISTRADOR";
    stubNotificacoes = baseNotificacoes();
    stubDispensas = [];

    const limpas = await app.inject({
      method: "POST",
      url: "/notifications/clear-read",
      headers: authHeaders(),
    });
    expect(limpas.statusCode).toBe(200);
    expect(limpas.json()).toEqual({ removidas: 0 });
  });

  it("responde 401 sem sessão", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/notifications/clear-read",
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().codigo).toBe("NAO_AUTENTICADO");
  });
});

describe("DELETE /admin/notificacoes/:id", () => {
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

  it("admin exclui o aviso enviado e ele some da listagem", async () => {
    stubPapel = "ADMINISTRADOR";
    stubUsers = baseUsers();
    stubNotificacoes = [];
    stubDispensas = [];

    const criado = await app.inject({
      method: "POST",
      url: "/admin/notificacoes",
      headers: authHeaders(),
      payload: {
        titulo: "Manutenção programada",
        mensagem: "Sistema fora do ar no sábado.",
        destino: { tipo: "todos" },
      },
    });
    expect(criado.statusCode).toBe(200);
    const loteId = criado.json().aviso.loteId as string;

    const excluido = await app.inject({
      method: "DELETE",
      url: `/admin/notificacoes/${loteId}`,
      headers: authHeaders(),
    });
    expect(excluido.statusCode).toBe(200);
    expect(excluido.json().aviso).toEqual({
      loteId,
      titulo: "Manutenção programada",
      removidas: 1,
    });

    const lista = await app.inject({
      method: "GET",
      url: "/admin/notificacoes",
      headers: authHeaders(),
    });
    expect(lista.json().avisos.total).toBe(0);

    const deNovo = await app.inject({
      method: "DELETE",
      url: `/admin/notificacoes/${loteId}`,
      headers: authHeaders(),
    });
    expect(deNovo.statusCode).toBe(404);
  });

  it("responde 404 para lote desconhecido e para loteId inválido", async () => {
    stubPapel = "ADMINISTRADOR";
    stubNotificacoes = [];
    stubDispensas = [];

    const desconhecido = await app.inject({
      method: "DELETE",
      url: "/admin/notificacoes/10000000-0000-4000-8000-000000000099",
      headers: authHeaders(),
    });
    expect(desconhecido.statusCode).toBe(404);

    const invalido = await app.inject({
      method: "DELETE",
      url: "/admin/notificacoes/nao-e-uuid",
      headers: authHeaders(),
    });
    expect(invalido.statusCode).toBe(404);
  });

  it("responde 403 para nutricionista comum", async () => {
    stubPapel = "NUTRICIONISTA";
    const response = await app.inject({
      method: "DELETE",
      url: "/admin/notificacoes/10000000-0000-4000-8000-000000000001",
      headers: authHeaders(),
    });
    expect(response.statusCode).toBe(403);
  });

  it("responde 401 sem sessão", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: "/admin/notificacoes/10000000-0000-4000-8000-000000000001",
    });
    expect(response.statusCode).toBe(401);
  });
});
