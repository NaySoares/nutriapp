import type {
  CreateLancamentoResult,
  CreateRecorrenciaResult,
  DeleteLancamentoResult,
  DeleteRecorrenciaResult,
  DespesaRecorrenteCreate,
  DespesaRecorrenteUpdate,
  EvolucaoFinanceiraResult,
  EvolucaoMes,
  LancamentoFinanceiroCreate,
  LancamentoFinanceiroListQuery,
  LancamentoFinanceiroUpdate,
  ListLancamentosResult,
  ListRecorrenciasResult,
  ResumoFinanceiroResult,
  UpdateLancamentoResult,
  UpdateRecorrenciaResult,
} from "@salgaapp/shared";
import {
  dataVencimentoRecorrencia,
  hojeNoFuso,
  listarMeses,
  mesAtual,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  FinanceRepository,
  FinanceUpdateInput,
} from "../repositories/financeRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import type { AuditRecorder } from "./auditService.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";
import { formatarReais } from "./auditDetails.js";

type FinanceServiceDependencies = {
  sessions: SessionRepository;
  lancamentos: FinanceRepository;
  patients: PatientRepository;
  settings: SettingsRepository;
  // Opcional: sem ele não dá para validar a persona — um header de
  // persona é rejeitado com PERSONA_INVALIDA (ver personaService.ts).
  nutritionists?: NutritionistRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
};

const arredondar = (valor: number) => Math.round(valor * 100) / 100;

const somarValores = (
  linhas: { valor: number }[],
): number =>
  arredondar(linhas.reduce((total, linha) => total + linha.valor, 0));

export function createFinanceService({
  sessions,
  nutritionists,
  lancamentos,
  patients,
  settings,
  audit,
}: FinanceServiceDependencies) {
  /** Fuso do consultório (para "hoje" e mês corrente) — cai para o padrão sem configurações. */
  const resolveFuso = async (ownerId: string): Promise<string> => {
    const config = await settings.findSettings(ownerId).catch(() => null);
    return config?.timezone ?? "America/Sao_Paulo";
  };

  /**
   * Gera os lançamentos das despesas recorrentes ativas no mês informado,
   * sem duplicar: um por recorrência e mês (garantido também pela chave
   * única no banco). Só gera até o mês corrente e a partir do mês em que
   * a recorrência foi criada — meses anteriores a ela não têm lançamentos.
   */
  const garantirRecorrencias = async (
    ownerId: string,
    mes: string,
    hoje: string,
    fuso: string,
  ): Promise<void> => {
    if (mes > mesAtual(fuso)) return;
    const recorrencias = await lancamentos.listRecorrencias(ownerId);
    for (const recorrencia of recorrencias) {
      if (!recorrencia.ativa) continue;
      if (mes < mesAtual(fuso, recorrencia.criadoEm)) continue;
      const data = dataVencimentoRecorrencia(mes, recorrencia.diaVencimento);
      await lancamentos.garantirLancamentoRecorrente(
        ownerId,
        recorrencia,
        data,
        hoje,
      );
    }
  };

  return {
    async list(
      sessionId: string,
      query: LancamentoFinanceiroListQuery,
      personaAlvoId?: string | null): Promise<ListLancamentosResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const fuso = await resolveFuso(ownerId);
      const hoje = hojeNoFuso(fuso);
      if (query.mes) await garantirRecorrencias(ownerId, query.mes, hoje, fuso);
      const data = await lancamentos.listLancamentos(ownerId, query, hoje);
      return { success: true, data };
    },

    async create(
      sessionId: string,
      input: LancamentoFinanceiroCreate,
      personaAlvoId?: string | null): Promise<CreateLancamentoResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      let pacienteNome: string | null = null;
      if (input.pacienteId) {
        const patient = await patients.findPatientOwner(
          ownerId,
          input.pacienteId,
        );
        if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
        pacienteNome = patient.nome;
      }

      const hoje = hojeNoFuso(await resolveFuso(ownerId));
      const data = await lancamentos.createLancamento(
        ownerId,
        {
          ...input,
          dataVencimento: input.dataVencimento ?? input.data,
          status: input.status ?? "pendente",
          pacienteNome,
          agendamentoId: null,
        },
        hoje,
      );
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "LANCAMENTO_CRIADO",
        entidade: "lancamento",
        entidadeId: data.id,
        detalhes: comDetalhesPersona(dono, detalheLancamento(data)),
      });
      return { success: true, data };
    },

    async update(
      sessionId: string,
      lancamentoId: string,
      input: LancamentoFinanceiroUpdate,
      personaAlvoId?: string | null): Promise<UpdateLancamentoResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const hoje = hojeNoFuso(await resolveFuso(ownerId));
      const existing = await lancamentos.findLancamento(
        ownerId,
        lancamentoId,
        hoje,
      );
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      const repoInput: FinanceUpdateInput = { ...input };
      if (input.pacienteId !== undefined) {
        if (input.pacienteId === null) {
          repoInput.pacienteNome = null;
        } else {
          const patient = await patients.findPatientOwner(
            ownerId,
            input.pacienteId,
          );
          if (!patient) return { success: false, reason: "PATIENT_NOT_FOUND" };
          repoInput.pacienteNome = patient.nome;
        }
      }

      const updated = await lancamentos.updateLancamento(
        ownerId,
        lancamentoId,
        repoInput,
        hoje,
      );
      if (!updated) return { success: false, reason: "NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "LANCAMENTO_ATUALIZADO",
        entidade: "lancamento",
        entidadeId: updated.id,
        detalhes: comDetalhesPersona(dono, detalheLancamento(updated)),
      });
      return { success: true, data: updated };
    },

    async remove(
      sessionId: string,
      lancamentoId: string,
      personaAlvoId?: string | null): Promise<DeleteLancamentoResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const hoje = hojeNoFuso(await resolveFuso(ownerId));
      const existing = await lancamentos.findLancamento(
        ownerId,
        lancamentoId,
        hoje,
      );
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      const deleted = await lancamentos.deleteLancamento(
        ownerId,
        lancamentoId,
      );
      if (!deleted) return { success: false, reason: "NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "LANCAMENTO_EXCLUIDO",
        entidade: "lancamento",
        entidadeId: lancamentoId,
        detalhes: comDetalhesPersona(dono, detalheLancamento(existing)),
      });
      return { success: true };
    },

    async summary(
      sessionId: string,
      mes?: string,
      personaAlvoId?: string | null): Promise<ResumoFinanceiroResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const fuso = await resolveFuso(ownerId);
      const hoje = hojeNoFuso(fuso);
      const mesEfetivo = mes ?? mesAtual(fuso);
      await garantirRecorrencias(ownerId, mesEfetivo, hoje, fuso);
      const rows = await lancamentos.listLancamentos(
        ownerId,
        { mes: mesEfetivo },
        hoje,
      );

      const somar = somarValores;
      const receitas = somar(
        rows.filter((row) => row.tipo === "receita" && row.status === "pago"),
      );
      const despesas = somar(
        rows.filter((row) => row.tipo === "despesa" && row.status === "pago"),
      );
      const aReceberRows = rows.filter(
        (row) =>
          row.tipo === "receita" &&
          (row.status === "pendente" || row.status === "vencido"),
      );
      const vencidoRows = rows.filter(
        (row) => row.tipo === "receita" && row.status === "vencido",
      );

      return {
        success: true,
        data: {
          mes: mesEfetivo,
          receitas,
          despesas,
          saldo: arredondar(receitas - despesas),
          aReceber: somar(aReceberRows),
          aReceberQuantidade: aReceberRows.length,
          vencido: somar(vencidoRows),
          vencidoQuantidade: vencidoRows.length,
        },
      };
    },

    async evolution(
      sessionId: string,
      meses: number,
      personaAlvoId?: string | null): Promise<EvolucaoFinanceiraResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const fuso = await resolveFuso(ownerId);
      const hoje = hojeNoFuso(fuso);
      const mesesLista = listarMeses(mesAtual(fuso), meses);
      const evolucao: EvolucaoMes[] = [];
      for (const mes of mesesLista) {
        await garantirRecorrencias(ownerId, mes, hoje, fuso);
        const rows = await lancamentos.listLancamentos(
          ownerId,
          { mes },
          hoje,
        );
        evolucao.push({
          mes,
          receitas: somarValores(
            rows.filter(
              (row) => row.tipo === "receita" && row.status === "pago",
            ),
          ),
          despesas: somarValores(
            rows.filter(
              (row) => row.tipo === "despesa" && row.status === "pago",
            ),
          ),
        });
      }
      return { success: true, data: evolucao };
    },

    async listRecurring(
      sessionId: string,
      personaAlvoId?: string | null): Promise<ListRecorrenciasResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const data = await lancamentos.listRecorrencias(ownerId);
      return { success: true, data };
    },

    async createRecurring(
      sessionId: string,
      input: DespesaRecorrenteCreate,
      personaAlvoId?: string | null): Promise<CreateRecorrenciaResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const data = await lancamentos.createRecorrencia(ownerId, input);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "DESPESA_RECORRENTE_CRIADA",
        entidade: "despesa_recorrente",
        entidadeId: data.id,
        detalhes: comDetalhesPersona(dono, detalheRecorrencia(data)),
      });
      return { success: true, data };
    },

    async updateRecurring(
      sessionId: string,
      recorrenciaId: string,
      input: DespesaRecorrenteUpdate,
      personaAlvoId?: string | null): Promise<UpdateRecorrenciaResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const updated = await lancamentos.updateRecorrencia(
        ownerId,
        recorrenciaId,
        input,
      );
      if (!updated) return { success: false, reason: "NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "DESPESA_RECORRENTE_ATUALIZADA",
        entidade: "despesa_recorrente",
        entidadeId: updated.id,
        detalhes: comDetalhesPersona(dono, detalheRecorrencia(updated)),
      });
      return { success: true, data: updated };
    },

    async removeRecurring(
      sessionId: string,
      recorrenciaId: string,
      personaAlvoId?: string | null): Promise<DeleteRecorrenciaResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;

      const existing = await lancamentos.findRecorrencia(
        ownerId,
        recorrenciaId,
      );
      if (!existing) return { success: false, reason: "NOT_FOUND" };

      const deleted = await lancamentos.deleteRecorrencia(
        ownerId,
        recorrenciaId,
      );
      if (!deleted) return { success: false, reason: "NOT_FOUND" };
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "DESPESA_RECORRENTE_EXCLUIDA",
        entidade: "despesa_recorrente",
        entidadeId: recorrenciaId,
        detalhes: comDetalhesPersona(dono, detalheRecorrencia(existing)),
      });
      return { success: true };
    },
  };
}

function detalheLancamento(lancamento: {
  tipo: string;
  valor: number;
  descricao: string;
  pacienteNome: string | null;
}): string {
  const tipo = lancamento.tipo === "receita" ? "Receita" : "Despesa";
  return `${tipo} ${formatarReais(lancamento.valor)} — ${lancamento.descricao}${lancamento.pacienteNome ? ` (${lancamento.pacienteNome})` : ""}`;
}

function detalheRecorrencia(recorrencia: {
  descricao: string;
  valor: number;
  diaVencimento: number;
}): string {
  return `${recorrencia.descricao} — ${formatarReais(recorrencia.valor)}/mês, vence dia ${recorrencia.diaVencimento}`;
}

export type FinanceService = ReturnType<typeof createFinanceService>;

