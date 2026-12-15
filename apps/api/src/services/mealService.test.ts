import { describe, expect, it, vi } from "vitest";
import {
  TYPE_MEAL,
  type MealListData,
  type MealRecord,
  type MealUsage,
} from "@salgaapp/shared";
import type { MealRepository } from "../repositories/mealRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { createMealService } from "./mealService.js";

const OWNER_ID = "owner-id";
const OTHER_ID = "other-id";
const SESSION_ID = "session-id";

function mealListData(overrides: Partial<MealListData> = {}): MealListData {
  return {
    id: "meal-id",
    nome: "Refeição composta",
    descricao: null,
    tipo: TYPE_MEAL.COMPOSED,
    porcaoGramas: null,
    energiaKcal: 999,
    proteinaG: null,
    lipidiosG: null,
    carboidratoG: null,
    fibraG: null,
    sodioMg: null,
    criadoEm: new Date(),
    atualizadoEm: new Date(),
    itens: [],
    usos: 0,
    criadoPor: OWNER_ID,
    ...overrides,
  };
}

function mealRecord(overrides: Partial<MealListData> = {}): MealRecord {
  const { usos: _usos, ...list } = mealListData(overrides);
  void _usos;
  return {
    ...list,
    itens: list.itens.map((item) => ({
      id: item.id,
      alimentoId: item.alimentoId,
      nome: item.nome,
      gramas: item.gramas,
      medidaId: item.medidaId,
      medidaDescricao: item.medidaDescricao,
      quantidadeMedida: item.quantidadeMedida,
      ordem: item.ordem,
    })),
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

function nutritionistsMock(
  papel: "NUTRICIONISTA" | "ADMINISTRADOR" = "NUTRICIONISTA"
): NutritionistRepository {
  return {
    findProfile: async () => ({
      id: OWNER_ID,
      email: "nutri@exemplo.com",
      nome: "Nutri",
      crn: "12345",
      papel,
    }),
  } as unknown as NutritionistRepository;
}

function mealsMock(overrides: Partial<MealRepository> = {}): MealRepository {
  return {
    find: async () => null,
    create: async () => mealRecord(),
    list: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
    update: async () => mealRecord(),
    remove: async () => true,
    archive: async () =>
      mealRecord({ arquivadoEm: new Date("2026-12-08T10:00:00.000Z") }),
    restore: async () => mealRecord(),
    findUso: async () => ({ planos: [], totalPlanos: 0 }),
    duplicate: async () => mealRecord(),
    ...overrides,
  };
}

function service(
  overrides: {
    sessions?: SessionRepository;
    meals?: MealRepository;
    nutritionists?: NutritionistRepository;
    audit?: { record: ReturnType<typeof vi.fn> };
  } = {}
) {
  return createMealService({
    sessions: overrides.sessions ?? sessionsMock(OWNER_ID),
    meals: overrides.meals ?? mealsMock(),
    nutritionists: overrides.nutritionists ?? nutritionistsMock(),
    audit: overrides.audit,
  });
}

function auditMock() {
  const record = vi.fn(async () => {});
  return { audit: { record }, record };
}

describe("mealService.list", () => {
  it("returns calculated nutrients in the items list", async () => {
    const meal = mealListData({
      itens: [
        {
          id: "item-id",
          alimentoId: "food-id",
          nome: "Alimento",
          gramas: 50,
          medidaId: null,
          medidaDescricao: null,
          quantidadeMedida: null,
          ordem: 1,
          alimento: {
            porcaoReferencia: 100,
            energiaKcal: 201,
            proteinaG: null,
            carboidratoG: null,
            lipidiosG: null,
            fibraG: null,
            sodioMg: null,
          },
        },
      ],
    });

    const result = await service({
      meals: mealsMock({
        list: async () => ({ items: [meal], total: 1, page: 1, pageSize: 50 }),
      }),
    }).list(SESSION_ID, {});

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.items[0]?.energiaKcal).toBe(101);
    expect(result.data).not.toHaveProperty("itens");
  });

  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).list(
      SESSION_ID,
      {}
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve a refeição preparada sem recalcular os nutrientes", async () => {
    const meal = mealListData({
      nome: "Refeição preparada",
      tipo: TYPE_MEAL.PREPARED,
      porcaoGramas: 200,
      energiaKcal: 250,
      proteinaG: 10,
      lipidiosG: 5,
      carboidratoG: 30,
      fibraG: 2,
      sodioMg: 100,
      itens: [],
    });

    const result = await service({
      meals: mealsMock({
        list: async () => ({ items: [meal], total: 1, page: 1, pageSize: 50 }),
      }),
    }).list(SESSION_ID, {});

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.items[0]?.energiaKcal).toBe(250);
    expect(result.data.items[0]?.itens).toEqual([]);
    expect(result.data.items[0]?.usos).toBe(0);
  });
});

describe("mealService.create", () => {
  const input = {
    nome: "Nova refeição",
    tipo: TYPE_MEAL.PREPARED,
    energiaKcal: 100,
    proteinaG: 5,
    lipidiosG: 1,
    carboidratoG: 10,
    fibraG: 1,
    sodioMg: 10,
    porcaoGramas: 100,
  };

  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const svc = service({
      sessions: sessionsMock(null),
      meals: mealsMock({
        create: async () => {
          throw new Error("não deve ser chamado");
        },
      }),
    });

    const result = await svc.create(SESSION_ID, input);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("cria a refeição para o dono da sessão", async () => {
    const record = mealRecord({ nome: "Nova refeição" });
    const created: Array<{ ownerId: string }> = [];
    const svc = service({
      meals: mealsMock({
        create: async (_data, ownerId) => {
          created.push({ ownerId });
          return record;
        },
      }),
    });

    const result = await svc.create(SESSION_ID, input);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.id).toBe("meal-id");
    expect(result.data.nome).toBe("Nova refeição");
    expect(created[0]?.ownerId).toBe(OWNER_ID);
  });
});

describe("mealService.update", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).update(
      SESSION_ID,
      "meal-id",
      { nome: "Outro nome" }
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando a refeição não existe", async () => {
    const result = await service().update(SESSION_ID, "meal-id", {
      nome: "Outro nome",
    });

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("atualiza e devolve a refeição", async () => {
    const record = mealRecord({ nome: "Outro nome" });
    const svc = service({
      meals: mealsMock({
        find: async () => record,
        update: async () => record,
      }),
    });

    const result = await svc.update(SESSION_ID, "meal-id", {
      nome: "Outro nome",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nome).toBe("Outro nome");
  });

  it("responde FORBIDDEN quando quem edita não criou a receita e não é admin", async () => {
    const svc = service({
      meals: mealsMock({
        find: async () => mealRecord({ criadoPor: OTHER_ID }),
      }),
    });

    const result = await svc.update(SESSION_ID, "meal-id", {
      nome: "Outro nome",
    });

    expect(result).toEqual({
      success: false,
      reason: "FORBIDDEN",
      mensagem:
        "Apenas o nutricionista que criou ou um administrador pode editar essa refeição.",
    });
  });

  it("permite o admin editar receita sem criador (base)", async () => {
    const record = mealRecord({ criadoPor: null, nome: "Outro nome" });
    const svc = service({
      meals: mealsMock({
        find: async () => record,
        update: async () => record,
      }),
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });

    const result = await svc.update(SESSION_ID, "meal-id", {
      nome: "Outro nome",
    });

    expect(result.success).toBe(true);
  });
});

describe("mealService.remove", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).remove(
      SESSION_ID,
      "meal-id"
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("remove a refeição e responde sucesso", async () => {
    const svc = service({
      meals: mealsMock({ find: async () => mealRecord() }),
    });

    const result = await svc.remove(SESSION_ID, "meal-id");

    expect(result).toEqual({ success: true });
  });

  it("responde FORBIDDEN quando quem apaga não criou a receita e não é admin", async () => {
    const svc = service({
      meals: mealsMock({
        find: async () => mealRecord({ criadoPor: OTHER_ID }),
      }),
    });

    const result = await svc.remove(SESSION_ID, "meal-id");

    expect(result).toEqual({
      success: false,
      reason: "FORBIDDEN",
      mensagem:
        "Apenas o nutricionista que criou ou um administrador pode excluir essa refeição.",
    });
  });

  it("bloqueia a exclusão quando a receita está em uso em plano modelo", async () => {
    const uso: MealUsage = {
      planos: [{ id: "plan-1", nome: "Emagrecimento" }],
      totalPlanos: 1,
    };
    const svc = service({
      meals: mealsMock({
        find: async () => mealRecord(),
        findUso: async () => uso,
      }),
    });

    const result = await svc.remove(SESSION_ID, "meal-id");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("EM_USO");
    if (result.reason !== "EM_USO") return;
    expect(result.uso).toEqual(uso);
    expect(result.mensagem).toContain("Emagrecimento");
  });
});

describe("mealService.archive / restore / duplicate", () => {
  it("arquiva a receita do criador", async () => {
    const svc = service({
      meals: mealsMock({ find: async () => mealRecord() }),
    });

    const result = await svc.archive(SESSION_ID, "meal-id");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.arquivadoEm).not.toBeNull();
  });

  it("responde FORBIDDEN ao arquivar receita de outro nutricionista", async () => {
    const svc = service({
      meals: mealsMock({
        find: async () => mealRecord({ criadoPor: OTHER_ID }),
      }),
    });

    const result = await svc.archive(SESSION_ID, "meal-id");

    expect(result).toEqual({
      success: false,
      reason: "FORBIDDEN",
      mensagem:
        "Apenas o nutricionista que criou ou um administrador pode arquivar essa refeição.",
    });
  });

  it("restaura a receita arquivada", async () => {
    const svc = service({
      meals: mealsMock({ find: async () => mealRecord() }),
    });

    const result = await svc.restore(SESSION_ID, "meal-id");

    expect(result.success).toBe(true);
  });

  it("duplica a receita e responde NOT_FOUND quando não existe", async () => {
    const duplicated = await service().duplicate(SESSION_ID, "meal-id");

    expect(duplicated.success).toBe(true);
    if (!duplicated.success) return;
    expect(duplicated.data.id).toBe("meal-id");

    const missing = await service({
      meals: mealsMock({ duplicate: async () => null }),
    }).duplicate(SESSION_ID, "meal-id");

    expect(missing).toEqual({ success: false, reason: "NOT_FOUND" });
  });
});

describe("mealService — auditoria", () => {
  const input = {
    nome: "Nova refeição",
    tipo: TYPE_MEAL.PREPARED,
    energiaKcal: 100,
    proteinaG: 5,
    lipidiosG: 1,
    carboidratoG: 10,
    fibraG: 1,
    sodioMg: 10,
    porcaoGramas: 100,
  };

  it("registra criação, atualização, arquivamento, restauração, duplicação e exclusão com o nome da receita", async () => {
    const { audit, record } = auditMock();
    const svc = service({
      audit,
      meals: mealsMock({
        find: async () => mealRecord({ nome: "Nova refeição" }),
        create: async () => mealRecord({ nome: "Nova refeição" }),
        update: async () => mealRecord({ nome: "Nova refeição" }),
        duplicate: async () => mealRecord({ nome: "Nova refeição" }),
      }),
    });

    await svc.create(SESSION_ID, input);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "RECEITA_CRIADA",
      entidade: "receita",
      entidadeId: "meal-id",
      detalhes: "Nova refeição",
    });

    await svc.update(SESSION_ID, "meal-id", { nome: "Nova refeição" });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "RECEITA_ATUALIZADA",
      detalhes: "Nova refeição",
    }));

    await svc.archive(SESSION_ID, "meal-id");
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "RECEITA_ARQUIVADA",
    }));

    await svc.restore(SESSION_ID, "meal-id");
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "RECEITA_RESTAURADA",
    }));

    await svc.duplicate(SESSION_ID, "meal-id");
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "RECEITA_DUPLICADA",
      detalhes: "Nova refeição",
    }));

    await svc.remove(SESSION_ID, "meal-id");
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "RECEITA_EXCLUIDA",
      entidade: "receita",
      entidadeId: "meal-id",
      detalhes: "Nova refeição",
    });
  });
});
