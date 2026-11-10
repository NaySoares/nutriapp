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
