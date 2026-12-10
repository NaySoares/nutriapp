import { describe, expect, it, vi } from "vitest";
import type { AlergicoRecord } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AlergicoRepository } from "../repositories/alergicoRepository.js";
import { createAlergicoService } from "./alergicoService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";

function alergicoRecord(overrides: Partial<AlergicoRecord> = {}): AlergicoRecord {
  return {
    id: "alergico-id",
    nome: "Amendoim",
    nomeBusca: "amendoim",
    criadoPor: OWNER_ID,
    arquivadoEm: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function sessionsMock(ownerId: string | null): SessionRepository {
  return {
    createSession: async () => ({ id: SESSION_ID, nutricionistaId: OWNER_ID }),
    findValidSession: async () => null,
    findSessionOwner: async () => ownerId,
    rotateSession: async () => 1,
    revokeSession: async () => 1,
    revokeSessions: async () => 1,
  };
}

function alergicosMock(
  overrides: Partial<AlergicoRepository> = {},
): AlergicoRepository {
  return {
    findByNomeBusca: async () => null,
    create: async () => alergicoRecord(),
    list: async () => ({ items: [alergicoRecord()], total: 1, page: 1, pageSize: 50 }),
    ...overrides,
  };
}

function service(
  overrides: {
    sessions?: SessionRepository;
    alergicos?: AlergicoRepository;
    audit?: { record: ReturnType<typeof vi.fn> };
  } = {},
) {
  return createAlergicoService({
    sessions: overrides.sessions ?? sessionsMock(OWNER_ID),
    alergicos: overrides.alergicos ?? alergicosMock(),
    audit: overrides.audit,
  });
}

function auditMock() {
  const record = vi.fn(async () => {});
  return { audit: { record }, record };
}

describe("alergicoService.list", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).list(
      SESSION_ID,
      {},
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve a página de alérgicos", async () => {
    const result = await service().list(SESSION_ID, {});

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.items).toHaveLength(1);
    expect(result.data.items[0]?.nome).toBe("Amendoim");
  });
});

describe("alergicoService.create", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).create(
      SESSION_ID,
      { nome: "Amendoim" },
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("cria com o nomeBusca normalizado e o dono da sessão, e registra auditoria", async () => {
    const created: Array<{ data: unknown; ownerId: string }> = [];
    const { audit, record } = auditMock();
    const svc = service({
      alergicos: alergicosMock({
        create: async (data, ownerId) => {
          created.push({ data, ownerId });
          return alergicoRecord();
        },
      }),
      audit,
    });

    const result = await svc.create(SESSION_ID, { nome: "  Glúten  " });

    expect(result.success).toBe(true);
    expect(created).toEqual([
      { data: { nome: "Glúten", nomeBusca: "gluten" }, ownerId: OWNER_ID },
    ]);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        nutricionistaId: OWNER_ID,
        acao: "ALERGICO_CRIADO",
        entidade: "alergico",
      }),
    );
  });

  it("devolve o existente (jaExistia) quando o nome já está no catálogo", async () => {
    const existente = alergicoRecord({ nome: "Amendoim" });
    const svc = service({
      alergicos: alergicosMock({
        findByNomeBusca: async () => existente,
        create: async () => {
          throw new Error("não deve criar duplicado");
        },
      }),
    });

    const result = await svc.create(SESSION_ID, { nome: "amendoim" });

    expect(result).toEqual({
      success: true,
      data: existente,
      jaExistia: true,
    });
  });

  it("devolve o existente quando outra criação ganha a corrida (P2002)", async () => {
    const existente = alergicoRecord({ nome: "Amendoim" });
    // O find inicial devolve null (cai no create, que lança P2002) e o
    // find da recuperação devolve o registro criado na corrida.
    let chamadas = 0;
    const svcCorrida = service({
      alergicos: alergicosMock({
        findByNomeBusca: async () => {
          chamadas += 1;
          return chamadas === 1 ? null : existente;
        },
        create: async () => {
          throw Object.assign(new Error("Unique constraint failed"), {
            code: "P2002",
          });
        },
      }),
    });

    const result = await svcCorrida.create(SESSION_ID, { nome: "Amendoim" });

    expect(result).toEqual({
      success: true,
      data: existente,
      jaExistia: true,
    });
  });

  it("relança o erro quando a corrida não deixa registro para devolver", async () => {
    const svc = service({
      alergicos: alergicosMock({
        findByNomeBusca: async () => null,
        create: async () => {
          throw Object.assign(new Error("Unique constraint failed"), {
            code: "P2002",
          });
        },
      }),
    });

    await expect(svc.create(SESSION_ID, { nome: "Amendoim" })).rejects.toThrow(
      "Unique constraint failed",
    );
  });

  it("relança erros que não são violação de unicidade", async () => {
    const svc = service({
      alergicos: alergicosMock({
        create: async () => {
          throw new Error("banco fora do ar");
        },
      }),
    });

    await expect(svc.create(SESSION_ID, { nome: "Amendoim" })).rejects.toThrow(
      "banco fora do ar",
    );
  });
});
