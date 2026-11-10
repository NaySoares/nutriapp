import { type CreateMealResult, type ListMealResult, type DeleteMealResult, type MealCreate, type MealUpdate, type UpdateMealResult, TYPE_MEAL, TypeMeal, MealListData, calculateMacronutrients } from "@nutriapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { MealRepository } from "../repositories/mealRepository.js";

type MealServiceDependencies = {
  sessions: SessionRepository;
  meals: MealRepository;
};

export type MealFilters = {
  q?: string;
  tipo?: TypeMeal;
  page?: number; // começa em 1
  pageSize?: number; // padrão 50, máximo 100
};

export function createMealService({
  sessions,
  meals,
}: MealServiceDependencies) {
  return {
    async list(sessionId: string, filters: MealFilters): Promise<ListMealResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await meals.list(filters);

      const items = result.items.map(({ itens, ...meal }): MealListData => {
        if (meal.tipo !== TYPE_MEAL.COMPOSED) return { ...meal, itens };

        return {
          ...meal,
          itens: itens,
          ...calculateMacronutrients(itens),
        };
      });

      const data = {
        ...result,
        items,
      };

      return {
        success: true,
        data,
      };
    },

    async create(sessionId: string, input: MealCreate): Promise<CreateMealResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await meals.create(input, ownerId);
      return { success: true, data: result };
    },

    async update(
      sessionId: string,
      mealId: string,
      input: MealUpdate
    ): Promise<UpdateMealResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const existing = await meals.find(mealId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      const result = await meals.update(mealId, input);
      return { success: true, data: result };
    },

    async remove(sessionId: string, mealId: string): Promise<DeleteMealResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      await meals.remove(mealId);
      return { success: true };
    },
  };
}

export type MealService = ReturnType<typeof createMealService>;
