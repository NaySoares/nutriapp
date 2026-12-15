import { describe, expect, it, vi } from "vitest";
import type {
  PlanoPacienteCreateInput,
  PlanoPacienteRecord,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import {
  resumoPlanoPaciente,
  type PatientPlanRepository,
  type PlanoPacienteCreateData,
} from "../repositories/patientPlanRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { MeasurementRepository } from "../repositories/measurementRepository.js";
import { createPatientPlanService } from "./patientPlanService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";
const PATIENT_ID = "123e4567-e89b-12d3-a456-426614174001";
const PLAN_ID = "123e4567-e89b-12d3-a456-426614174010";
const RECIPE_ID = "123e4567-e89b-12d3-a456-426614174002";
const FOOD_ID = "123e4567-e89b-12d3-a456-426614174003";

function planoPacienteRecord(
  overrides: Partial<PlanoPacienteRecord> = {}
): PlanoPacienteRecord {
  return {
    id: PLAN_ID,
    pacienteId: PATIENT_ID,
    nome: "Emagrecimento",
    descricao: "Plano para perda de peso",
    objetivo: "Emagrecimento",
    categoria: "Clínico",
    metaKcal: 1800,
    distribuicaoMacros: null,
    versaoDe: null,
    criadoPor: OWNER_ID,
    criadoEm: new Date(),
    atualizadoEm: new Date(),
    refeicoes: [
      {
        id: "ref-1",
        refeicaoId: null,
        nome: "Café da manhã",
        descricao: null,
        tipo: "composta",
        categoria: "cafe_da_manha",
        horario: "07:00",
        ordem: 0,
        porcaoGramas: 200,
        energiaKcal: 350,
        proteinaG: 15,
        lipidiosG: 8,
        carboidratoG: 45,
        fibraG: 4,
        sodioMg: 200,
        itens: [
          {
            id: "item-1",
            alimentoId: FOOD_ID,
            alimentoNome: "Arroz branco",
            gramas: 200,
            medidaId: null,
            medidaDescricao: null,
            quantidadeMedida: null,
            ordem: 0,
            energiaKcal: 260,
            proteinaG: 5.4,
            lipidiosG: 0.6,
            carboidratoG: 56,
            fibraG: null,
            sodioMg: 2,
            substitutos: [],
            refeicaoEspecial: null,
          },
        ],
      },
    ],
    totais: {
      energiaKcal: 1750,
      proteinaG: 90,
      lipidiosG: 50,
      carboidratoG: 200,
      fibraG: 20,
      sodioMg: 1500,
    },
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

function patientPlansMock(
  overrides: Partial<PatientPlanRepository> = {}
): PatientPlanRepository {
  return {
    findPatientPlan: async () => planoPacienteRecord(),
    createPatientPlan: async () => planoPacienteRecord(),
    listPatientPlans: async () => ({
      items: [planoPacienteRecord()],
      total: 1,
      page: 1,
      pageSize: 50,
    }),
    updatePatientPlan: async () => planoPacienteRecord(),
    removePatientPlan: async () => true,
    duplicatePatientPlan: async () =>
      planoPacienteRecord({
        id: "plan-copy",
        nome: "Emagrecimento (cópia)",
        versaoDe: PLAN_ID,
      }),
    replacePatientPlanMeals: async () => planoPacienteRecord(),
    toResumo: resumoPlanoPaciente,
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

function measurementsMock(
  medicoes: { getKcal: number; tmbKcal: number; data: Date }[] = []
): MeasurementRepository {
  return {
    listMeasurements: async () =>
      medicoes.map(
        (medicao) =>
          ({
            getKcal: { toNumber: () => medicao.getKcal },
            tmbKcal: { toNumber: () => medicao.tmbKcal },
            data: medicao.data,
          }) as never,
      ),
  } as unknown as MeasurementRepository;
}

function service(
  overrides: {
    sessions?: SessionRepository;
    patientPlans?: PatientPlanRepository;
    patients?: PatientRepository;
    measurements?: MeasurementRepository;
    audit?: { record: ReturnType<typeof vi.fn> };
    nutritionists?: never;
    enviarEmailPlano?: ReturnType<typeof vi.fn>;
  } = {}
) {
  return createPatientPlanService({
    sessions: overrides.sessions ?? sessionsMock(OWNER_ID),
    patientPlans: overrides.patientPlans ?? patientPlansMock(),
    patients: overrides.patients ?? patientsMock(true),
    measurements: overrides.measurements ?? measurementsMock(),
    audit: overrides.audit,
    nutritionists: overrides.nutritionists,
    enviarEmailPlano: overrides.enviarEmailPlano as never,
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

function refeicaoReceitaInput() {
  return {
    refeicaoId: RECIPE_ID,
    nome: "Almoço",
    tipo: "composta" as const,
    categoria: "almoco" as const,
    ordem: 0,
  };
}

function refeicaoLivreInput() {
  return {
    nome: "Café da manhã",
    tipo: "composta" as const,
    categoria: "cafe_da_manha" as const,
    ordem: 0,
    itens: [
      {
        alimentoId: FOOD_ID,
        alimentoNome: "Arroz branco",
        gramas: 100,
        ordem: 0,
      },
    ],
  };
}

describe("patientPlanService.list / get", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const svc = service({ sessions: sessionsMock(null) });

    expect(await svc.list(SESSION_ID, PATIENT_ID, {})).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
    expect(await svc.get(SESSION_ID, PLAN_ID)).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });

  it("responde PATIENT_NOT_FOUND quando o paciente não é do nutricionista", async () => {
    const svc = service({ patients: patientsMock(false) });

    expect(await svc.list(SESSION_ID, PATIENT_ID, {})).toEqual({
      success: false,
      reason: "PATIENT_NOT_FOUND",
    });
  });

  it("devolve os planos do paciente", async () => {
    const result = await service().list(SESSION_ID, PATIENT_ID, {});

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.items).toHaveLength(1);
    expect(result.data.items[0]?.pacienteId).toBe(PATIENT_ID);
  });

  it("responde NOT_FOUND quando o plano não existe ou é de outro nutricionista", async () => {
    const svc = service({
      patientPlans: patientPlansMock({ findPatientPlan: async () => null }),
    });

    expect(await svc.get(SESSION_ID, PLAN_ID)).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });
});

describe("patientPlanService.create", () => {
  it("faz snapshot da receita: copia o conteúdo e recalcula os macros dos itens", async () => {
    const created: PlanoPacienteCreateData[] = [];
    const svc = service({
      patientPlans: patientPlansMock({
        findRecipeForSnapshot: async () => receitaComposta() as never,
        createPatientPlan: async (_pacienteId, data) => {
          created.push(data);
          return planoPacienteRecord();
        },
      }),
    });

    const input: PlanoPacienteCreateInput = {
      nome: "Emagrecimento",
      refeicoes: [refeicaoReceitaInput()],
    };
    const result = await svc.create(SESSION_ID, PATIENT_ID, input);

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
    const created: PlanoPacienteCreateData[] = [];
    const svc = service({
      patientPlans: patientPlansMock({
        findFoodsForSnapshot: async () => [alimentoSnapshot()] as never,
        createPatientPlan: async (_pacienteId, data) => {
          created.push(data);
          return planoPacienteRecord();
        },
      }),
    });

    const result = await svc.create(SESSION_ID, PATIENT_ID, {
      nome: "Plano livre",
      refeicoes: [refeicaoLivreInput()],
    });

    expect(result.success).toBe(true);
    expect(created).toHaveLength(1);
    expect(created[0]?.distribuicaoMacros).toBeNull();
    const refeicao = created[0]?.refeicoes[0];
    // 100 g de arroz: 130 kcal.
    expect(refeicao?.energiaKcal).toBe(130);
    expect(refeicao?.itens[0]?.energiaKcal).toBe(130);
    expect(refeicao?.itens[0]?.alimentoNome).toBe("Arroz branco");
  });

  it("grava a distribuição de macros informada na criação", async () => {
    const created: PlanoPacienteCreateData[] = [];
    const svc = service({
      patientPlans: patientPlansMock({
        findFoodsForSnapshot: async () => [alimentoSnapshot()] as never,
        createPatientPlan: async (_pacienteId, data) => {
          created.push(data);
          return planoPacienteRecord();
        },
      }),
    });

    const input: PlanoPacienteCreateInput = {
      nome: "Emagrecimento",
      distribuicaoMacros: { carboidratoPct: 30, proteinaPct: 40, gorduraPct: 30 },
      refeicoes: [refeicaoLivreInput()],
    };
    const result = await svc.create(SESSION_ID, PATIENT_ID, input);

    expect(result.success).toBe(true);
    expect(created[0]?.distribuicaoMacros).toEqual({
      carboidratoPct: 30,
      proteinaPct: 40,
      gorduraPct: 30,
    });
  });

  it("grava distribuição parcial (soma abaixo de 100%) na criação", async () => {
    const created: PlanoPacienteCreateData[] = [];
    const svc = service({
      patientPlans: patientPlansMock({
        findFoodsForSnapshot: async () => [alimentoSnapshot()] as never,
        createPatientPlan: async (_pacienteId, data) => {
          created.push(data);
          return planoPacienteRecord();
        },
      }),
    });

    const input: PlanoPacienteCreateInput = {
      nome: "Emagrecimento",
      distribuicaoMacros: { carboidratoPct: 20, proteinaPct: 20, gorduraPct: 20 },
      refeicoes: [refeicaoLivreInput()],
    };
    const result = await svc.create(SESSION_ID, PATIENT_ID, input);

    expect(result.success).toBe(true);
    expect(created[0]?.distribuicaoMacros).toEqual({
      carboidratoPct: 20,
      proteinaPct: 20,
      gorduraPct: 20,
    });
  });

  it("recusa receita arquivada", async () => {
    const svc = service({
      patientPlans: patientPlansMock({
        findRecipeForSnapshot: async () =>
          receitaComposta({ arquivadoEm: new Date() }) as never,
      }),
    });

    const result = await svc.create(SESSION_ID, PATIENT_ID, {
      nome: "Emagrecimento",
      refeicoes: [refeicaoReceitaInput()],
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "A receita “Arroz com feijão” está arquivada e não pode entrar em um plano novo.",
    });
  });

  it("recusa alimento arquivado em refeição livre", async () => {
    const svc = service({
      patientPlans: patientPlansMock({
        findFoodsForSnapshot: async () =>
          [alimentoSnapshot({ arquivadoEm: new Date() }) as never],
      }),
    });

    const result = await svc.create(SESSION_ID, PATIENT_ID, {
      nome: "Plano livre",
      refeicoes: [refeicaoLivreInput()],
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "O alimento “Arroz branco” está arquivado e não pode entrar em um plano novo.",
    });
  });

  it("recusa alimento não encontrado em refeição livre", async () => {
    const svc = service({
      patientPlans: patientPlansMock({
        findFoodsForSnapshot: async () => [],
      }),
    });

    const result = await svc.create(SESSION_ID, PATIENT_ID, {
      nome: "Plano livre",
      refeicoes: [refeicaoLivreInput()],
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
  });

  it("responde PATIENT_NOT_FOUND quando o paciente não é do nutricionista", async () => {
    const svc = service({ patients: patientsMock(false) });

    expect(
      await svc.create(SESSION_ID, PATIENT_ID, {
        nome: "Emagrecimento",
        refeicoes: [refeicaoLivreInput()],
      })
    ).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });
});

describe("patientPlanService.update / remove / duplicate", () => {
  it("responde NOT_FOUND ao atualizar plano de outro nutricionista", async () => {
    const svc = service({
      patientPlans: patientPlansMock({ findPatientPlan: async () => null }),
    });

    expect(
      await svc.update(SESSION_ID, PLAN_ID, { nome: "Novo nome" })
    ).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("atualiza só o nome sem tocar nas refeições quando elas não vêm no input", async () => {
    const updated: { refeicoes?: unknown }[] = [];
    const svc = service({
      patientPlans: patientPlansMock({
        updatePatientPlan: async (_id, _owner, data) => {
          updated.push(data);
          return planoPacienteRecord({ nome: "Novo nome" });
        },
      }),
    });

    const result = await svc.update(SESSION_ID, PLAN_ID, { nome: "Novo nome" });

    expect(result.success).toBe(true);
    expect(updated[0]?.refeicoes).toBeUndefined();
  });

  it("resolve o snapshot ao trocar as refeições na atualização", async () => {
    const updated: PlanoPacienteCreateData[] = [];
    const svc = service({
      patientPlans: patientPlansMock({
        findRecipeForSnapshot: async () => receitaComposta() as never,
        updatePatientPlan: async (_id, _owner, data) => {
          updated.push(data as PlanoPacienteCreateData);
          return planoPacienteRecord();
        },
      }),
    });

    const result = await svc.update(SESSION_ID, PLAN_ID, {
      refeicoes: [refeicaoReceitaInput()],
    });

    expect(result.success).toBe(true);
    expect(updated[0]?.refeicoes[0]?.nome).toBe("Arroz com feijão");
  });

  it("atualiza a distribuição de macros do plano", async () => {
    const updated: { distribuicaoMacros?: unknown }[] = [];
    const svc = service({
      patientPlans: patientPlansMock({
        updatePatientPlan: async (_id, _owner, data) => {
          updated.push(data);
          return planoPacienteRecord({
            distribuicaoMacros: { carboidratoPct: 40, proteinaPct: 30, gorduraPct: 30 },
          });
        },
      }),
    });

    const result = await svc.update(SESSION_ID, PLAN_ID, {
      distribuicaoMacros: { carboidratoPct: 40, proteinaPct: 30, gorduraPct: 30 },
    });

    expect(result.success).toBe(true);
    expect(updated[0]?.distribuicaoMacros).toEqual({
      carboidratoPct: 40,
      proteinaPct: 30,
      gorduraPct: 30,
    });
  });

  it("responde NOT_FOUND ao remover plano de outro nutricionista", async () => {
    const svc = service({
      patientPlans: patientPlansMock({ findPatientPlan: async () => null }),
    });

    expect(await svc.remove(SESSION_ID, PLAN_ID)).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });

  it("remove o plano do nutricionista", async () => {
    expect(await service().remove(SESSION_ID, PLAN_ID)).toEqual({
      success: true,
    });
  });

  it("duplica o plano como versão do original", async () => {
    const result = await service().duplicate(SESSION_ID, PLAN_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nome).toBe("Emagrecimento (cópia)");
    expect(result.data.versaoDe).toBe(PLAN_ID);
  });

  it("responde NOT_FOUND ao duplicar plano de outro nutricionista", async () => {
    const svc = service({
      patientPlans: patientPlansMock({ duplicatePatientPlan: async () => null }),
    });

    expect(await svc.duplicate(SESSION_ID, PLAN_ID)).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });
});

describe("patientPlanService.replaceMeals", () => {
  it("substitui as refeições com snapshot novo", async () => {
    const replaced: unknown[] = [];
    const svc = service({
      patientPlans: patientPlansMock({
        findFoodsForSnapshot: async () => [alimentoSnapshot() as never],
        replacePatientPlanMeals: async (_id, _owner, refeicoes) => {
          replaced.push(refeicoes);
          return planoPacienteRecord();
        },
      }),
    });

    const result = await svc.replaceMeals(SESSION_ID, PLAN_ID, {
      refeicoes: [refeicaoLivreInput()],
    });

    expect(result.success).toBe(true);
    expect(replaced).toHaveLength(1);
  });

  it("mantém o alimento especial ao substituir as refeições", async () => {
    const replaced: unknown[] = [];
    const svc = service({
      patientPlans: patientPlansMock({
        findFoodsForSnapshot: async () => [alimentoSnapshot() as never],
        replacePatientPlanMeals: async (_id, _owner, refeicoes) => {
          replaced.push(refeicoes);
          return planoPacienteRecord();
        },
      }),
    });

    const result = await svc.replaceMeals(SESSION_ID, PLAN_ID, {
      refeicoes: [
        {
          nome: "Almoço",
          tipo: "composta",
          categoria: "almoco",
          ordem: 0,
          itens: [
            {
              alimentoNome: "Omelete com queijo",
              gramas: 150,
              ordem: 0,
              energiaKcal: 220,
              proteinaG: 16,
              lipidiosG: 15,
              carboidratoG: 2,
              fibraG: 0,
              sodioMg: 300,
              refeicaoEspecial: {
                refeicaoId: RECIPE_ID,
                nome: "Omelete com queijo",
                tipo: "composta",
                itens: [
                  {
                    alimentoId: FOOD_ID,
                    alimentoNome: "Ovo",
                    gramas: 100,
                    energiaKcal: 150,
                    proteinaG: 12,
                    lipidiosG: 10,
                    carboidratoG: 1,
                    fibraG: 0,
                    sodioMg: 140,
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    expect(result.success).toBe(true);
    expect(replaced).toHaveLength(1);
    const snapshots = replaced[0] as {
      itens: { refeicaoEspecial: unknown; energiaKcal: number }[];
    }[];
    expect(snapshots).toHaveLength(1);
    // A refeição do dia continua sendo o Almoço (sem refeicaoId): a
    // receita vive dentro do item, não como refeição nova.
    expect(snapshots[0]!.itens).toHaveLength(1);
    expect(snapshots[0]!.itens[0]!.refeicaoEspecial).toEqual(
      expect.objectContaining({
        refeicaoId: RECIPE_ID,
        nome: "Omelete com queijo",
      }),
    );
    // Os macros do item são os enviados (soma da receita na porção).
    expect(snapshots[0]!.itens[0]!.energiaKcal).toBe(220);
  });

  it("responde NOT_FOUND ao trocar refeições de plano de outro nutricionista", async () => {
    const svc = service({
      patientPlans: patientPlansMock({ findPatientPlan: async () => null }),
    });

    expect(
      await svc.replaceMeals(SESSION_ID, PLAN_ID, {
        refeicoes: [refeicaoLivreInput()],
      })
    ).toEqual({ success: false, reason: "NOT_FOUND" });
  });
});

describe("patientPlanService.summary", () => {
  it("usa a meta do plano como alvo quando ela existe", async () => {
    const svc = service({
      measurements: measurementsMock([
        { getKcal: 2200, tmbKcal: 1600, data: new Date("2026-12-01") },
      ]),
    });

    const result = await svc.summary(SESSION_ID, PLAN_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.metaKcal).toBe(1800);
    expect(result.data.getKcal).toBe(2200);
    expect(result.data.tmbKcal).toBe(1600);
    // Alvo = meta do plano (1800); total 1750 → diferença -50.
    expect(result.data.alvoKcal).toBe(1800);
    expect(result.data.diferencaKcal).toBe(-50);
    expect(result.data.ultimaMedicaoEm).toEqual(new Date("2026-12-01"));
  });

  it("usa o GET da última medição como alvo quando não há meta", async () => {
    const svc = service({
      patientPlans: patientPlansMock({
        findPatientPlan: async () => planoPacienteRecord({ metaKcal: null }),
      }),
      measurements: measurementsMock([
        { getKcal: 2200, tmbKcal: 1600, data: new Date("2026-12-01") },
        { getKcal: 2000, tmbKcal: 1500, data: new Date("2026-11-01") },
      ]),
    });

    const result = await svc.summary(SESSION_ID, PLAN_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    // A primeira da lista (data desc) é a mais recente.
    expect(result.data.getKcal).toBe(2200);
    expect(result.data.alvoKcal).toBe(2200);
    expect(result.data.diferencaKcal).toBe(-450);
  });

  it("devolve alvo null sem meta nem medição, e lista os dados ausentes", async () => {
    const svc = service({
      patientPlans: patientPlansMock({
        findPatientPlan: async () => planoPacienteRecord({ metaKcal: null }),
      }),
      measurements: measurementsMock([]),
    });

    const result = await svc.summary(SESSION_ID, PLAN_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.alvoKcal).toBeNull();
    expect(result.data.diferencaKcal).toBeNull();
    expect(result.data.getKcal).toBeNull();
    // O item do record tem fibra null.
    expect(result.data.dadosAusentes).toEqual([
      { alimento: "Arroz branco", nutriente: "Fibra" },
    ]);
  });

  it("responde NOT_FOUND quando o plano não existe ou é de outro nutricionista", async () => {
    const svc = service({
      patientPlans: patientPlansMock({ findPatientPlan: async () => null }),
    });

    expect(await svc.summary(SESSION_ID, PLAN_ID)).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });
});

describe("patientPlanService — auditoria", () => {
  it("registra criação, atualização, exclusão, duplicação e troca de refeições com plano e paciente", async () => {
    const { audit, record } = auditMock();
    const svc = service({ audit });

    await svc.create(SESSION_ID, PATIENT_ID, { nome: "Emagrecimento", refeicoes: [] });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "PLANO_PACIENTE_CRIADO",
      entidade: "plano_paciente",
      entidadeId: PLAN_ID,
      detalhes: "“Emagrecimento” — Paciente",
    });

    await svc.update(SESSION_ID, PLAN_ID, { nome: "Emagrecimento" });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "PLANO_PACIENTE_ATUALIZADO",
      detalhes: "“Emagrecimento” — Paciente",
    }));

    await svc.replaceMeals(SESSION_ID, PLAN_ID, { refeicoes: [] });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "PLANO_PACIENTE_REFEICOES_ATUALIZADAS",
      detalhes: "“Emagrecimento” — Paciente",
    }));

    await svc.duplicate(SESSION_ID, PLAN_ID);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "PLANO_PACIENTE_DUPLICADO",
      detalhes: "“Emagrecimento (cópia)” — Paciente",
    }));

    await svc.remove(SESSION_ID, PLAN_ID);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "PLANO_PACIENTE_EXCLUIDO",
      entidade: "plano_paciente",
      entidadeId: PLAN_ID,
      detalhes: "“Emagrecimento” — Paciente",
    });
  });
});

describe("enviarEmail (plano por e-mail ao paciente)", () => {
  const pdf = Buffer.from("%PDF-1.4 conteudo");

  function pacienteComEmail(email: string | null) {
    return {
      findPatient: async () =>
        ({ id: PATIENT_ID, nome: "Mariana Costa", email }) as never,
    } as unknown as PatientRepository;
  }

  it("sem e-mail cadastrado recusa e não envia nada", async () => {
    const enviarEmailPlano = vi.fn(async () => undefined);
    const svc = service({
      patients: pacienteComEmail(null),
      enviarEmailPlano,
    });

    const result = await svc.enviarEmail(SESSION_ID, PLAN_ID, pdf, "plano.pdf");

    expect(result).toEqual(
      expect.objectContaining({ success: false, reason: "PACIENTE_SEM_EMAIL" }),
    );
    expect(enviarEmailPlano).not.toHaveBeenCalled();
  });

  it("e-mail inválido recusa e não envia nada", async () => {
    const enviarEmailPlano = vi.fn(async () => undefined);
    const svc = service({
      patients: pacienteComEmail("mariana-sem-arroba"),
      enviarEmailPlano,
    });

    const result = await svc.enviarEmail(SESSION_ID, PLAN_ID, pdf, "plano.pdf");

    expect(result).toEqual(
      expect.objectContaining({
        success: false,
        reason: "EMAIL_PACIENTE_INVALIDO",
      }),
    );
    expect(enviarEmailPlano).not.toHaveBeenCalled();
  });

  it("com e-mail envia o PDF em anexo e audita com destinatário mascarado", async () => {
    const enviarEmailPlano = vi.fn(async () => undefined);
    const { audit, record } = auditMock();
    const svc = service({
      patients: pacienteComEmail("mariana@example.com"),
      enviarEmailPlano,
      audit,
      nutritionists: {
        findProfile: async () => ({
          id: OWNER_ID,
          nome: "Ana Souza",
          prefixoNome: "dra",
          email: "ana@consultorio.example",
          crn: "CRN-3 12345",
          logoPath: null,
          papel: "NUTRICIONISTA",
        }),
      } as never,
    });

    const result = await svc.enviarEmail(SESSION_ID, PLAN_ID, pdf, "plano.pdf");

    expect(result).toEqual({
      success: true,
      data: { destinatario: "mariana@example.com" },
    });
    expect(enviarEmailPlano).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "mariana@example.com",
        pacienteNome: "Mariana Costa",
        nutricionistaNome: "Dra. Ana Souza",
        planoNome: "Emagrecimento",
        pdf,
        filename: "plano.pdf",
        replyTo: "ana@consultorio.example",
      }),
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: "PLANO_PACIENTE_EMAIL_ENVIADO",
        detalhes: expect.stringContaining("m***@example.com"),
      }),
    );
    expect(JSON.stringify(record.mock.calls)).not.toContain(
      "mariana@example.com",
    );
  });

  it("plano de outro nutricionista não é encontrado e nada é enviado", async () => {
    const enviarEmailPlano = vi.fn(async () => undefined);
    const svc = service({
      patientPlans: patientPlansMock({ findPatientPlan: async () => null }),
      patients: pacienteComEmail("mariana@example.com"),
      enviarEmailPlano,
    });

    const result = await svc.enviarEmail(SESSION_ID, PLAN_ID, pdf, "plano.pdf");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
    expect(enviarEmailPlano).not.toHaveBeenCalled();
  });

  it("falha do SES vira FALHA_ENVIO_EMAIL com o erro para o log", async () => {
    const erro = new Error("SES fora do ar");
    const enviarEmailPlano = vi.fn(async () => {
      throw erro;
    });
    const svc = service({
      patients: pacienteComEmail("mariana@example.com"),
      enviarEmailPlano,
    });

    const result = await svc.enviarEmail(SESSION_ID, PLAN_ID, pdf, "plano.pdf");

    expect(result).toEqual({
      success: false,
      reason: "FALHA_ENVIO_EMAIL",
      erro,
    });
  });
});
