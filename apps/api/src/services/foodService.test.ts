import { describe, expect, it, vi } from "vitest";
import type {
  FoodCreateInput,
  FoodRecord,
  FoodUpdateInput,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { FoodRepository } from "../repositories/foodRepository.js";
import { createFoodService } from "./foodService.js";

// O serviço importa o enum FonteAlimento do @prisma/client em tempo de
// execução, mas o client só é gerado no `prebuild` (o passo de teste do CI
// roda antes do build). O mock reproduz os valores do enum no schema.
vi.mock("@prisma/client", () => ({
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";

function foodRecord(overrides: Partial<FoodRecord> = {}): FoodRecord {
  return {
    id: "food-id",
    fonte: "taco",
    idExterno: "1",
    nome: "Arroz branco",
    nomeBusca: "arroz branco",
    grupo: "Cereais",
    porcaoReferencia: 100,
    energiaKcal: 130,
    proteinaG: 2.7,
    lipidiosG: 0.3,
    carboidratoG: 28,
    fibraG: 0.4,
    sodioMg: 1,
    outros: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function createInput(
  overrides: Partial<FoodCreateInput> = {}
): FoodCreateInput {
  return {
    fonte: "taco",
    idExterno: "1",
    nome: "Arroz branco",
    nomeBusca: "arroz branco",
    grupo: "Cereais",
    porcaoReferencia: 100,
    energiaKcal: 130,
    proteinaG: 2.7,
    lipidiosG: 0.3,
    carboidratoG: 28,
    fibraG: 0.4,
    sodioMg: 1,
    outros: null,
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

function foodsMock(overrides: Partial<FoodRepository> = {}): FoodRepository {
  return {
    find: async () => foodRecord(),
    findByNomeBusca: async () => null,
    create: async () => foodRecord(),
    listByIds: async () => [foodRecord()],
    list: async () => ({ items: [foodRecord()], total: 1, page: 1, pageSize: 50 }),
    update: async () => foodRecord(),
    remove: async () => true,
    ...overrides,
  };
}

describe("foodService.list", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createFoodService({
      sessions: sessionsMock(null),
      foods: foodsMock(),
    });

    const result = await service.list(SESSION_ID, {});

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve a página de alimentos", async () => {
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock(),
    });

    const result = await service.list(SESSION_ID, {});

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.items).toHaveLength(1);
    expect(result.data.items[0]?.nome).toBe("Arroz branco");
  });
});

describe("foodService.listByIds", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createFoodService({
      sessions: sessionsMock(null),
      foods: foodsMock(),
    });

    const result = await service.listByIds(SESSION_ID, ["food-id"]);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve os alimentos pedidos", async () => {
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock(),
    });

    const result = await service.listByIds(SESSION_ID, ["food-id"]);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toHaveLength(1);
  });
});

describe("foodService.create", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createFoodService({
      sessions: sessionsMock(null),
      foods: foodsMock(),
    });

    const result = await service.create(SESSION_ID, createInput());

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("lança erro quando a fonte não é conhecida", async () => {
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock(),
    });

    await expect(
      service.create(SESSION_ID, createInput({ fonte: "invalida" }))
    ).rejects.toThrow("Fonte de alimento inválida");
  });

  it("cria o alimento sem medidaId e planoId e com o dono da sessão", async () => {
    const created: Array<{ data: unknown; ownerId: string }> = [];
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock({
        create: async (data, ownerId) => {
          created.push({ data, ownerId });
          return foodRecord();
        },
      }),
    });

    const result = await service.create(
      SESSION_ID,
      createInput({
        medidaId: "123e4567-e89b-12d3-a456-426614174001",
        planoId: "123e4567-e89b-12d3-a456-426614174002",
      })
    );

    expect(result.success).toBe(true);
    expect(created).toHaveLength(1);
    expect(created[0]?.ownerId).toBe(OWNER_ID);
    const data = created[0]?.data as Record<string, unknown>;
    expect(data).not.toHaveProperty("medidaId");
    expect(data).not.toHaveProperty("planoId");
    expect(data["fonte"]).toBe("taco");
    expect(data["nome"]).toBe("Arroz branco");
  });
});

describe("foodService.update", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createFoodService({
      sessions: sessionsMock(null),
      foods: foodsMock(),
    });

    const input: FoodUpdateInput = { nome: "Arroz integral" };
    const result = await service.update(SESSION_ID, "food-id", input);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando o alimento não existe", async () => {
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock({ find: async () => null }),
    });

    const input: FoodUpdateInput = { nome: "Arroz integral" };
    const result = await service.update(SESSION_ID, "food-id", input);

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("atualiza o alimento sem medidaId e planoId", async () => {
    const updated: Array<{ foodId: string; data: unknown }> = [];
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock({
        update: async (foodId, data) => {
          updated.push({ foodId, data });
          return foodRecord({ nome: "Arroz integral" });
        },
      }),
    });

    const input: FoodUpdateInput = {
      nome: "Arroz integral",
      medidaId: "123e4567-e89b-12d3-a456-426614174001",
      planoId: "123e4567-e89b-12d3-a456-426614174002",
    };
    const result = await service.update(SESSION_ID, "food-id", input);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nome).toBe("Arroz integral");
    expect(updated[0]?.foodId).toBe("food-id");
    const data = updated[0]?.data as Record<string, unknown>;
    expect(data).not.toHaveProperty("medidaId");
    expect(data).not.toHaveProperty("planoId");
  });
});

describe("foodService.remove", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createFoodService({
      sessions: sessionsMock(null),
      foods: foodsMock(),
    });

    const result = await service.remove(SESSION_ID, "food-id");

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("remove o alimento e responde sucesso", async () => {
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock(),
    });

    const result = await service.remove(SESSION_ID, "food-id");

    expect(result).toEqual({ success: true });
  });
});

describe("foodService.importFoods", () => {
  const CSV_VALIDO =
    "nome,categoria,porcao,kcal,proteina,carboidrato,gordura,fibra\n" +
    "Banana-prata,Frutas,100 g,98,1.3,26,0.1,2\n" +
    "Aveia em flocos,Cereais e derivados,100 g,394,13.9,66.6,8.5,9.1";

  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createFoodService({
      sessions: sessionsMock(null),
      foods: foodsMock(),
    });

    const result = await service.importFoods(SESSION_ID, {
      csvText: CSV_VALIDO,
      sobrescrever: false,
    });

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("importa as linhas válidas como alimentos manuais", async () => {
    const created: Array<{ nome: string; fonte: string }> = [];
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock({
        create: async (data) => {
          created.push({ nome: data.nome, fonte: data.fonte });
          return foodRecord({ nome: data.nome });
        },
      }),
    });

    const result = await service.importFoods(SESSION_ID, {
      csvText: CSV_VALIDO,
      sobrescrever: false,
    });

    expect(result).toEqual({
      success: true,
      data: { importados: 2, atualizados: 0, ignorados: 0, erros: [] },
    });
    expect(created).toHaveLength(2);
    expect(created[0]).toEqual({ nome: "Banana-prata", fonte: "manual" });
  });

  it("ignora linhas inválidas e lista o motivo por linha", async () => {
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock(),
    });

    const result = await service.importFoods(SESSION_ID, {
      csvText:
        "nome,kcal,proteina,carboidrato,gordura\n" +
        ",100,1,2,3\n" +
        "Arroz,130,2.7,28,0.2",
      sobrescrever: false,
    });

    expect(result).toEqual({
      success: true,
      data: {
        importados: 1,
        atualizados: 0,
        ignorados: 1,
        erros: [{ linha: 2, nome: "(sem nome)", motivo: "nome ausente" }],
      },
    });
  });

  it("ignora alimento existente sem sobrescrever e atualiza com sobrescrever", async () => {
    const existing = foodRecord({ nome: "Banana-prata", nomeBusca: "banana-prata" });
    const updated: string[] = [];
    const created: string[] = [];
    const service = createFoodService({
      sessions: sessionsMock(OWNER_ID),
      foods: foodsMock({
        findByNomeBusca: async (_fonte, nomeBusca) =>
          nomeBusca === "banana-prata" ? existing : null,
        update: async (foodId) => {
          updated.push(foodId);
          return existing;
        },
        create: async (data) => {
          created.push(data.nome);
          return foodRecord({ nome: data.nome });
        },
      }),
    });

    const semSobrescrever = await service.importFoods(SESSION_ID, {
      csvText:
        "nome,kcal,proteina,carboidrato,gordura\nBanana-prata,98,1.3,26,0.1",
      sobrescrever: false,
    });
    expect(semSobrescrever).toEqual({
      success: true,
      data: {
        importados: 0,
        atualizados: 0,
        ignorados: 1,
        erros: [
          {
            linha: 2,
            nome: "Banana-prata",
            motivo: "já existe um alimento com esse nome",
          },
        ],
      },
    });
    expect(created).toHaveLength(0);

    const comSobrescrever = await service.importFoods(SESSION_ID, {
      csvText:
        "nome,kcal,proteina,carboidrato,gordura\nBanana-prata,98,1.3,26,0.1",
      sobrescrever: true,
    });
    expect(comSobrescrever).toEqual({
      success: true,
      data: { importados: 0, atualizados: 1, ignorados: 0, erros: [] },
    });
    expect(updated).toEqual(["food-id"]);
  });
});
