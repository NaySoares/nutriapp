import type { FoodCreateInput, FoodUpdateInput, ListFoodResult, ListFoodByIdsResult, CreateFoodResult, UpdateFoodResult, DeleteFoodResult, ImportFoodsResult, FoodImportError } from "@salgaapp/shared";
import { normalizeSearchName, parseFoodCsv } from "@salgaapp/shared";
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

/** Extrai os gramas da porção ("100 g" → 100); sem número, assume 100 g. */
function porcaoEmGramas(portion: string): number {
  const match = portion.match(/(\d+(?:[.,]\d+)?)/);
  const value = match ? Number(match[1]!.replace(",", ".")) : NaN;
  return Number.isFinite(value) && value > 0 ? value : 100;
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

    /**
     * Importação em massa por CSV (só administradores — a rota é /admin).
     * Linhas válidas viram alimentos com fonte `manual`; linhas inválidas
     * são ignoradas e listadas em `erros`. Com `sobrescrever`, alimentos
     * com o mesmo nome são atualizados em vez de ignorados.
     */
    async importFoods(
      sessionId: string,
      input: { csvText: string; sobrescrever: boolean },
    ): Promise<ImportFoodsResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const rows = parseFoodCsv(input.csvText);
      const erros: FoodImportError[] = [];
      let importados = 0;
      let atualizados = 0;
      let ignorados = 0;

      for (const [index, row] of rows.entries()) {
        const linha = index + 2; // linha 1 é o cabeçalho
        if (!row.valid) {
          ignorados++;
          erros.push({
            linha,
            nome: row.name || "(sem nome)",
            motivo: row.error ?? "linha inválida",
          });
          continue;
        }

        const nomeBusca = normalizeSearchName(row.name);
        const data = {
          fonte: FonteAlimento.manual,
          idExterno: null,
          nome: row.name,
          nomeBusca,
          grupo: row.category,
          porcaoReferencia: porcaoEmGramas(row.portion),
          energiaKcal: row.kcal,
          proteinaG: row.protein,
          lipidiosG: row.fat,
          carboidratoG: row.carbs,
          fibraG: row.fiber,
          sodioMg: 0, // o CSV não tem sódio
          outros: null,
        };

        const existing = await foods.findByNomeBusca(
          FonteAlimento.manual,
          nomeBusca,
        );
        if (existing) {
          if (!input.sobrescrever) {
            ignorados++;
            erros.push({
              linha,
              nome: row.name,
              motivo: "já existe um alimento com esse nome",
            });
            continue;
          }
          await foods.update(existing.id, { ...data });
          atualizados++;
          continue;
        }

        await foods.create(data, ownerId);
        importados++;
      }

      return {
        success: true,
        data: { importados, atualizados, ignorados, erros },
      };
    },
  };
}

export type FoodService = ReturnType<typeof createFoodService>;
