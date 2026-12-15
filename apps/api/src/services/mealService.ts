import { type CreateMealResult, type ListMealResult, type DeleteMealResult, type MealCreate, type MealUpdate, type UpdateMealResult, type ArchiveMealResult, type DuplicateMealResult, type MealUsage, TYPE_MEAL, TypeMeal, MealListData, calculateMacronutrients } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { MealRepository } from "../repositories/mealRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";
import type { MedidaCaseiraRepository } from "../repositories/medidaCaseiraRepository.js";
import { validarUsoMedidas } from "./medidaCaseiraService.js";

type MealServiceDependencies = {
  sessions: SessionRepository;
  meals: MealRepository;
  nutritionists: NutritionistRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
  // Opcional: valida o uso de medidas caseiras nos itens (pessoal
  // alheia recusada, snapshot da descrição completado).
  medidas?: MedidaCaseiraRepository;
};

export type MealFilters = {
  q?: string;
  tipo?: TypeMeal;
  page?: number; // começa em 1
  pageSize?: number; // padrão 50, máximo 100
  /** Quando true, inclui arquivadas (curadoria do catálogo). Padrão: só ativas. */
  incluirArquivados?: boolean;
};

function listarNomes(itens: { nome: string }[], total: number): string {
  if (itens.length === 0) return "";
  const nomes = itens.map((item) => `“${item.nome}”`).join(", ");
  return total > itens.length ? `${nomes} e mais ${total - itens.length}` : nomes;
}

function mensagemEmUso(uso: MealUsage): string {
  return `Esta receita está em uso em ${uso.totalPlanos} ${uso.totalPlanos === 1 ? "plano modelo" : "planos modelo"} (${listarNomes(uso.planos, uso.totalPlanos)}). Arquive-a em vez de excluir.`;
}

export function createMealService({
  sessions,
  meals,
  nutritionists,
  audit,
  medidas,
}: MealServiceDependencies) {
  const isAdmin = async (ownerId: string): Promise<boolean> => {
    const profile = await nutritionists.findProfile(ownerId);
    return profile?.papel === "ADMINISTRADOR";
  };

  /**
   * Quem pode editar/apagar/arquivar: quem criou ou o admin. Receita sem
   * criador (base) só o admin gerencia.
   */
  const podeGerenciar = async (
    record: { criadoPor?: string | null },
    ownerId: string,
  ): Promise<boolean> => {
    if (record.criadoPor && record.criadoPor === ownerId) return true;
    return isAdmin(ownerId);
  };

  return {
    async list(sessionId: string, filters: MealFilters, personaAlvoId?: string | null): Promise<ListMealResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;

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

    async create(sessionId: string, input: MealCreate, personaAlvoId?: string | null): Promise<CreateMealResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      if (medidas && input.itens) {
        const erro = await validarUsoMedidas(medidas, ownerId, input.itens);
        if (erro) return { success: false, reason: "INVALID_INPUT", mensagem: erro };
      }
      const result = await meals.create(input, ownerId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "RECEITA_CRIADA",
        entidade: "receita",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    async update(
      sessionId: string,
      mealId: string,
      input: MealUpdate,
      personaAlvoId?: string | null
    ): Promise<UpdateMealResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await meals.find(mealId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId)))
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem:
            "Apenas o nutricionista que criou ou um administrador pode editar essa refeição.",
        };

      if (medidas && input.itens) {
        const erro = await validarUsoMedidas(medidas, ownerId, input.itens);
        if (erro) return { success: false, reason: "INVALID_INPUT", mensagem: erro };
      }
      const result = await meals.update(mealId, input);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "RECEITA_ATUALIZADA",
        entidade: "receita",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    async remove(sessionId: string, mealId: string, personaAlvoId?: string | null): Promise<DeleteMealResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await meals.find(mealId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId)))
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem:
            "Apenas o nutricionista que criou ou um administrador pode excluir essa refeição.",
        };

      // Planos de paciente não bloqueiam: eles guardam um snapshot da
      // receita, então apagar a receita não os quebra. Só planos modelo contam.
      const uso = await meals.findUso(mealId);
      if (uso.totalPlanos > 0) {
        return { success: false, reason: "EM_USO", uso, mensagem: mensagemEmUso(uso) };
      }

      await meals.remove(mealId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "RECEITA_EXCLUIDA",
        entidade: "receita",
        entidadeId: mealId,
        detalhes: comDetalhesPersona(dono, existing.nome),
      });
      return { success: true };
    },

    /** Arquiva em vez de excluir: some da busca/criação, os planos mantêm a cópia. */
    async archive(sessionId: string, mealId: string, personaAlvoId?: string | null): Promise<ArchiveMealResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await meals.find(mealId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId)))
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem:
            "Apenas o nutricionista que criou ou um administrador pode arquivar essa refeição.",
        };

      const result = await meals.archive(mealId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "RECEITA_ARQUIVADA",
        entidade: "receita",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    async restore(sessionId: string, mealId: string, personaAlvoId?: string | null): Promise<ArchiveMealResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await meals.find(mealId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId)))
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem:
            "Apenas o nutricionista que criou ou um administrador pode restaurar essa refeição.",
        };

      const result = await meals.restore(mealId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "RECEITA_RESTAURADA",
        entidade: "receita",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    /** Cópia da receita (com os itens), com o nutricionista atual como criador. */
    async duplicate(sessionId: string, mealId: string, personaAlvoId?: string | null): Promise<DuplicateMealResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const result = await meals.duplicate(mealId, ownerId);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "RECEITA_DUPLICADA",
        entidade: "receita",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },
  };
}

export type MealService = ReturnType<typeof createMealService>;
