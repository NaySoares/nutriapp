import { describe, expect, it } from "vitest";
import { TYPE_MEAL, type MealListData, type MealRecord } from "@nutriapp/shared";
import type { MealRepository } from "../repositories/mealRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import { createMealService } from "./mealService.js";

describe("mealService.list", () => {
  it("returns calculated nutrients in the items list", async () => {
    const meal: MealListData = {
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
      itens: [
        {
          id: "item-id",
          alimentoId: "food-id",
          nome: "Alimento",
          gramas: 50,
          medidaId: null,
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
    };
    const mealRecord: MealRecord = {
      ...meal,
      itens: meal.itens.map((item) => ({
        id: item.id,
        alimentoId: item.alimentoId,
        nome: item.nome,
        gramas: item.gramas,
        medidaId: item.medidaId,
        quantidadeMedida: item.quantidadeMedida,
        ordem: item.ordem,
      })),
    };

    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => "owner-id",
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => null,
      create: async () => mealRecord,
      list: async () => ({ items: [meal], total: 1, page: 1, pageSize: 50 }),
      update: async () => mealRecord,
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).list("session-id", {});

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.items[0]?.energiaKcal).toBe(101);
    expect(result.data).not.toHaveProperty("itens");
  });
});

describe("mealService.list", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => null,
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => null,
      create: async () => {
        throw new Error("não deve ser chamado");
      },
      list: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
      update: async () => {
        throw new Error("não deve ser chamado");
      },
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).list(
      "session-id",
      {}
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve a refeição preparada sem recalcular os nutrientes", async () => {
    const meal: MealListData = {
      id: "meal-id",
      nome: "Refeição preparada",
      descricao: null,
      tipo: TYPE_MEAL.PREPARED,
      porcaoGramas: 200,
      energiaKcal: 250,
      proteinaG: 10,
      lipidiosG: 5,
      carboidratoG: 30,
      fibraG: 2,
      sodioMg: 100,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      itens: [],
    };
    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => "owner-id",
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => null,
      create: async () => {
        throw new Error("não deve ser chamado");
      },
      list: async () => ({ items: [meal], total: 1, page: 1, pageSize: 50 }),
      update: async () => {
        throw new Error("não deve ser chamado");
      },
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).list(
      "session-id",
      {}
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.items[0]?.energiaKcal).toBe(250);
    expect(result.data.items[0]?.itens).toEqual([]);
  });
});

describe("mealService.create", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => null,
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => null,
      create: async () => {
        throw new Error("não deve ser chamado");
      },
      list: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
      update: async () => {
        throw new Error("não deve ser chamado");
      },
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).create(
      "session-id",
      { nome: "Nova refeição", tipo: TYPE_MEAL.PREPARED, energiaKcal: 100, proteinaG: 5, lipidiosG: 1, carboidratoG: 10, fibraG: 1, sodioMg: 10, porcaoGramas: 100 }
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("cria a refeição para o dono da sessão", async () => {
    const record: MealRecord = {
      id: "meal-id",
      nome: "Nova refeição",
      descricao: null,
      tipo: TYPE_MEAL.PREPARED,
      porcaoGramas: 100,
      energiaKcal: 100,
      proteinaG: 5,
      lipidiosG: 1,
      carboidratoG: 10,
      fibraG: 1,
      sodioMg: 10,
      itens: [],
      criadoEm: new Date(),
      atualizadoEm: new Date(),
    };
    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => "owner-id",
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => null,
      create: async () => record,
      list: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
      update: async () => record,
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).create(
      "session-id",
      { nome: "Nova refeição", tipo: TYPE_MEAL.PREPARED, energiaKcal: 100, proteinaG: 5, lipidiosG: 1, carboidratoG: 10, fibraG: 1, sodioMg: 10, porcaoGramas: 100 }
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.id).toBe("meal-id");
    expect(result.data.nome).toBe("Nova refeição");
  });
});

describe("mealService.update", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => null,
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => null,
      create: async () => {
        throw new Error("não deve ser chamado");
      },
      list: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
      update: async () => {
        throw new Error("não deve ser chamado");
      },
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).update(
      "session-id",
      "meal-id",
      { nome: "Outro nome" }
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando a refeição não existe", async () => {
    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => "owner-id",
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => null,
      create: async () => {
        throw new Error("não deve ser chamado");
      },
      list: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
      update: async () => {
        throw new Error("não deve ser chamado");
      },
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).update(
      "session-id",
      "meal-id",
      { nome: "Outro nome" }
    );

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("atualiza e devolve a refeição", async () => {
    const record: MealRecord = {
      id: "meal-id",
      nome: "Outro nome",
      descricao: null,
      tipo: TYPE_MEAL.PREPARED,
      porcaoGramas: 100,
      energiaKcal: 100,
      proteinaG: 5,
      lipidiosG: 1,
      carboidratoG: 10,
      fibraG: 1,
      sodioMg: 10,
      itens: [],
      criadoEm: new Date(),
      atualizadoEm: new Date(),
    };
    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => "owner-id",
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => record,
      create: async () => record,
      list: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
      update: async () => record,
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).update(
      "session-id",
      "meal-id",
      { nome: "Outro nome" }
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nome).toBe("Outro nome");
  });
});

describe("mealService.remove", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => null,
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => null,
      create: async () => {
        throw new Error("não deve ser chamado");
      },
      list: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
      update: async () => {
        throw new Error("não deve ser chamado");
      },
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).remove(
      "session-id",
      "meal-id"
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("remove a refeição e responde sucesso", async () => {
    const sessions: SessionRepository = {
      createSession: async () => ({ id: "session-id", nutricionistaId: "owner-id" }),
      findValidSession: async () => null,
      findSessionOwner: async () => "owner-id",
      rotateSession: async () => 1,
      revokeSession: async () => 1,
      revokeSessions: async () => 1,
    };
    const meals: MealRepository = {
      find: async () => null,
      create: async () => {
        throw new Error("não deve ser chamado");
      },
      list: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
      update: async () => {
        throw new Error("não deve ser chamado");
      },
      remove: async () => true,
    };

    const result = await createMealService({ sessions, meals }).remove(
      "session-id",
      "meal-id"
    );

    expect(result).toEqual({ success: true });
  });
});
