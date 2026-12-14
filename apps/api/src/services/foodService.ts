import type { FoodCreateInput, FoodUpdateInput, ListFoodResult, ListFoodGroupsResult, ListFoodByIdsResult, CreateFoodResult, UpdateFoodResult, DeleteFoodResult, ArchiveFoodResult, MergeFoodsResult, ImportFoodsResult, FoodImportError, FoodRecord, FoodUsage } from "@salgaapp/shared";
import { normalizeSearchName, parseFoodCsv, palavraChave, buscarSimilares } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { FoodFilters, FoodRepository } from "../repositories/foodRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { FonteAlimento } from "@prisma/client";
import type { AuditRecorder } from "./auditService.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";

/**
 * Teto de linhas da importação CSV de alimentos (achados M4/B4): cada
 * linha gera ao menos uma consulta e uma escrita sequenciais, e o
 * único limite anterior era o multipart de 5 MB — dezenas de milhares
 * de linhas. Acima do teto nada é importado (sem parcial silencioso):
 * o admin divide o arquivo e importa em partes.
 */
export const MAX_LINHAS_IMPORTACAO_CSV = 2_000;

type FoodServiceDependencies = {
  sessions: SessionRepository;
  foods: FoodRepository;
  nutritionists: NutritionistRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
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

function listarNomes(itens: { nome: string }[], total: number): string {
  if (itens.length === 0) return "";
  const nomes = itens.map((item) => `“${item.nome}”`).join(", ");
  return total > itens.length ? `${nomes} e mais ${total - itens.length}` : nomes;
}

function mensagemEmUso(uso: FoodUsage): string {
  const partes: string[] = [];
  if (uso.totalReceitas > 0) {
    partes.push(
      `${uso.totalReceitas} ${uso.totalReceitas === 1 ? "receita" : "receitas"} (${listarNomes(uso.receitas, uso.totalReceitas)})`,
    );
  }
  if (uso.totalPlanos > 0) {
    partes.push(
      `${uso.totalPlanos} ${uso.totalPlanos === 1 ? "plano modelo" : "planos modelo"} (${listarNomes(uso.planos, uso.totalPlanos)})`,
    );
  }
  return `Este alimento está em uso em ${partes.join(" e ")}. Arquive-o em vez de excluir.`;
}

export function createFoodService({
  sessions,
  foods,
  nutritionists,
  audit,
}: FoodServiceDependencies) {
  const isAdmin = async (ownerId: string): Promise<boolean> => {
    const profile = await nutritionists.findProfile(ownerId);
    return profile?.papel === "ADMINISTRADOR";
  };

  /**
   * Quem pode editar/apagar/arquivar: quem criou ou o admin. Alimento sem
   * criador (TACO, base) só o admin gerencia — ninguém "é dono" dele.
   */
  const podeGerenciar = async (record: FoodRecord, ownerId: string): Promise<boolean> => {
    if (record.criadoPor && record.criadoPor === ownerId) return true;
    return isAdmin(ownerId);
  };

  return {
    async list(sessionId: string, filters: FoodFilters, personaAlvoId?: string | null): Promise<ListFoodResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;

      const result = await foods.list(filters);
      return { success: true, data: result };

    },

    async listGrupos(sessionId: string, personaAlvoId?: string | null): Promise<ListFoodGroupsResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;

      const grupos = await foods.listGrupos();
      return { success: true, data: grupos };
    },

    async listByIds(sessionId: string, ids: string[], personaAlvoId?: string | null): Promise<ListFoodByIdsResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;

      const result = await foods.listByIds(ids);
      return { success: true, data: result };
    },

    async create(sessionId: string, input: FoodCreateInput, personaAlvoId?: string | null): Promise<CreateFoodResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { medidaId: _medidaId, planoId: _planoId, ...foodData } = input;

      if (!isFonteAlimento(foodData.fonte)) {
        throw new Error("Fonte de alimento inválida");
      }

      const result = await foods.create({
        ...foodData,
        fonte: foodData.fonte,
      }, ownerId);

      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "ALIMENTO_CRIADO",
        entidade: "alimento",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });

      // Aviso de duplicado (não bloqueia): alimentos parecidos já no catálogo.
      const palavra = palavraChave(input.nome);
      const avisos = palavra
        ? buscarSimilares(normalizeSearchName(input.nome), await foods.findSimilarCandidates(palavra))
        : [];

      return { success: true, data: result, ...(avisos.length > 0 ? { avisos } : {}) };
    },

    async update(
      sessionId: string,
      foodId: string,
      input: FoodUpdateInput,
      personaAlvoId?: string | null
    ): Promise<UpdateFoodResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await foods.find(foodId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId)))
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem:
            "Apenas o nutricionista que criou ou um administrador pode editar esse alimento.",
        };

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { medidaId: _medidaId, planoId: _planoId, ...foodData } = input;

      const result = await foods.update(foodId, {
        ...foodData,
        fonte: foodData.fonte! as string as FonteAlimento, // FonteAlimento é obrigatória no update
      });
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "ALIMENTO_ATUALIZADO",
        entidade: "alimento",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    async remove(sessionId: string, foodId: string, personaAlvoId?: string | null): Promise<DeleteFoodResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await foods.find(foodId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId)))
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem:
            "Apenas o nutricionista que criou ou um administrador pode excluir esse alimento.",
        };

      const uso = await foods.findUso(foodId);
      if (uso.totalReceitas > 0 || uso.totalPlanos > 0) {
        return { success: false, reason: "EM_USO", uso, mensagem: mensagemEmUso(uso) };
      }

      await foods.remove(foodId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "ALIMENTO_EXCLUIDO",
        entidade: "alimento",
        entidadeId: foodId,
        detalhes: comDetalhesPersona(dono, existing.nome),
      });
      return { success: true };
    },

    /** Arquiva em vez de excluir: some da busca/criação, segue nas receitas e planos. */
    async archive(sessionId: string, foodId: string, personaAlvoId?: string | null): Promise<ArchiveFoodResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await foods.find(foodId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId)))
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem:
            "Apenas o nutricionista que criou ou um administrador pode arquivar esse alimento.",
        };

      const result = await foods.archive(foodId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "ALIMENTO_ARQUIVADO",
        entidade: "alimento",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    async restore(sessionId: string, foodId: string, personaAlvoId?: string | null): Promise<ArchiveFoodResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await foods.find(foodId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, ownerId)))
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem:
            "Apenas o nutricionista que criou ou um administrador pode restaurar esse alimento.",
        };

      const result = await foods.restore(foodId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "ALIMENTO_RESTAURADO",
        entidade: "alimento",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    /**
     * Mescla um duplicado no canônico (só admin — curadoria do catálogo):
     * reatribui receitas, itens de plano e medidas caseiras e arquiva o
     * duplicado. O canônico precisa existir e não estar arquivado.
     */
    async merge(sessionId: string, duplicadoId: string, canonicoId: string, personaAlvoId?: string | null): Promise<MergeFoodsResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      if (!(await isAdmin(ownerId))) return { success: false, reason: "FORBIDDEN" };

      if (duplicadoId === canonicoId) {
        return { success: false, reason: "INVALID_INPUT", mensagem: "Escolha dois alimentos diferentes para mesclar." };
      }

      const [duplicado, canonico] = await Promise.all([
        foods.find(duplicadoId),
        foods.find(canonicoId),
      ]);
      if (!duplicado || !canonico) return { success: false, reason: "NOT_FOUND" };
      if (canonico.arquivadoEm) {
        return { success: false, reason: "INVALID_INPUT", mensagem: "Não é possível mesclar em um alimento arquivado. Restaure-o primeiro." };
      }

      const resumo = await foods.mergeInto(duplicadoId, canonicoId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "ALIMENTO_MESCLADO",
        entidade: "alimento",
        entidadeId: canonicoId,
        detalhes: comDetalhesPersona(dono, `“${duplicado.nome}” mesclado em “${canonico.nome}” — ${resumo.receitasAtualizadas} receitas, ${resumo.itensPlanoAtualizados} itens de plano e ${resumo.medidasAtualizadas} medidas atualizados`),
      });
      return {
        success: true,
        data: {
          canonico,
          duplicadoId,
          receitasAtualizadas: resumo.receitasAtualizadas,
          itensPlanoAtualizados: resumo.itensPlanoAtualizados,
          medidasAtualizadas: resumo.medidasAtualizadas,
        },
      };
    },

    /**
     * Importação em massa por CSV (só administradores — a rota é /admin
     * e o papel é revalidado aqui dentro, como no merge: a checagem do
     * middleware não é a única barreira). Linhas válidas viram
     * alimentos com fonte `manual`; linhas inválidas são ignoradas e
     * listadas em `erros`. Com `sobrescrever`, alimentos com o mesmo
     * nome são atualizados em vez de ignorados. Arquivo acima de
     * MAX_LINHAS_IMPORTACAO_CSV linhas é recusado inteiro, antes de
     * qualquer escrita — nunca importa parcial em silêncio.
     */
    async importFoods(
      sessionId: string,
      input: { csvText: string; sobrescrever: boolean },
      personaAlvoId?: string | null,
    ): Promise<ImportFoodsResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      if (!(await isAdmin(ownerId))) return { success: false, reason: "FORBIDDEN" };

      const rows = parseFoodCsv(input.csvText);
      if (rows.length > MAX_LINHAS_IMPORTACAO_CSV) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `O arquivo tem ${rows.length.toLocaleString("pt-BR")} linhas e o limite é de ${MAX_LINHAS_IMPORTACAO_CSV.toLocaleString("pt-BR")} linhas por importação. Divida o arquivo em partes menores e importe uma de cada vez — nenhum alimento foi importado.`,
        };
      }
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

      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "ALIMENTOS_IMPORTADOS",
        entidade: "alimento",
        detalhes: comDetalhesPersona(dono, `${importados} importados, ${atualizados} atualizados, ${ignorados} ignorados`),
      });
      return {
        success: true,
        data: { importados, atualizados, ignorados, erros },
      };
    },
  };
}

export type FoodService = ReturnType<typeof createFoodService>;
