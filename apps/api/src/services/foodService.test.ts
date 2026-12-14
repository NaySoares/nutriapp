import { describe, expect, it, vi } from "vitest";
import type {
  FoodCreateInput,
  FoodRecord,
  FoodUpdateInput,
  FoodUsage,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { FoodRepository } from "../repositories/foodRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { createFoodService } from "./foodService.js";

// O serviço importa o enum FonteAlimento do @prisma/client em tempo de
// execução, mas o client só é gerado no `prebuild` (o passo de teste do CI
// roda antes do build). O mock reproduz os valores do enum no schema.
vi.mock("@prisma/client", () => ({
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const OWNER_ID = "owner-id";
const OTHER_ID = "other-id";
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
    criadoPor: OWNER_ID,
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

function usoVazio(): FoodUsage {
  return { receitas: [], totalReceitas: 0, planos: [], totalPlanos: 0 };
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

function foodsMock(overrides: Partial<FoodRepository> = {}): FoodRepository {
  return {
    find: async () => foodRecord(),
    findByNomeBusca: async () => null,
    findSimilarCandidates: async () => [],
    findUso: async () => usoVazio(),
    create: async () => foodRecord(),
    listByIds: async () => [foodRecord()],
    list: async () => ({ items: [foodRecord()], total: 1, page: 1, pageSize: 50 }),
    listGrupos: async () => ["Cereais e derivados", "Frutas e derivados"],
    update: async () => foodRecord(),
    remove: async () => true,
    archive: async () => foodRecord({ arquivadoEm: new Date("2026-12-08T10:00:00.000Z") }),
    restore: async () => foodRecord(),
    mergeInto: async () => ({
      receitasAtualizadas: 0,
      itensPlanoAtualizados: 0,
      medidasAtualizadas: 0,
    }),
    ...overrides,
  };
}

function service(
  overrides: {
    sessions?: SessionRepository;
    foods?: FoodRepository;
    nutritionists?: NutritionistRepository;
    audit?: { record: ReturnType<typeof vi.fn> };
  } = {}
) {
  return createFoodService({
    sessions: overrides.sessions ?? sessionsMock(OWNER_ID),
    foods: overrides.foods ?? foodsMock(),
    nutritionists: overrides.nutritionists ?? nutritionistsMock(),
    audit: overrides.audit,
  });
}

function auditMock() {
  const record = vi.fn(async () => {});
  return { audit: { record }, record };
}

describe("foodService.list", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).list(
      SESSION_ID,
      {}
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve a página de alimentos", async () => {
    const result = await service().list(SESSION_ID, {});

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.items).toHaveLength(1);
    expect(result.data.items[0]?.nome).toBe("Arroz branco");
  });
});

describe("foodService.listGrupos", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).listGrupos(
      SESSION_ID,
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve os grupos do catálogo", async () => {
    const result = await service().listGrupos(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual(["Cereais e derivados", "Frutas e derivados"]);
  });
});

describe("foodService.listByIds", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).listByIds(
      SESSION_ID,
      ["food-id"]
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve os alimentos pedidos", async () => {
    const result = await service().listByIds(SESSION_ID, ["food-id"]);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toHaveLength(1);
  });
});

describe("foodService.create", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).create(
      SESSION_ID,
      createInput()
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("lança erro quando a fonte não é conhecida", async () => {
    await expect(
      service().create(SESSION_ID, createInput({ fonte: "invalida" }))
    ).rejects.toThrow("Fonte de alimento inválida");
  });

  it("cria o alimento sem medidaId e planoId e com o dono da sessão", async () => {
    const created: Array<{ data: unknown; ownerId: string }> = [];
    const svc = service({
      foods: foodsMock({
        create: async (data, ownerId) => {
          created.push({ data, ownerId });
          return foodRecord();
        },
      }),
    });

    const result = await svc.create(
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

  it("devolve aviso de duplicado quando já existe alimento parecido, sem bloquear", async () => {
    const parecido = foodRecord({
      id: "food-similar",
      nome: "Arroz integral",
      nomeBusca: "arroz integral",
    });
    const svc = service({
      foods: foodsMock({
        findSimilarCandidates: async () => [parecido],
      }),
    });

    const result = await svc.create(
      SESSION_ID,
      createInput({ nome: "Arroz integral cozido" })
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.avisos).toHaveLength(1);
    expect(result.avisos?.[0]?.nome).toBe("Arroz integral");
  });

  it("não devolve aviso quando não há alimento parecido", async () => {
    const result = await service().create(SESSION_ID, createInput());

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.avisos).toBeUndefined();
  });
});

describe("foodService.update", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const input: FoodUpdateInput = { nome: "Arroz integral" };
    const result = await service({ sessions: sessionsMock(null) }).update(
      SESSION_ID,
      "food-id",
      input
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando o alimento não existe", async () => {
    const svc = service({ foods: foodsMock({ find: async () => null }) });
    const input: FoodUpdateInput = { nome: "Arroz integral" };
    const result = await svc.update(SESSION_ID, "food-id", input);

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("atualiza o alimento sem medidaId e planoId", async () => {
    const updated: Array<{ foodId: string; data: unknown }> = [];
    const svc = service({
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
    const result = await svc.update(SESSION_ID, "food-id", input);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nome).toBe("Arroz integral");
    expect(updated[0]?.foodId).toBe("food-id");
    const data = updated[0]?.data as Record<string, unknown>;
    expect(data).not.toHaveProperty("medidaId");
    expect(data).not.toHaveProperty("planoId");
  });

  it("responde FORBIDDEN quando quem edita não criou o alimento e não é admin", async () => {
    const svc = service({
      foods: foodsMock({
        find: async () => foodRecord({ criadoPor: OTHER_ID }),
      }),
    });

    const result = await svc.update(SESSION_ID, "food-id", {
      nome: "Arroz integral",
    });

    expect(result).toEqual({
      success: false,
      reason: "FORBIDDEN",
      mensagem:
        "Apenas o nutricionista que criou ou um administrador pode editar esse alimento.",
    });
  });

  it("responde FORBIDDEN em persona ao editar alimento TACO (sem criador)", async () => {
    // Em persona o dono é o alvo Y, não o admin logado: Y não é admin e
    // não criou o alimento da TACO, então o bloqueio do backend vale —
    // o admin só gerencia a TACO fora de persona.
    const ADMIN_ID = "00000000-0000-4000-8000-000000000001";
    const ALVO_ID = "00000000-0000-4000-8000-000000000002";
    const svc = service({
      sessions: sessionsMock(ADMIN_ID),
      foods: foodsMock({
        find: async () => foodRecord({ criadoPor: null }),
      }),
      nutritionists: {
        findProfile: async (id: string) => ({
          id,
          email: `${id}@exemplo.com`,
          nome: id === ADMIN_ID ? "Admin" : "Nutri Y",
          crn: "12345",
          papel:
            id === ADMIN_ID ? "ADMINISTRADOR" : "NUTRICIONISTA",
        }),
      } as unknown as NutritionistRepository,
    });

    const result = await svc.update(SESSION_ID, "food-id", {
      nome: "Arroz integral",
    }, ALVO_ID);

    expect(result).toEqual({
      success: false,
      reason: "FORBIDDEN",
      mensagem:
        "Apenas o nutricionista que criou ou um administrador pode editar esse alimento.",
    });
  });

  it("permite o admin editar alimento sem criador (TACO/base)", async () => {
    const svc = service({
      foods: foodsMock({
        find: async () => foodRecord({ criadoPor: null }),
        update: async () => foodRecord({ nome: "Arroz integral" }),
      }),
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });

    const result = await svc.update(SESSION_ID, "food-id", {
      nome: "Arroz integral",
    });

    expect(result.success).toBe(true);
  });
});

describe("foodService.remove", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).remove(
      SESSION_ID,
      "food-id"
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("remove o alimento e responde sucesso", async () => {
    const result = await service().remove(SESSION_ID, "food-id");

    expect(result).toEqual({ success: true });
  });

  it("responde FORBIDDEN quando quem apaga não criou o alimento e não é admin", async () => {
    const svc = service({
      foods: foodsMock({
        find: async () => foodRecord({ criadoPor: OTHER_ID }),
      }),
    });

    const result = await svc.remove(SESSION_ID, "food-id");

    expect(result).toEqual({
      success: false,
      reason: "FORBIDDEN",
      mensagem:
        "Apenas o nutricionista que criou ou um administrador pode excluir esse alimento.",
    });
  });

  it("permite o admin apagar alimento criado por outro nutricionista", async () => {
    const svc = service({
      foods: foodsMock({
        find: async () => foodRecord({ criadoPor: OTHER_ID }),
      }),
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });

    const result = await svc.remove(SESSION_ID, "food-id");

    expect(result).toEqual({ success: true });
  });

  it("bloqueia a exclusão quando o alimento está em uso e mostra onde", async () => {
    const uso: FoodUsage = {
      receitas: [{ id: "meal-1", nome: "Arroz com feijão" }],
      totalReceitas: 1,
      planos: [{ id: "plan-1", nome: "Emagrecimento" }],
      totalPlanos: 1,
    };
    const svc = service({
      foods: foodsMock({ findUso: async () => uso }),
    });

    const result = await svc.remove(SESSION_ID, "food-id");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("EM_USO");
    if (result.reason !== "EM_USO") return;
    expect(result.uso).toEqual(uso);
    expect(result.mensagem).toContain("Arroz com feijão");
    expect(result.mensagem).toContain("Emagrecimento");
  });
});

describe("foodService.archive / restore", () => {
  it("arquiva o alimento do criador", async () => {
    const result = await service().archive(SESSION_ID, "food-id");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.arquivadoEm).not.toBeNull();
  });

  it("responde FORBIDDEN ao arquivar alimento de outro nutricionista", async () => {
    const svc = service({
      foods: foodsMock({
        find: async () => foodRecord({ criadoPor: OTHER_ID }),
      }),
    });

    const result = await svc.archive(SESSION_ID, "food-id");

    expect(result).toEqual({
      success: false,
      reason: "FORBIDDEN",
      mensagem:
        "Apenas o nutricionista que criou ou um administrador pode arquivar esse alimento.",
    });
  });

  it("restaura o alimento arquivado", async () => {
    const result = await service().restore(SESSION_ID, "food-id");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.arquivadoEm ?? null).toBeNull();
  });
});

describe("foodService.merge", () => {
  it("responde FORBIDDEN quando quem mescla não é admin", async () => {
    const result = await service().merge(
      SESSION_ID,
      "food-duplicado",
      "food-id"
    );

    expect(result).toEqual({ success: false, reason: "FORBIDDEN" });
  });

  it("responde INVALID_INPUT quando os dois ids são iguais", async () => {
    const svc = service({
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });

    const result = await svc.merge(SESSION_ID, "food-id", "food-id");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
  });

  it("mescla o duplicado no canônico e devolve o resumo", async () => {
    const canonico = foodRecord({ id: "food-canonico", nome: "Arroz branco" });
    const duplicado = foodRecord({
      id: "food-duplicado",
      nome: "Arroz branco cozido",
    });
    const svc = service({
      foods: foodsMock({
        find: async (id) => (id === "food-canonico" ? canonico : duplicado),
        mergeInto: async () => ({
          receitasAtualizadas: 2,
          itensPlanoAtualizados: 1,
          medidasAtualizadas: 3,
        }),
      }),
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });

    const result = await svc.merge(SESSION_ID, "food-duplicado", "food-canonico");

    expect(result).toEqual({
      success: true,
      data: {
        canonico,
        duplicadoId: "food-duplicado",
        receitasAtualizadas: 2,
        itensPlanoAtualizados: 1,
        medidasAtualizadas: 3,
      },
    });
  });
});

describe("foodService.importFoods", () => {
  const CSV_VALIDO =
    "nome,categoria,porcao,kcal,proteina,carboidrato,gordura,fibra\n" +
    "Banana-prata,Frutas,100 g,98,1.3,26,0.1,2\n" +
    "Aveia em flocos,Cereais e derivados,100 g,394,13.9,66.6,8.5,9.1";

  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const result = await service({ sessions: sessionsMock(null) }).importFoods(
      SESSION_ID,
      {
        csvText: CSV_VALIDO,
        sobrescrever: false,
      }
    );

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("importa as linhas válidas como alimentos manuais", async () => {
    const created: Array<{ nome: string; fonte: string }> = [];
    const svc = service({
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
      foods: foodsMock({
        create: async (data) => {
          created.push({ nome: data.nome, fonte: data.fonte });
          return foodRecord({ nome: data.nome });
        },
      }),
    });

    const result = await svc.importFoods(SESSION_ID, {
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
    const result = await service({
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    }).importFoods(SESSION_ID, {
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
    const svc = service({
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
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

    const semSobrescrever = await svc.importFoods(SESSION_ID, {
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

    const comSobrescrever = await svc.importFoods(SESSION_ID, {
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

  it("responde FORBIDDEN quando quem importa não é admin (revalidação no serviço)", async () => {
    const created: string[] = [];
    const svc = service({
      foods: foodsMock({
        create: async (data) => {
          created.push(data.nome);
          return foodRecord({ nome: data.nome });
        },
      }),
    });

    const result = await svc.importFoods(SESSION_ID, {
      csvText: CSV_VALIDO,
      sobrescrever: false,
    });

    expect(result).toEqual({ success: false, reason: "FORBIDDEN" });
    expect(created).toHaveLength(0);
  });

  it("recusa o arquivo inteiro acima de 2.000 linhas, sem importar parcial", async () => {
    const created: string[] = [];
    const svc = service({
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
      foods: foodsMock({
        create: async (data) => {
          created.push(data.nome);
          return foodRecord({ nome: data.nome });
        },
      }),
    });
    const linhas = Array.from(
      { length: 2_001 },
      (_, i) => `Alimento ${i},100,1,2,3`
    );
    const csvText = ["nome,kcal,proteina,carboidrato,gordura", ...linhas].join("\n");

    const result = await svc.importFoods(SESSION_ID, {
      csvText,
      sobrescrever: false,
    });

    expect(result.success).toBe(false);
    if (result.success || result.reason !== "INVALID_INPUT") return;
    expect(result.mensagem).toContain("2.001 linhas");
    expect(result.mensagem).toContain("nenhum alimento foi importado");
    expect(created).toHaveLength(0);
  });

  it("aceita exatamente 2.000 linhas", async () => {
    let criados = 0;
    const svc = service({
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
      foods: foodsMock({
        create: async (data) => {
          criados++;
          return foodRecord({ nome: data.nome });
        },
      }),
    });
    const linhas = Array.from(
      { length: 2_000 },
      (_, i) => `Alimento ${i},100,1,2,3`
    );
    const csvText = ["nome,kcal,proteina,carboidrato,gordura", ...linhas].join("\n");

    const result = await svc.importFoods(SESSION_ID, {
      csvText,
      sobrescrever: false,
    });

    expect(result).toEqual({
      success: true,
      data: { importados: 2_000, atualizados: 0, ignorados: 0, erros: [] },
    });
    expect(criados).toBe(2_000);
  });
});

describe("foodService — auditoria", () => {
  it("registra criação, atualização, arquivamento e exclusão com o nome do alimento", async () => {
    const { audit, record } = auditMock();
    const svc = service({ audit });

    await svc.create(SESSION_ID, createInput());
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "ALIMENTO_CRIADO",
      entidade: "alimento",
      entidadeId: "food-id",
      detalhes: "Arroz branco",
    });

    await svc.update(SESSION_ID, "food-id", { nome: "Arroz branco" } as FoodUpdateInput);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "ALIMENTO_ATUALIZADO",
      detalhes: "Arroz branco",
    }));

    await svc.archive(SESSION_ID, "food-id");
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "ALIMENTO_ARQUIVADO",
      detalhes: "Arroz branco",
    }));

    await svc.remove(SESSION_ID, "food-id");
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "ALIMENTO_EXCLUIDO",
      entidade: "alimento",
      entidadeId: "food-id",
      detalhes: "Arroz branco",
    });
  });

  it("registra a mesclagem com os dois nomes e as contagens", async () => {
    const { audit, record } = auditMock();
    const canonico = foodRecord({ id: "food-canonico", nome: "Arroz branco" });
    const duplicado = foodRecord({ id: "food-duplicado", nome: "Arroz branco cozido" });
    const svc = service({
      audit,
      foods: foodsMock({
        find: async (id) => (id === "food-canonico" ? canonico : duplicado),
        mergeInto: async () => ({
          receitasAtualizadas: 2,
          itensPlanoAtualizados: 1,
          medidasAtualizadas: 3,
        }),
      }),
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });

    const result = await svc.merge(SESSION_ID, "food-duplicado", "food-canonico");
    expect(result.success).toBe(true);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "ALIMENTO_MESCLADO",
      entidade: "alimento",
      entidadeId: "food-canonico",
      detalhes: "“Arroz branco cozido” mesclado em “Arroz branco” — 2 receitas, 1 itens de plano e 3 medidas atualizados",
    });
  });

  it("registra a importação com as contagens", async () => {
    const { audit, record } = auditMock();
    const svc = service({
      audit,
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });

    const result = await svc.importFoods(SESSION_ID, {
      csvText:
        "nome,categoria,porcao,kcal,proteina,carboidrato,gordura,fibra\n" +
        "Banana-prata,Frutas,100 g,98,1.3,26,0.1,2",
      sobrescrever: false,
    });
    expect(result.success).toBe(true);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "ALIMENTOS_IMPORTADOS",
      entidade: "alimento",
      detalhes: "1 importados, 0 atualizados, 0 ignorados",
    });
  });
});
