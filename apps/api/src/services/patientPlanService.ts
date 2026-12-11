import {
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
import { resolverRefeicoesParaSnapshot } from "./mealSnapshotResolver.js";
import type { AuditRecorder } from "./auditService.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";

type PatientPlanServiceDependencies = {
  sessions: SessionRepository;
  patientPlans: PatientPlanRepository;
  patients: PatientRepository;
  measurements: MeasurementRepository;
  // Opcional: sem ele não dá para validar a persona — um header de
  // persona é rejeitado com PERSONA_INVALIDA (ver personaService.ts).
  nutritionists?: NutritionistRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
};

export function createPatientPlanService({
  sessions,
  nutritionists,
  patientPlans,
  patients,
  measurements,
  audit,
}: PatientPlanServiceDependencies) {
  return {
    async list(
      sessionId: string,
      pacienteId: string,
      filters: PlanoPacienteFilters,
      personaAlvoId?: string | null
    ): Promise<ListPlanosPacienteResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const paciente = await patients.findPatient(ownerId, pacienteId);
      if (!paciente) return { success: false, reason: "PATIENT_NOT_FOUND" };

      const result = await patientPlans.listPatientPlans(pacienteId, ownerId, filters);
      return { success: true, data: result };
    },

    async get(sessionId: string, id: string, personaAlvoId?: string | null): Promise<GetPlanoPacienteResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const result = await patientPlans.findPatientPlan(id, ownerId);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: result };
    },

    async create(
      sessionId: string,
      pacienteId: string,
      input: PlanoPacienteCreateInput,
      personaAlvoId?: string | null
    ): Promise<CreatePlanoPacienteResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const paciente = await patients.findPatient(ownerId, pacienteId);
      if (!paciente) return { success: false, reason: "PATIENT_NOT_FOUND" };

      const resolvido = await resolverRefeicoesParaSnapshot(input.refeicoes, patientPlans, "plano");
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
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_PACIENTE_CRIADO",
        entidade: "plano_paciente",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, `“${result.nome}” — ${paciente.nome}`),
      });
      return { success: true, data: result };
    },

    async update(
      sessionId: string,
      id: string,
      input: PlanoPacienteUpdateInput,
      personaAlvoId?: string | null
    ): Promise<UpdatePlanoPacienteResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await patientPlans.findPatientPlan(id, ownerId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      let refeicoes: RefeicaoPlanoSnapshot[] | undefined;
      if (input.refeicoes !== undefined) {
        const resolvido = await resolverRefeicoesParaSnapshot(input.refeicoes, patientPlans, "plano");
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
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_PACIENTE_ATUALIZADO",
        entidade: "plano_paciente",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, await detalhePlanoPaciente(patients, ownerId, result)),
      });
      return { success: true, data: result };
    },

    async remove(sessionId: string, id: string, personaAlvoId?: string | null): Promise<DeletePlanoPacienteResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await patientPlans.findPatientPlan(id, ownerId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      await patientPlans.removePatientPlan(id, ownerId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_PACIENTE_EXCLUIDO",
        entidade: "plano_paciente",
        entidadeId: id,
        detalhes: comDetalhesPersona(dono, await detalhePlanoPaciente(patients, ownerId, existing)),
      });
      return { success: true };
    },

    async duplicate(sessionId: string, id: string, personaAlvoId?: string | null): Promise<DuplicatePlanoPacienteResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const result = await patientPlans.duplicatePatientPlan(id, ownerId);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_PACIENTE_DUPLICADO",
        entidade: "plano_paciente",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, await detalhePlanoPaciente(patients, ownerId, result)),
      });
      return { success: true, data: result };
    },

    async replaceMeals(
      sessionId: string,
      id: string,
      input: PlanoPacienteMealsInput,
      personaAlvoId?: string | null
    ): Promise<ReplacePlanoPacienteMealsResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await patientPlans.findPatientPlan(id, ownerId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      const resolvido = await resolverRefeicoesParaSnapshot(input.refeicoes, patientPlans, "plano");
      if ("erro" in resolvido) return { success: false, reason: "INVALID_INPUT", mensagem: resolvido.erro };

      const result = await patientPlans.replacePatientPlanMeals(id, ownerId, resolvido.snapshots);
      if (!result) return { success: false, reason: "NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PLANO_PACIENTE_REFEICOES_ATUALIZADAS",
        entidade: "plano_paciente",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(dono, await detalhePlanoPaciente(patients, ownerId, result)),
      });
      return { success: true, data: result };
    },

    /**
     * Resumo do plano com o alvo calórico: a meta do plano quando definida,
     * senão o GET da última medição do paciente. Sem medição nem meta, o
     * resumo vem sem alvo (a tela mostra só os totais do plano).
     */
    async summary(sessionId: string, id: string, personaAlvoId?: string | null): Promise<GetPlanoPacienteResumoResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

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

async function detalhePlanoPaciente(
  patients: PatientRepository,
  ownerId: string,
  plano: { nome: string; pacienteId: string },
): Promise<string> {
  const paciente = await patients.findPatient(ownerId, plano.pacienteId);
  return `“${plano.nome}” — ${paciente?.nome ?? "Paciente"}`;
}

export type PatientPlanService = ReturnType<typeof createPatientPlanService>;
