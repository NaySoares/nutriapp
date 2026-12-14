import { describe, expect, it, vi } from "vitest";
import type {
  PlanoModeloCreateInput,
  PlanoModeloRecord,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  PlanRepository,
  PlanoModeloCreateData,
} from "../repositories/planRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import { createPlanService } from "./planService.js";

const OWNER_ID = "owner-id";
const OTHER_ID = "other-id";
const SESSION_ID = "session-id";
const PATIENT_ID = "123e4567-e89b-12d3-a456-426614174001";
const RECIPE_ID = "123e4567-e89b-12d3-a456-426614174002";
const FOOD_ID = "123e4567-e89b-12d3-a456-426614174003";

function planoModeloRecord(
  overrides: Partial<PlanoModeloRecord> = {}
): PlanoModeloRecord {
  return {
    id: "plan-id",
    nome: "Emagrecimento",
    descricao: "Modelo para perda de peso",
    objetivo: "Emagrecimento",
    categoria: "Clínico",
    metaKcal: 1800,
    publicado: true,
    restricoes: [],
    criadoPor: OWNER_ID,
    criadoEm: new Date(),
    atualizadoEm: new Date(),
    refeicoes: [],
    totais: {
      energiaKcal: 0,
      proteinaG: 0,
      lipidiosG: 0,
      carboidratoG: 0,
      fibraG: 0,
      sodioMg: 0,
    },
    usos: 0,
    ...overrides,
  };
}

function refeicaoModelo(id: string, nome: string) {
  return {
    id,
    refeicaoId: null,
    nome,
    descricao: null,
    tipo: "composta",
    categoria: "almoco",
    horario: "12:30",
    ordem: 0,
    porcaoGramas: null,
    energiaKcal: null,
    proteinaG: null,
    lipidiosG: null,
    carboidratoG: null,
    fibraG: null,
    sodioMg: null,
    itens: [],
  } as unknown as PlanoModeloRecord["refeicoes"][number];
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

function plansMock(overrides: Partial<PlanRepository> = {}): PlanRepository {
  return {
    listTemplates: async () => ({
      items: [planoModeloRecord()],
      total: 1,
      page: 1,
      pageSize: 50,
    }),
    findTemplate: async () => planoModeloRecord(),
    createTemplate: async () => planoModeloRecord(),
    updateTemplate: async () => planoModeloRecord(),
    removeTemplate: async () => true,
    duplicateTemplate: async () => planoModeloRecord(),
    aplicarTemplate: async () => ({ planoId: "patient-plan-id", nome: "Emagrecimento" }),
    findRecipeForSnapshot: async () => null,
    findFoodsForSnapshot: async () => [],
    ...overrides,
  };
}

function patientsMock(found: boolean): PatientRepository {
  return {
    findPatient: async () =>
      found
        ? ({ id: PATIENT_ID, nome: "Paciente" } as never)
        : null,
  } as unknown as PatientRepository;
}

function service(
  overrides: {
    sessions?: SessionRepository;
    plans?: PlanRepository;
    nutritionists?: NutritionistRepository;
    patients?: PatientRepository;
    audit?: { record: ReturnType<typeof vi.fn> };
  } = {}
) {
  return createPlanService({
    sessions: overrides.sessions ?? sessionsMock(OWNER_ID),
    plans: overrides.plans ?? plansMock(),
    nutritionists: overrides.nutritionists ?? nutritionistsMock(),
    patients: overrides.patients ?? patientsMock(true),
    audit: overrides.audit,
  });
}

function auditMock() {
  const record = vi.fn(async () => {});
  return { audit: { record }, record };
}

/** Receita composta com 1 item: arroz 200 g (100 g = 130 kcal). */
function receitaComposta(overrides: Record<string, unknown> = {}) {
  return {
    id: RECIPE_ID,
    nome: "Arroz com feijão",
    descricao: "Arroz branco com feijão carioca",
    tipo: "composta" as const,
    energiaKcal: null,
    proteinaG: null,
    lipidiosG: null,
    carboidratoG: null,
    fibraG: null,
    sodioMg: null,
    porcaoGramas: null,
    arquivadoEm: null,
    itens: [
      {
        alimentoId: FOOD_ID,
        gramas: 200,
        medidaId: null,
        quantidadeMedida: null,
        ordem: 0,
        alimento: {
          id: FOOD_ID,
          nome: "Arroz branco",
          porcaoReferencia: 100,
          energiaKcal: 130,
          proteinaG: 2.7,
          lipidiosG: 0.3,
          carboidratoG: 28,
          fibraG: 0.4,
          sodioMg: 1,
        },
      },
    ],
    ...overrides,
  };
}

function alimentoSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    id: FOOD_ID,
    nome: "Arroz branco",
    porcaoReferencia: 100,
    energiaKcal: 130,
    proteinaG: 2.7,
    lipidiosG: 0.3,
    carboidratoG: 28,
    fibraG: 0.4,
    sodioMg: 1,
    arquivadoEm: null,
    ...overrides,
  };
}

describe("planService.list / get", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const svc = service({ sessions: sessionsMock(null) });

    expect(await svc.list(SESSION_ID, {})).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
    expect(await svc.get(SESSION_ID, "plan-id")).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });

  it("devolve a página de modelos", async () => {
    const result = await service().list(SESSION_ID, {});

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.items).toHaveLength(1);
    expect(result.data.items[0]?.nome).toBe("Emagrecimento");
  });

  it("responde NOT_FOUND quando o modelo não existe", async () => {
    const svc = service({
      plans: plansMock({ findTemplate: async () => null }),
    });

    expect(await svc.get(SESSION_ID, "plan-id")).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });
});

describe("planService.create", () => {
  it("faz snapshot da receita: copia o conteúdo e recalcula os macros dos itens", async () => {
    const created: PlanoModeloCreateData[] = [];
    const svc = service({
      plans: plansMock({
        findRecipeForSnapshot: async () => receitaComposta() as never,
        createTemplate: async (data) => {
          created.push(data);
          return planoModeloRecord();
        },
      }),
    });

    const input: PlanoModeloCreateInput = {
      nome: "Emagrecimento",
      refeicoes: [
        {
          refeicaoId: RECIPE_ID,
          nome: "Almoço",
          tipo: "composta",
          categoria: "almoco",
          ordem: 0,
        },
      ],
    };
    const result = await svc.create(SESSION_ID, input);

    expect(result.success).toBe(true);
    expect(created).toHaveLength(1);
    const refeicao = created[0]?.refeicoes[0];
    // O snapshot guarda o nome da receita, não o nome dado na entrada.
    expect(refeicao?.nome).toBe("Arroz com feijão");
    expect(refeicao?.refeicaoId).toBe(RECIPE_ID);
    // 200 g de arroz (100 g = 130 kcal, 2.7 g proteína, 28 g carboidrato).
    expect(refeicao?.porcaoGramas).toBe(200);
    expect(refeicao?.energiaKcal).toBe(260);
    expect(refeicao?.proteinaG).toBeCloseTo(5.4, 5);
    expect(refeicao?.carboidratoG).toBe(56);
    expect(refeicao?.itens[0]?.alimentoNome).toBe("Arroz branco");
    expect(refeicao?.itens[0]?.energiaKcal).toBe(260);
  });

  it("resolve refeição livre calculando os valores por gramas dos alimentos", async () => {
    const created: PlanoModeloCreateData[] = [];
    const svc = service({
      plans: plansMock({
        findFoodsForSnapshot: async () => [alimentoSnapshot() as never],
        createTemplate: async (data) => {
          created.push(data);
          return planoModeloRecord();
        },
      }),
    });

    const input: PlanoModeloCreateInput = {
      nome: "Manutenção",
      refeicoes: [
        {
          nome: "Café da manhã",
          tipo: "composta",
          categoria: "cafe_da_manha",
          ordem: 0,
          itens: [
            {
              alimentoId: FOOD_ID,
              alimentoNome: "Arroz branco",
              gramas: 150,
              ordem: 0,
            },
          ],
        },
      ],
    };
    const result = await svc.create(SESSION_ID, input);

    expect(result.success).toBe(true);
    const refeicao = created[0]?.refeicoes[0];
    expect(refeicao?.porcaoGramas).toBe(150);
    expect(refeicao?.energiaKcal).toBe(195);
    expect(refeicao?.proteinaG).toBeCloseTo(4.05, 5);
    expect(refeicao?.itens[0]?.alimentoNome).toBe("Arroz branco");
  });

  it("responde INVALID_INPUT quando a receita não existe", async () => {
    const result = await service().create(SESSION_ID, {
      nome: "Emagrecimento",
      refeicoes: [
        {
          refeicaoId: RECIPE_ID,
          nome: "Almoço",
          tipo: "composta",
          categoria: "almoco",
          ordem: 0,
        },
      ],
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
    if (result.reason !== "INVALID_INPUT") return;
    expect(result.mensagem).toContain("não encontrada");
  });

  it("responde INVALID_INPUT quando a receita está arquivada", async () => {
    const svc = service({
      plans: plansMock({
        findRecipeForSnapshot: async () =>
          receitaComposta({ arquivadoEm: new Date() }) as never,
      }),
    });

    const result = await svc.create(SESSION_ID, {
      nome: "Emagrecimento",
      refeicoes: [
        {
          refeicaoId: RECIPE_ID,
          nome: "Almoço",
          tipo: "composta",
          categoria: "almoco",
          ordem: 0,
        },
      ],
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
    if (result.reason !== "INVALID_INPUT") return;
    expect(result.mensagem).toContain("arquivada");
  });

  it("responde INVALID_INPUT quando o alimento da refeição livre está arquivado", async () => {
    const svc = service({
      plans: plansMock({
        findFoodsForSnapshot: async () => [
          alimentoSnapshot({ arquivadoEm: new Date() }) as never,
        ],
      }),
    });

    const result = await svc.create(SESSION_ID, {
      nome: "Manutenção",
      refeicoes: [
        {
          nome: "Café da manhã",
          tipo: "composta",
          categoria: "cafe_da_manha",
          ordem: 0,
          itens: [
            {
              alimentoId: FOOD_ID,
              alimentoNome: "Arroz branco",
              gramas: 150,
              ordem: 0,
            },
          ],
        },
      ],
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
    if (result.reason !== "INVALID_INPUT") return;
    expect(result.mensagem).toContain("arquivado");
  });
});

describe("planService.update / remove", () => {
  it("responde FORBIDDEN quando quem edita não criou o modelo e não é admin", async () => {
    const svc = service({
      plans: plansMock({
        findTemplate: async () => planoModeloRecord({ criadoPor: OTHER_ID }),
      }),
    });

    const result = await svc.update(SESSION_ID, "plan-id", {
      nome: "Outro nome",
    });

    expect(result).toEqual({ success: false, reason: "FORBIDDEN" });
  });

  it("atualiza os campos do criador sem tocar nas refeições", async () => {
    const svc = service({
      plans: plansMock({
        updateTemplate: async () => planoModeloRecord({ nome: "Outro nome" }),
      }),
    });

    const result = await svc.update(SESSION_ID, "plan-id", {
      nome: "Outro nome",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nome).toBe("Outro nome");
  });

  it("remove o modelo do criador (planos de paciente copiados não são apagados)", async () => {
    const removed: string[] = [];
    const svc = service({
      plans: plansMock({
        removeTemplate: async (id) => {
          removed.push(id);
          return true;
        },
      }),
    });

    const result = await svc.remove(SESSION_ID, "plan-id");

    expect(result).toEqual({ success: true });
    expect(removed).toEqual(["plan-id"]);
  });

  it("responde FORBIDDEN ao remover modelo de outro nutricionista", async () => {
    const svc = service({
      plans: plansMock({
        findTemplate: async () => planoModeloRecord({ criadoPor: OTHER_ID }),
      }),
    });

    expect(await svc.remove(SESSION_ID, "plan-id")).toEqual({
      success: false,
      reason: "FORBIDDEN",
    });
  });
});

describe("planService.duplicate / aplicar", () => {
  it("duplica o modelo para qualquer nutricionista (modelo é compartilhado)", async () => {
    const duplicated: Array<{ id: string; ownerId: string }> = [];
    const svc = service({
      plans: plansMock({
        duplicateTemplate: async (id, ownerId) => {
          duplicated.push({ id, ownerId });
          return planoModeloRecord({ nome: "Emagrecimento (cópia)" });
        },
      }),
    });

    const result = await svc.duplicate(SESSION_ID, "plan-id");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nome).toBe("Emagrecimento (cópia)");
    expect(duplicated[0]?.ownerId).toBe(OWNER_ID);
  });

  it("responde NOT_FOUND ao duplicar modelo inexistente", async () => {
    const svc = service({
      plans: plansMock({ duplicateTemplate: async () => null }),
    });

    expect(await svc.duplicate(SESSION_ID, "plan-id")).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });

  it("aplica o modelo criando uma cópia para o paciente do nutricionista", async () => {
    const applied: Array<{ id: string; pacienteId: string; ownerId: string }> = [];
    const svc = service({
      plans: plansMock({
        aplicarTemplate: async (id, pacienteId, ownerId) => {
          applied.push({ id, pacienteId, ownerId });
          return { planoId: "patient-plan-id", nome: "Emagrecimento" };
        },
      }),
    });

    const result = await svc.aplicar(SESSION_ID, "plan-id", PATIENT_ID);

    expect(result).toEqual({
      success: true,
      data: { planoId: "patient-plan-id", nome: "Emagrecimento" },
    });
    expect(applied[0]?.pacienteId).toBe(PATIENT_ID);
    expect(applied[0]?.ownerId).toBe(OWNER_ID);
  });

  it("responde PATIENT_NOT_FOUND quando o paciente não é do nutricionista", async () => {
    const svc = service({ patients: patientsMock(false) });

    const result = await svc.aplicar(SESSION_ID, "plan-id", PATIENT_ID);

    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("responde NOT_FOUND quando o modelo não existe", async () => {
    const svc = service({
      plans: plansMock({ findTemplate: async () => null }),
    });

    expect(await svc.aplicar(SESSION_ID, "plan-id", PATIENT_ID)).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });

  it("aplica só as refeições selecionadas do modelo", async () => {
    const applied: Array<{ refeicaoIds?: string[] }> = [];
    const svc = service({
      plans: plansMock({
        findTemplate: async () =>
          planoModeloRecord({
            refeicoes: [
              refeicaoModelo("ref-m1", "Café da manhã"),
              refeicaoModelo("ref-m2", "Almoço"),
            ],
          }),
        aplicarTemplate: async (_id, _pacienteId, _ownerId, refeicaoIds) => {
          applied.push({ refeicaoIds });
          return { planoId: "patient-plan-id", nome: "Emagrecimento" };
        },
      }),
    });

    const result = await svc.aplicar(SESSION_ID, "plan-id", PATIENT_ID, [
      "ref-m2",
    ]);

    expect(result.success).toBe(true);
    expect(applied[0]?.refeicaoIds).toEqual(["ref-m2"]);
  });

  it("responde INVALID_INPUT quando nenhuma refeição é selecionada", async () => {
    const svc = service({
      plans: plansMock({
        findTemplate: async () =>
          planoModeloRecord({
            refeicoes: [refeicaoModelo("ref-m1", "Café da manhã")],
          }),
      }),
    });

    expect(await svc.aplicar(SESSION_ID, "plan-id", PATIENT_ID, [])).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Selecione ao menos uma refeição do modelo.",
    });
  });

  it("responde INVALID_INPUT quando a seleção não pertence ao modelo", async () => {
    const svc = service({
      plans: plansMock({
        findTemplate: async () =>
          planoModeloRecord({
            refeicoes: [refeicaoModelo("ref-m1", "Café da manhã")],
          }),
      }),
    });

    expect(
      await svc.aplicar(SESSION_ID, "plan-id", PATIENT_ID, ["ref-outra"]),
    ).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Nenhuma refeição selecionada pertence ao modelo.",
    });
  });
});

describe("planService — auditoria", () => {
  it("registra criação, atualização, exclusão e duplicação com o nome do modelo", async () => {
    const { audit, record } = auditMock();
    const svc = service({ audit });

    await svc.create(SESSION_ID, { nome: "Emagrecimento", refeicoes: [] });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "PLANO_MODELO_CRIADO",
      entidade: "plano_modelo",
      entidadeId: "plan-id",
      detalhes: "Emagrecimento",
    });

    await svc.update(SESSION_ID, "plan-id", { nome: "Emagrecimento" });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "PLANO_MODELO_ATUALIZADO",
      detalhes: "Emagrecimento",
    }));

    await svc.duplicate(SESSION_ID, "plan-id");
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "PLANO_MODELO_DUPLICADO",
      detalhes: "Emagrecimento",
    }));

    await svc.remove(SESSION_ID, "plan-id");
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "PLANO_MODELO_EXCLUIDO",
      entidade: "plano_modelo",
      entidadeId: "plan-id",
      detalhes: "Emagrecimento",
    });
  });

  it("registra a aplicação do modelo com o nome do modelo e do paciente", async () => {
    const { audit, record } = auditMock();
    const svc = service({ audit });

    const result = await svc.aplicar(SESSION_ID, "plan-id", PATIENT_ID);
    expect(result.success).toBe(true);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "PLANO_MODELO_APLICADO",
      entidade: "plano_modelo",
      entidadeId: "plan-id",
      detalhes: "“Emagrecimento” aplicado a Paciente",
    });
  });
});

describe("planService — rascunhos de planos-modelo (M5)", () => {
  const rascunhoAlheio = () =>
    planoModeloRecord({ publicado: false, criadoPor: OTHER_ID });

  it("listagem informa o viewer ao repositório (não-admin só vê publicado + próprios)", async () => {
    const chamadas: unknown[] = [];
    const svc = service({
      plans: plansMock({
        listTemplates: async (filters, viewer) => {
          chamadas.push({ filters, viewer });
          return { items: [], total: 0, page: 1, pageSize: 50 };
        },
      }),
    });

    await svc.list(SESSION_ID, { publicado: false });

    expect(chamadas).toEqual([
      {
        filters: { publicado: false },
        viewer: { ownerId: OWNER_ID, isAdmin: false },
      },
    ]);
  });

  it("listagem do admin informa isAdmin (vê todos os rascunhos)", async () => {
    const viewers: unknown[] = [];
    const svc = service({
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
      plans: plansMock({
        listTemplates: async (_filters, viewer) => {
          viewers.push(viewer);
          return { items: [], total: 0, page: 1, pageSize: 50 };
        },
      }),
    });

    await svc.list(SESSION_ID, {});

    expect(viewers).toEqual([{ ownerId: OWNER_ID, isAdmin: true }]);
  });

  it("detalhe de rascunho alheio responde NOT_FOUND (nem a existência vaza)", async () => {
    const svc = service({
      plans: plansMock({ findTemplate: async () => rascunhoAlheio() }),
    });

    expect(await svc.get(SESSION_ID, "plan-id")).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });

  it("detalhe do próprio rascunho e de publicado alheio continua acessível", async () => {
    const proprio = service({
      plans: plansMock({
        findTemplate: async () =>
          planoModeloRecord({ publicado: false, criadoPor: OWNER_ID }),
      }),
    });
    expect((await proprio.get(SESSION_ID, "plan-id")).success).toBe(true);

    const publicado = service({
      plans: plansMock({
        findTemplate: async () =>
          planoModeloRecord({ publicado: true, criadoPor: OTHER_ID }),
      }),
    });
    expect((await publicado.get(SESSION_ID, "plan-id")).success).toBe(true);
  });

  it("admin vê rascunho alheio no detalhe", async () => {
    const svc = service({
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
      plans: plansMock({ findTemplate: async () => rascunhoAlheio() }),
    });

    expect((await svc.get(SESSION_ID, "plan-id")).success).toBe(true);
  });

  it("duplicar e aplicar rascunho alheio respondem NOT_FOUND sem tocar no repositório", async () => {
    const duplicateTemplate = vi.fn(async () => planoModeloRecord());
    const aplicarTemplate = vi.fn(async () => ({
      planoId: "patient-plan-id",
      nome: "Emagrecimento",
    }));
    const svc = service({
      plans: plansMock({
        findTemplate: async () => rascunhoAlheio(),
        duplicateTemplate,
        aplicarTemplate,
      }),
    });

    expect(await svc.duplicate(SESSION_ID, "plan-id")).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
    expect(await svc.aplicar(SESSION_ID, "plan-id", PATIENT_ID)).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
    expect(duplicateTemplate).not.toHaveBeenCalled();
    expect(aplicarTemplate).not.toHaveBeenCalled();
  });

  it("editar/apagar rascunho alheio responde NOT_FOUND, não FORBIDDEN", async () => {
    const svc = service({
      plans: plansMock({ findTemplate: async () => rascunhoAlheio() }),
    });

    expect(await svc.update(SESSION_ID, "plan-id", { nome: "X" })).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
    expect(await svc.remove(SESSION_ID, "plan-id")).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });

  it("em modo persona, o admin vê a biblioteca como o alvo (rascunho de terceiro some, o do alvo aparece)", async () => {
    const ADMIN_ID = "123e4567-e89b-12d3-a456-426614174010";
    const ALVO_ID = "123e4567-e89b-12d3-a456-426614174011";
    const perfis: Record<string, { papel: string }> = {
      [ADMIN_ID]: { papel: "ADMINISTRADOR" },
      [ALVO_ID]: { papel: "NUTRICIONISTA" },
    };
    const nutritionists = {
      findProfile: async (id: string) =>
        perfis[id]
          ? {
              id,
              email: `${id}@exemplo.com`,
              nome: "Pessoa",
              crn: null,
              papel: perfis[id].papel,
            }
          : null,
    } as unknown as NutritionistRepository;

    const deTerceiro = service({
      sessions: sessionsMock(ADMIN_ID),
      nutritionists,
      plans: plansMock({ findTemplate: async () => rascunhoAlheio() }),
    });
    expect(await deTerceiro.get(SESSION_ID, "plan-id", ALVO_ID)).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });

    const doAlvo = service({
      sessions: sessionsMock(ADMIN_ID),
      nutritionists,
      plans: plansMock({
        findTemplate: async () =>
          planoModeloRecord({ publicado: false, criadoPor: ALVO_ID }),
      }),
    });
    expect((await doAlvo.get(SESSION_ID, "plan-id", ALVO_ID)).success).toBe(
      true
    );
  });
});
