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

type FinanceServiceDependencies = {
  sessions: SessionRepository;
  lancamentos: FinanceRepository;
  patients: PatientRepository;
  settings: SettingsRepository;
};

const arredondar = (valor: number) => Math.round(valor * 100) / 100;

const somarValores = (
  linhas: { valor: number }[],
): number =>
  arredondar(linhas.reduce((total, linha) => total + linha.valor, 0));

export function createFinanceService({
  sessions,
  lancamentos,
  patients,
  settings,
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
    ): Promise<ListLancamentosResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const fuso = await resolveFuso(ownerId);
      const hoje = hojeNoFuso(fuso);
      if (query.mes) await garantirRecorrencias(ownerId, query.mes, hoje, fuso);
      const data = await lancamentos.listLancamentos(ownerId, query, hoje);
      return { success: true, data };
    },

    async create(
      sessionId: string,
      input: LancamentoFinanceiroCreate,
    ): Promise<CreateLancamentoResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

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
      return { success: true, data };
    },

    async update(
      sessionId: string,
      lancamentoId: string,
      input: LancamentoFinanceiroUpdate,
    ): Promise<UpdateLancamentoResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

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
      return { success: true, data: updated };
    },

    async remove(
      sessionId: string,
      lancamentoId: string,
    ): Promise<DeleteLancamentoResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const deleted = await lancamentos.deleteLancamento(
        ownerId,
        lancamentoId,
      );
      return deleted
        ? { success: true }
        : { success: false, reason: "NOT_FOUND" };
    },

    async summary(
      sessionId: string,
      mes?: string,
    ): Promise<ResumoFinanceiroResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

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
    ): Promise<EvolucaoFinanceiraResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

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
    ): Promise<ListRecorrenciasResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const data = await lancamentos.listRecorrencias(ownerId);
      return { success: true, data };
    },

    async createRecurring(
      sessionId: string,
      input: DespesaRecorrenteCreate,
    ): Promise<CreateRecorrenciaResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const data = await lancamentos.createRecorrencia(ownerId, input);
      return { success: true, data };
    },

    async updateRecurring(
      sessionId: string,
      recorrenciaId: string,
      input: DespesaRecorrenteUpdate,
    ): Promise<UpdateRecorrenciaResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const updated = await lancamentos.updateRecorrencia(
        ownerId,
        recorrenciaId,
        input,
      );
      if (!updated) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: updated };
    },

    async removeRecurring(
      sessionId: string,
      recorrenciaId: string,
    ): Promise<DeleteRecorrenciaResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const deleted = await lancamentos.deleteRecorrencia(
        ownerId,
        recorrenciaId,
      );
      return deleted
        ? { success: true }
        : { success: false, reason: "NOT_FOUND" };
    },
  };
}

export type FinanceService = ReturnType<typeof createFinanceService>;

const UNAUTHORIZED = { success: false, reason: "UNAUTHORIZED" } as const;
