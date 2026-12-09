import {
  calculateMacronutrients,
  nutrientesParaGramas,
  somarNutrientes,
  type CreatePlanoPacienteResult,
  type DeletePlanoPacienteResult,
  type DuplicatePlanoPacienteResult,
  type GetPlanoPacienteResumoResult,
  type GetPlanoPacienteResult,
  type ListPlanosPacienteResult,
  type PlanoPacienteCreateInput,
  type PlanoPacienteMealsInput,
  type PlanoPacienteUpdateInput,
  type ReplacePlanoPacienteMealsResult,
  type UpdatePlanoPacienteResult,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  PatientPlanRepository,
  PlanoPacienteFilters,
  RefeicaoPlanoSnapshot,
} from "../repositories/patientPlanRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { MeasurementRepository } from "../repositories/measurementRepository.js";

type PatientPlanServiceDependencies = {
  sessions: SessionRepository;
  patientPlans: PatientPlanRepository;
  patients: PatientRepository;
  measurements: MeasurementRepository;
};

const num = (value: { toNumber: () => number } | number | null | undefined): number | null => {
  if (value === null || value === undefined) return null;
  return typeof value === "number" ? value : value.toNumber();
};

const numGrama = (value: { toNumber: () => number } | number | null | undefined): number =>
  num(value) ?? 0;

export function createPatientPlanService({
  sessions,
  patientPlans,
  patients,
  measurements,
}: PatientPlanServiceDependencies) {
  /**
   * Resolve as refeições do plano para snapshot: receitas viram cópias do
   * conteúdo atual (nome, macros e itens); refeições livres têm os valores
   * nutricionais calculados a partir dos alimentos. Espelha o resolver de
   * modelos (planService): o plano do paciente nasce com o mesmo snapshot,
   * então editar ou apagar a receita depois nunca quebra planos existentes.
   */
  const resolverRefeicoes = async (
    refeicoes: PlanoPacienteCreateInput["refeicoes"],
  ): Promise<{ snapshots: RefeicaoPlanoSnapshot[] } | { erro: string }> => {
    const snapshots: RefeicaoPlanoSnapshot[] = [];

    for (const [index, refeicao] of refeicoes.entries()) {
      const posicao = index + 1;
      if (refeicao.refeicaoId) {
        const receita = await patientPlans.findRecipeForSnapshot(refeicao.refeicaoId);
        if (!receita) return { erro: `Receita não encontrada (refeição ${posicao}).` };
        if (receita.arquivadoEm) {
          return { erro: `A receita “${receita.nome}” está arquivada e não pode entrar em um plano novo.` };
        }

        // Composta: os macros são recalculados dos itens (os gravados na
        // receita podem estar desatualizados); preparada: usa os gravados.
        const itens = receita.itens.map((item) => {
          const nutrientes = nutrientesParaGramas(
            {
              energiaKcal: num(item.alimento.energiaKcal),
              proteinaG: num(item.alimento.proteinaG),
              lipidiosG: num(item.alimento.lipidiosG),
              carboidratoG: num(item.alimento.carboidratoG),
              fibraG: num(item.alimento.fibraG),
              sodioMg: num(item.alimento.sodioMg),
            },
            item.alimento.porcaoReferencia ?? 100,
            numGrama(item.gramas),
          );
          return {
            alimentoId: item.alimentoId,
            alimentoNome: item.alimento.nome,
            gramas: numGrama(item.gramas),
            medidaId: item.medidaId,
            medidaDescricao: null,
            quantidadeMedida: num(item.quantidadeMedida),
            ordem: item.ordem,
            ...nutrientes,
          };
        });

        const macros =
          receita.tipo === "composta"
            ? calculateMacronutrients(
                receita.itens.map((item) => ({
                  gramas: numGrama(item.gramas),
                  alimento: {
                    porcaoReferencia: item.alimento.porcaoReferencia ?? 100,
                    energiaKcal: num(item.alimento.energiaKcal),
                    proteinaG: num(item.alimento.proteinaG),
                    carboidratoG: num(item.alimento.carboidratoG),
                    lipidiosG: num(item.alimento.lipidiosG),
                    fibraG: num(item.alimento.fibraG),
                    sodioMg: num(item.alimento.sodioMg),
                  },
                })),
              )
            : {
                energiaKcal: num(receita.energiaKcal),
                proteinaG: num(receita.proteinaG),
                lipidiosG: num(receita.lipidiosG),
                carboidratoG: num(receita.carboidratoG),
                fibraG: num(receita.fibraG),
                sodioMg: num(receita.sodioMg),
              };

        snapshots.push({
          refeicaoId: receita.id,
          nome: receita.nome,
          descricao: receita.descricao,
          tipo: receita.tipo,
          categoria: refeicao.categoria,
          horario: refeicao.horario ?? null,
          ordem: refeicao.ordem,
          porcaoGramas:
            receita.tipo === "composta"
              ? itens.reduce((total, item) => total + item.gramas, 0)
              : num(receita.porcaoGramas),
          ...macros,
          itens,
        });
        continue;
      }

      // Refeição livre: itens com alimentos resolvidos agora.
      const itensEntrada = refeicao.itens ?? [];
      const alimentoIds = [...new Set(itensEntrada.map((item) => item.alimentoId).filter((id): id is string => id !== null && id !== undefined))];
      const alimentos = await patientPlans.findFoodsForSnapshot(alimentoIds);
      const porId = new Map(alimentos.map((alimento) => [alimento.id, alimento]));
      for (const item of itensEntrada) {
        if (!item.alimentoId) continue;
        const alimento = porId.get(item.alimentoId);
        if (!alimento) return { erro: `Alimento não encontrado (refeição ${posicao}).` };
        if (alimento.arquivadoEm) {
          return { erro: `O alimento “${alimento.nome}” está arquivado e não pode entrar em um plano novo.` };
        }
      }

      const itens: RefeicaoPlanoSnapshot["itens"] = itensEntrada.map((item) => {
        const alimento = item.alimentoId ? porId.get(item.alimentoId) : undefined;
        const nutrientes = alimento
          ? nutrientesParaGramas(
              {
                energiaKcal: num(alimento.energiaKcal),
                proteinaG: num(alimento.proteinaG),
                lipidiosG: num(alimento.lipidiosG),
                carboidratoG: num(alimento.carboidratoG),
                fibraG: num(alimento.fibraG),
                sodioMg: num(alimento.sodioMg),
              },
              alimento.porcaoReferencia ?? 100,
              item.gramas,
            )
          : {
              energiaKcal: item.energiaKcal ?? null,
              proteinaG: item.proteinaG ?? null,
              lipidiosG: item.lipidiosG ?? null,
              carboidratoG: item.carboidratoG ?? null,
              fibraG: item.fibraG ?? null,
              sodioMg: item.sodioMg ?? null,
            };
        return {
          alimentoId: item.alimentoId ?? null,
          alimentoNome: item.alimentoNome,
          gramas: item.gramas,
          medidaId: item.medidaId ?? null,
          medidaDescricao: item.medidaDescricao ?? null,
          quantidadeMedida: item.quantidadeMedida ?? null,
          ordem: item.ordem,
          ...nutrientes,
        };
      });

      snapshots.push({
        refeicaoId: null,
        nome: refeicao.nome,
        descricao: refeicao.descricao ?? null,
        tipo: refeicao.tipo,
        categoria: refeicao.categoria,
        horario: refeicao.horario ?? null,
        ordem: refeicao.ordem,
        porcaoGramas: refeicao.porcaoGramas ?? itens.reduce((total, item) => total + item.gramas, 0),
        ...somarNutrientes(itens),
        itens,
      });
    }

    return { snapshots };
  };

  return {
    async list(
      sessionId: string,
      pacienteId: string,
      filters: PlanoPacienteFilters,
    ): Promise<ListPlanosPacienteResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const paciente = await patients.findPatient(ownerId, pacienteId);
      if (!paciente) return { success: false, reason: "PATIENT_NOT_FOUND" };

      const result = await patientPlans.listPatientPlans(pacienteId, ownerId, filters);
      return { success: true, data: result };
    },

    async get(sessionId: string, id: string): Promise<GetPlanoPacienteResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await patientPlans.findPatientPlan(id, ownerId);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: result };
    },

    async create(
      sessionId: string,
      pacienteId: string,
      input: PlanoPacienteCreateInput,
    ): Promise<CreatePlanoPacienteResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const paciente = await patients.findPatient(ownerId, pacienteId);
      if (!paciente) return { success: false, reason: "PATIENT_NOT_FOUND" };

      const resolvido = await resolverRefeicoes(input.refeicoes);
      if ("erro" in resolvido) return { success: false, reason: "INVALID_INPUT", mensagem: resolvido.erro };

      const result = await patientPlans.createPatientPlan(
        pacienteId,
        {
          nome: input.nome,
          descricao: input.descricao ?? null,
          objetivo: input.objetivo ?? null,
          categoria: input.categoria ?? null,
          metaKcal: input.metaKcal ?? null,
          distribuicaoMacros: input.distribuicaoMacros ?? null,
          refeicoes: resolvido.snapshots,
        },
        ownerId,
      );
      return { success: true, data: result };
    },

    async update(
      sessionId: string,
      id: string,
      input: PlanoPacienteUpdateInput,
    ): Promise<UpdatePlanoPacienteResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const existing = await patientPlans.findPatientPlan(id, ownerId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      let refeicoes: RefeicaoPlanoSnapshot[] | undefined;
      if (input.refeicoes !== undefined) {
        const resolvido = await resolverRefeicoes(input.refeicoes);
        if ("erro" in resolvido) return { success: false, reason: "INVALID_INPUT", mensagem: resolvido.erro };
        refeicoes = resolvido.snapshots;
      }

      const result = await patientPlans.updatePatientPlan(id, ownerId, {
        nome: input.nome,
        descricao: input.descricao,
        objetivo: input.objetivo,
        categoria: input.categoria,
        metaKcal: input.metaKcal,
        distribuicaoMacros: input.distribuicaoMacros,
        refeicoes,
      });
      if (!result) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: result };
    },

    async remove(sessionId: string, id: string): Promise<DeletePlanoPacienteResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const existing = await patientPlans.findPatientPlan(id, ownerId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      await patientPlans.removePatientPlan(id, ownerId);
      return { success: true };
    },

    async duplicate(sessionId: string, id: string): Promise<DuplicatePlanoPacienteResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await patientPlans.duplicatePatientPlan(id, ownerId);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: result };
    },

    async replaceMeals(
      sessionId: string,
      id: string,
      input: PlanoPacienteMealsInput,
    ): Promise<ReplacePlanoPacienteMealsResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const existing = await patientPlans.findPatientPlan(id, ownerId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      const resolvido = await resolverRefeicoes(input.refeicoes);
      if ("erro" in resolvido) return { success: false, reason: "INVALID_INPUT", mensagem: resolvido.erro };

      const result = await patientPlans.replacePatientPlanMeals(id, ownerId, resolvido.snapshots);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: result };
    },

    /**
     * Resumo do plano com o alvo calórico: a meta do plano quando definida,
     * senão o GET da última medição do paciente. Sem medição nem meta, o
     * resumo vem sem alvo (a tela mostra só os totais do plano).
     */
    async summary(sessionId: string, id: string): Promise<GetPlanoPacienteResumoResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const plano = await patientPlans.findPatientPlan(id, ownerId);
      if (!plano) return { success: false, reason: "NOT_FOUND" };

      // listMeasurements ordena por data desc: a primeira é a mais recente.
      const medicoes = await measurements.listMeasurements(ownerId, plano.pacienteId);
      const ultima = medicoes[0];
      return {
        success: true,
        data: patientPlans.toResumo(
          plano,
          ultima
            ? {
                getKcal: ultima.getKcal.toNumber(),
                tmbKcal: ultima.tmbKcal.toNumber(),
                data: ultima.data,
              }
            : null,
        ),
      };
    },
  };
}

export type PatientPlanService = ReturnType<typeof createPatientPlanService>;
