import type {
  CreateLancamentoResult,
  DeleteLancamentoResult,
  LancamentoFinanceiroCreate,
  LancamentoFinanceiroListQuery,
  LancamentoFinanceiroUpdate,
  ListLancamentosResult,
  ResumoFinanceiroResult,
  UpdateLancamentoResult,
} from "@salgaapp/shared";
import { hojeNoFuso, mesAtual } from "@salgaapp/shared";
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

  return {
    async list(
      sessionId: string,
      query: LancamentoFinanceiroListQuery,
    ): Promise<ListLancamentosResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const hoje = hojeNoFuso(await resolveFuso(ownerId));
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
      const rows = await lancamentos.listLancamentos(
        ownerId,
        { mes: mesEfetivo },
        hoje,
      );

      const somar = (linhas: typeof rows) =>
        arredondar(linhas.reduce((total, row) => total + row.valor, 0));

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
  };
}

export type FinanceService = ReturnType<typeof createFinanceService>;

const UNAUTHORIZED = { success: false, reason: "UNAUTHORIZED" } as const;
