import {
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
import { resolverRefeicoesParaSnapshot } from "./mealSnapshotResolver.js";
import type { MedidaCaseiraRepository } from "../repositories/medidaCaseiraRepository.js";
import { itensDasRefeicoes, validarUsoMedidas } from "./medidaCaseiraService.js";
import type { AuditRecorder } from "./auditService.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";

type PlanServiceDependencies = {
  sessions: SessionRepository;
  plans: PlanRepository;
  nutritionists: NutritionistRepository;
  patients: PatientRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
  // Opcional: valida o uso de medidas caseiras nos itens.
  medidas?: MedidaCaseiraRepository;
};

export function createPlanService({
  sessions,
  plans,
  nutritionists,
  patients,
  audit,
  medidas,
}: PlanServiceDependencies) {
  const isAdmin = async (ownerId: string): Promise<boolean> => {
    const profile = await nutritionists.findProfile(ownerId);
    return profile?.papel === "ADMINISTRADOR";
  };

  /**
   * Quem pode ver/usar um modelo (M5): publicado é compartilhado;
   * rascunho (publicado=false) só o criador ou o admin. O `ownerId` é o
   * dono efetivo da requisição — em modo persona, o alvo: o admin em
   * persona vê a biblioteca como o nutricionista alvo (mesmo critério
   * já usado para editar/apagar), não com os olhos de admin.
   */
  const podeVer = async (record: PlanoModeloRecord, ownerId: string): Promise<boolean> => {
    if (record.publicado) return true;
    if (record.criadoPor && record.criadoPor === ownerId) return true;
    return isAdmin(ownerId);
  };

  /**
   * Quem pode editar/apagar um modelo: quem criou ou o admin. Duplicar e
   * aplicar pode qualquer nutricionista — mas só modelo que ele pode ver
   * (publicado, próprio ou, sendo admin, qualquer um).
   */
  const podeGerenciar = async (record: PlanoModeloRecord, ownerId: string): Promise<boolean> => {
    if (record.criadoPor && record.criadoPor === ownerId) return true;
    return isAdmin(ownerId);
  };

  return {
    async list(sessionId: string, filters: PlanoModeloFilters, personaAlvoId?: string | null): Promise<ListPlanosModeloResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;

      const result = await plans.listTemplates(filters, {
        ownerId: dono.ownerId,
        isAdmin: await isAdmin(dono.ownerId),
      });
      return { success: true, data: result };
    },

    async get(sessionId: string, id: string, personaAlvoId?: string | null): Promise<GetPlanoModeloResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;

      const result = await plans.findTemplate(id);
      // Rascunho alheio responde como inexistente: nem a existência vaza.
      if (!result || !(await podeVer(result, dono.ownerId))) {
        return { success: false, reason: "NOT_FOUND" };
      }
      return { success: true, data: result };
    },

    async create(sessionId: string, input: PlanoModeloCreateInput, personaAlvoId?: string | null): Promise<CreatePlanoModeloResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      if (medidas) {
        const erroMedida = await validarUsoMedidas(medidas, ownerId, itensDasRefeicoes(input.refeicoes));
        if (erroMedida) return { success: false, reason: "INVALID_INPUT", mensagem: erroMedida };
      }
      const resolvido = await resolverRefeicoesParaSnapshot(input.refeicoes, plans, "modelo");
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
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_MODELO_CRIADO",
        entidade: "plano_modelo",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    async update(
      sessionId: string,
      id: string,
      input: PlanoModeloUpdateInput,
      personaAlvoId?: string | null
    ): Promise<UpdatePlanoModeloResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await plans.findTemplate(id);
      if (!existing || !(await podeVer(existing, ownerId))) {
        return { success: false, reason: "NOT_FOUND" };
      }
      if (!(await podeGerenciar(existing, ownerId))) return { success: false, reason: "FORBIDDEN" };

      let refeicoes: RefeicaoPlanoSnapshot[] | undefined;
      if (input.refeicoes !== undefined) {
        if (medidas) {
        const erroMedida = await validarUsoMedidas(medidas, ownerId, itensDasRefeicoes(input.refeicoes));
        if (erroMedida) return { success: false, reason: "INVALID_INPUT", mensagem: erroMedida };
      }
      const resolvido = await resolverRefeicoesParaSnapshot(input.refeicoes, plans, "modelo");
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
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_MODELO_ATUALIZADO",
        entidade: "plano_modelo",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    async remove(sessionId: string, id: string, personaAlvoId?: string | null): Promise<DeletePlanoModeloResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await plans.findTemplate(id);
      if (!existing || !(await podeVer(existing, ownerId))) {
        return { success: false, reason: "NOT_FOUND" };
      }
      if (!(await podeGerenciar(existing, ownerId))) return { success: false, reason: "FORBIDDEN" };

      // Planos de paciente copiados do modelo não são apagados: a cópia é
      // independente e o versaoDe vira null (FK SET NULL).
      await plans.removeTemplate(id);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_MODELO_EXCLUIDO",
        entidade: "plano_modelo",
        entidadeId: id,
        detalhes: comDetalhesPersona(dono, existing.nome),
      });
      return { success: true };
    },

    async duplicate(sessionId: string, id: string, personaAlvoId?: string | null): Promise<DuplicatePlanoModeloResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await plans.findTemplate(id);
      if (!existing || !(await podeVer(existing, ownerId))) {
        return { success: false, reason: "NOT_FOUND" };
      }

      const result = await plans.duplicateTemplate(id, ownerId);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_MODELO_DUPLICADO",
        entidade: "plano_modelo",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, result.nome),
      });
      return { success: true, data: result };
    },

    /**
     * Aplica o modelo a um paciente: cria o plano do paciente como cópia
     * (o plano individual é independente do modelo a partir daí). O CRUD
     * completo de planos do paciente é o item 3 do roadmap; aqui só a cópia.
     */
    async aplicar(
      sessionId: string,
      id: string,
      pacienteId: string,
      refeicaoIds?: string[],
      personaAlvoId?: string | null,
    ): Promise<AplicarModeloResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const template = await plans.findTemplate(id);
      if (!template || !(await podeVer(template, ownerId))) {
        return { success: false, reason: "NOT_FOUND" };
      }

      const paciente = await patients.findPatient(ownerId, pacienteId);
      if (!paciente) return { success: false, reason: "PATIENT_NOT_FOUND" };

      if (refeicaoIds !== undefined) {
        if (refeicaoIds.length === 0) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem: "Selecione ao menos uma refeição do modelo.",
          };
        }
        const validas = template.refeicoes.filter((refeicao) =>
          refeicaoIds.includes(refeicao.id),
        );
        if (validas.length === 0) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem: "Nenhuma refeição selecionada pertence ao modelo.",
          };
        }
      }

      const result = await plans.aplicarTemplate(id, pacienteId, ownerId, refeicaoIds);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_MODELO_APLICADO",
        entidade: "plano_modelo",
        entidadeId: id,
        detalhes: comDetalhesPersona(dono, `“${template.nome}” aplicado a ${paciente.nome}`),
      });
      return { success: true, data: result };
    },
  };
}

export type PlanService = ReturnType<typeof createPlanService>;
