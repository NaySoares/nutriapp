import { describe, expect, it } from "vitest";
import type {
  AuditRecordInput,
  AuditRepository,
} from "../repositories/auditRepository.js";
import { createAuditService } from "./auditService.js";

const OWNER_ID = "owner-id";
const OTHER_ID = "other-id";

function auditRepositoryMock(
  overrides: Partial<AuditRepository> = {}
): AuditRepository {
  return {
    record: async (data: AuditRecordInput) => ({
      id: "audit-id",
      nutricionistaId: data.nutricionistaId ?? null,
      acao: data.acao,
      entidade: data.entidade,
      entidadeId: data.entidadeId ?? null,
      sucesso: data.sucesso ?? true,
      detalhes: data.detalhes ?? null,
      ocorridoEm: new Date("2026-12-06T12:00:00.000Z"),
      criadoEm: new Date("2026-12-06T12:00:00.000Z"),
    }),
    list: async () => ({ items: [], total: 0 }),
    count: async () => 0,
    listUsers: async () => [],
    ...overrides,
  };
}

describe("auditService.record", () => {
  it("grava o evento com os dados recebidos", async () => {
    const recorded: AuditRecordInput[] = [];
    const service = createAuditService({
      audit: auditRepositoryMock({
        record: async (data) => {
          recorded.push(data);
          return {
            id: "audit-id",
            nutricionistaId: data.nutricionistaId ?? null,
            acao: data.acao,
            entidade: data.entidade,
            entidadeId: data.entidadeId ?? null,
            sucesso: data.sucesso ?? true,
            detalhes: data.detalhes ?? null,
            ocorridoEm: new Date(),
            criadoEm: new Date(),
          };
        },
      }),
    });

    await service.record({
      nutricionistaId: OWNER_ID,
      acao: "LOGIN_SUCESSO",
      entidade: "nutricionista",
      entidadeId: OWNER_ID,
    });

    expect(recorded).toEqual([
      {
        nutricionistaId: OWNER_ID,
        acao: "LOGIN_SUCESSO",
        entidade: "nutricionista",
        entidadeId: OWNER_ID,
      },
    ]);
  });

  it("não lança quando a gravação falha (auditoria é best-effort)", async () => {
    const service = createAuditService({
      audit: auditRepositoryMock({
        record: async () => {
          throw new Error("banco indisponível");
        },
      }),
      logger: { error: () => undefined },
    });

    await expect(
      service.record({
        nutricionistaId: OWNER_ID,
        acao: "LOGIN_SUCESSO",
        entidade: "nutricionista",
        entidadeId: OWNER_ID,
      })
    ).resolves.toBeUndefined();
  });

  it("loga erro estruturado quando a gravação falha, sem os detalhes", async () => {
    const logged: Array<{ obj: Record<string, unknown>; msg?: string }> = [];
    const service = createAuditService({
      audit: auditRepositoryMock({
        record: async () => {
          throw Object.assign(new Error("banco indisponível"), {
            code: "P1001",
          });
        },
      }),
      logger: {
        error: (obj, msg) => {
          logged.push({ obj, msg });
        },
      },
    });

    await service.record({
      nutricionistaId: null,
      acao: "LOGIN_FALHA",
      entidade: "autenticacao",
      entidadeId: null,
      sucesso: false,
      detalhes: "e-mail tentado (hash): 0123456789abcdef",
    });

    expect(logged).toHaveLength(1);
    expect(logged[0]?.obj).toEqual({
      evento: "auditoria_falha_gravacao",
      acao: "LOGIN_FALHA",
      entidade: "autenticacao",
      sucesso: false,
      nutricionistaId: null,
      err: { name: "Error", message: "banco indisponível", code: "P1001" },
    });
    expect(logged[0]?.msg).toBe("Falha ao gravar evento de auditoria");
    // O detalhe do evento não vai para o log do servidor.
    expect(JSON.stringify(logged)).not.toContain("0123456789abcdef");
  });
});

describe("auditService.list", () => {
  it("devolve itens, paginação e resumo do período", async () => {
    const items = [
      {
        id: "audit-1",
        nutricionistaId: OWNER_ID,
        acao: "LOGIN_SUCESSO",
        entidade: "nutricionista",
        entidadeId: OWNER_ID,
        sucesso: true,
        detalhes: null,
        ocorridoEm: new Date("2026-12-06T12:00:00.000Z"),
        criadoEm: new Date("2026-12-06T12:00:00.000Z"),
        nutricionista: {
          id: OWNER_ID,
          nome: "Maria",
          prefixoNome: null,
          email: "maria@example.com",
        },
      },
    ];
    const service = createAuditService({
      audit: auditRepositoryMock({
        list: async () => ({ items, total: 1 }),
        count: async (filters) =>
          filters.acao === "LOGIN_SUCESSO"
            ? 7
            : filters.acao === "LOGIN_FALHA"
              ? 2
              : 9,
        listUsers: async () => [
          { id: OWNER_ID, nome: "Maria", prefixoNome: null, email: "maria@example.com" },
          { id: OTHER_ID, nome: "João", prefixoNome: "dr" as const, email: "joao@example.com" },
        ],
      }),
    });

    const result = await service.list({ page: 1, pageSize: 20 });

    // O nome sai composto com o prefixo e sem o campo cru: Maria não
    // tem prefixo; João tem "dr" e aparece como "Dr. João" no resumo.
    expect(result.auditoria).toEqual({
      items: [
        {
          ...items[0],
          nutricionista: {
            id: OWNER_ID,
            nome: "Maria",
            email: "maria@example.com",
          },
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
    });
    expect(result.resumo).toEqual({
      totalEventos: 9,
      loginsSucesso: 7,
      loginsFalha: 2,
      usuariosAtivos: 2,
      usuarios: [
        { id: OWNER_ID, nome: "Maria", email: "maria@example.com" },
        { id: OTHER_ID, nome: "Dr. João", email: "joao@example.com" },
      ],
    });
  });

  it("o resumo ignora os filtros de ação e resultado da lista", async () => {
    const counted: Array<Record<string, unknown>> = [];
    const service = createAuditService({
      audit: auditRepositoryMock({
        list: async () => ({ items: [], total: 0 }),
        count: async (filters) => {
          counted.push(filters);
          return 0;
        },
      }),
    });

    await service.list({
      page: 1,
      pageSize: 20,
      acao: "LOGIN_FALHA",
      sucesso: false,
    });

    // O total do resumo ignora os filtros de ação e resultado da lista;
    // os KPIs de login contam por ação fixa, não pelo filtro da lista.
    expect(counted).toHaveLength(3);
    expect(counted[0]).not.toHaveProperty("acao");
    expect(counted[0]).not.toHaveProperty("sucesso");
    expect(counted[1]?.acao).toBe("LOGIN_SUCESSO");
    expect(counted[1]).not.toHaveProperty("sucesso");
    expect(counted[2]?.acao).toBe("LOGIN_FALHA");
    expect(counted[2]).not.toHaveProperty("sucesso");
  });

  it("o resumo respeita período e usuário", async () => {
    const counted: Array<Record<string, unknown>> = [];
    const service = createAuditService({
      audit: auditRepositoryMock({
        list: async () => ({ items: [], total: 0 }),
        count: async (filters) => {
          counted.push(filters);
          return 0;
        },
      }),
    });

    const de = new Date("2026-12-01T00:00:00.000Z");
    const ate = new Date("2026-12-06T23:59:59.999Z");
    await service.list({
      page: 1,
      pageSize: 20,
      de,
      ate,
      nutricionistaId: OWNER_ID,
    });

    expect(counted).toHaveLength(3);
    expect(
      counted.every(
        (filters) =>
          filters.de === de &&
          filters.ate === ate &&
          filters.nutricionistaId === OWNER_ID
      )
    ).toBe(true);
  });
});
