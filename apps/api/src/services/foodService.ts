import type { FoodCreateInput, FoodUpdateInput, ListFoodResult, ListFoodByIdsResult, CreateFoodResult, UpdateFoodResult, DeleteFoodResult } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { FoodFilters, FoodRepository } from "../repositories/foodRepository.js";
import { FonteAlimento } from "@prisma/client";

type FoodServiceDependencies = {
  sessions: SessionRepository;
  foods: FoodRepository;
};

// não é case sensitive
function isFonteAlimento(value: string): value is FonteAlimento {
  return Object.values(FonteAlimento).includes(value as FonteAlimento);
}

export function createFoodService({
  sessions,
  foods,
}: FoodServiceDependencies) {
  return {
    async list(sessionId: string, filters: FoodFilters): Promise<ListFoodResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await foods.list(filters);
      return { success: true, data: result };

    },

    async listByIds(sessionId: string, ids: string[]): Promise<ListFoodByIdsResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await foods.listByIds(ids);
      return { success: true, data: result };
    },

    async create(sessionId: string, input: FoodCreateInput): Promise<CreateFoodResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { medidaId: _medidaId, planoId: _planoId, ...foodData } = input;

      if (!isFonteAlimento(foodData.fonte)) {
        throw new Error("Fonte de alimento inválida");
      }

      const result = await foods.create({
        ...foodData,
        fonte: foodData.fonte,
      }, ownerId);
      return { success: true, data: result };
    },

    async update(
      sessionId: string,
      foodId: string,
      input: FoodUpdateInput
    ): Promise<UpdateFoodResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const existing = await foods.find(foodId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { medidaId: _medidaId, planoId: _planoId, ...foodData } = input;

      const result = await foods.update(foodId, {
        ...foodData,
        fonte: foodData.fonte! as string as FonteAlimento, // FonteAlimento é obrigatória no update
      });
      return { success: true, data: result };
    },

    async remove(sessionId: string, foodId: string): Promise<DeleteFoodResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      await foods.remove(foodId);
      return { success: true };
    },
  };
}

export type FoodService = ReturnType<typeof createFoodService>;
