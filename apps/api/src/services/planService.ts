import {
  calculateMacronutrients,
  nutrientesParaGramas,
  somarNutrientes,
  type AplicarModeloResult,
  type CreatePlanoModeloResult,
  type DeletePlanoModeloResult,
  type DuplicatePlanoModeloResult,
  type GetPlanoModeloResult,
  type ListPlanosModeloResult,
  type PlanoModeloCreateInput,
  type PlanoModeloRecord,
  type PlanoModeloUpdateInput,
  type UpdatePlanoModeloResult,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  PlanRepository,
  PlanoModeloFilters,
  RefeicaoPlanoSnapshot,
} from "../repositories/planRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";

type PlanServiceDependencies = {
  sessions: SessionRepository;
  plans: PlanRepository;
  nutritionists: NutritionistRepository;
  patients: PatientRepository;
};

const num = (value: { toNumber: () => number } | number | null | undefined): number | null => {
  if (value === null || value === undefined) return null;
  return typeof value === "number" ? value : value.toNumber();
};

const numGrama = (value: { toNumber: () => number } | number | null | undefined): number =>
  num(value) ?? 0;

export function createPlanService({
  sessions,
  plans,
  nutritionists,
  patients,
}: PlanServiceDependencies) {
  const isAdmin = async (ownerId: string): Promise<boolean> => {
    const profile = await nutritionists.findProfile(ownerId);
    return profile?.papel === "ADMINISTRADOR";
  };

  /**
   * Quem pode editar/apagar um modelo: quem criou ou o admin. Duplicar e
   * aplicar pode qualquer nutricionista (o modelo é compartilhado).
   */
  const podeGerenciar = async (record: PlanoModeloRecord, ownerId: string): Promise<boolean> => {
    if (record.criadoPor && record.criadoPor === ownerId) return true;
    return isAdmin(ownerId);
  };

  /**
   * Resolve as refeições do modelo para snapshot: receitas viram cópias do
   * conteúdo atual (nome, macros e itens); refeições livres têm os valores
   * nutricionais calculados a partir dos alimentos. Retorna o erro quando
   * uma receita/alimento não existe ou está arquivado.
   */
  const resolverRefeicoes = async (
    refeicoes: PlanoModeloCreateInput["refeicoes"],
  ): Promise<{ snapshots: RefeicaoPlanoSnapshot[] } | { erro: string }> => {
    const snapshots: RefeicaoPlanoSnapshot[] = [];

    for (const [index, refeicao] of refeicoes.entries()) {
      const posicao = index + 1;
      if (refeicao.refeicaoId) {
        const receita = await plans.findRecipeForSnapshot(refeicao.refeicaoId);
        if (!receita) return { erro: `Receita não encontrada (refeição ${posicao}).` };
        if (receita.arquivadoEm) {
          return { erro: `A receita “${receita.nome}” está arquivada e não pode entrar em um modelo novo.` };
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
      const alimentos = await plans.findFoodsForSnapshot(alimentoIds);
      const porId = new Map(alimentos.map((alimento) => [alimento.id, alimento]));
      for (const item of itensEntrada) {
        if (!item.alimentoId) continue;
        const alimento = porId.get(item.alimentoId);
        if (!alimento) return { erro: `Alimento não encontrado (refeição ${posicao}).` };
        if (alimento.arquivadoEm) {
          return { erro: `O alimento “${alimento.nome}” está arquivado e não pode entrar em um modelo novo.` };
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
    async list(sessionId: string, filters: PlanoModeloFilters): Promise<ListPlanosModeloResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await plans.listTemplates(filters);
      return { success: true, data: result };
    },

    async get(sessionId: string, id: string): Promise<GetPlanoModeloResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await plans.findTemplate(id);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: result };
    },

    async create(sessionId: string, input: PlanoModeloCreateInput): Promise<CreatePlanoModeloResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const resolvido = await resolverRefeicoes(input.refeicoes);
      if ("erro" in resolvido) return { success: false, reason: "INVALID_INPUT", mensagem: resolvido.erro };

      const result = await plans.createTemplate(
        {
          nome: input.nome,
          descricao: input.descricao ?? null,
          objetivo: input.objetivo ?? null,
          categoria: input.categoria ?? null,
          metaKcal: input.metaKcal ?? null,
          publicado: input.publicado ?? false,
          restricoes: input.restricoes ?? [],
          refeicoes: resolvido.snapshots,
        },
        ownerId,
      );
      return { success: true, data: result };
    },

    async update(
      sessionId: string,
      id: string,
      input: PlanoModeloUpdateInput,
    ): Promise<UpdatePlanoModeloResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const existing = await plans.findTemplate(id);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId))) return { success: false, reason: "FORBIDDEN" };

      let refeicoes: RefeicaoPlanoSnapshot[] | undefined;
      if (input.refeicoes !== undefined) {
        const resolvido = await resolverRefeicoes(input.refeicoes);
        if ("erro" in resolvido) return { success: false, reason: "INVALID_INPUT", mensagem: resolvido.erro };
        refeicoes = resolvido.snapshots;
      }

      const result = await plans.updateTemplate(id, {
        nome: input.nome,
        descricao: input.descricao,
        objetivo: input.objetivo,
        categoria: input.categoria,
        metaKcal: input.metaKcal,
        publicado: input.publicado,
        restricoes: input.restricoes,
        refeicoes,
      });
      return { success: true, data: result };
    },

    async remove(sessionId: string, id: string): Promise<DeletePlanoModeloResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const existing = await plans.findTemplate(id);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId))) return { success: false, reason: "FORBIDDEN" };

      // Planos de paciente copiados do modelo não são apagados: a cópia é
      // independente e o versaoDe vira null (FK SET NULL).
      await plans.removeTemplate(id);
      return { success: true };
    },

    async duplicate(sessionId: string, id: string): Promise<DuplicatePlanoModeloResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await plans.duplicateTemplate(id, ownerId);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: result };
    },

    /**
     * Aplica o modelo a um paciente: cria o plano do paciente como cópia
     * (o plano individual é independente do modelo a partir daí). O CRUD
     * completo de planos do paciente é o item 3 do roadmap; aqui só a cópia.
     */
    async aplicar(sessionId: string, id: string, pacienteId: string): Promise<AplicarModeloResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const template = await plans.findTemplate(id);
      if (!template) return { success: false, reason: "NOT_FOUND" };

      const paciente = await patients.findPatient(ownerId, pacienteId);
      if (!paciente) return { success: false, reason: "PATIENT_NOT_FOUND" };

      const result = await plans.aplicarTemplate(id, pacienteId, ownerId);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: result };
    },
  };
}

export type PlanService = ReturnType<typeof createPlanService>;
