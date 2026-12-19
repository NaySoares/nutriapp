// Teste de regressão: executa o overview com os repositórios reais e um
// banco falso contendo os dados do seed, validando a resposta contra o
// schema que a tela de Relatórios usa no cliente. A tela mostrava só o erro
// "não foi possível carregar o relatório" — a agregação em si estava certa
// para os dados do seed, e este teste trava esse comportamento (incluindo
// o caso da consulta concluída com data futura, que não pode quebrar a
// validação da resposta).
import { describe, expect, it } from "vitest";
import type { Prisma, PrismaClient, StatusAgendamento } from "@prisma/client";
import {
  DEFAULT_SETTINGS,
  relatorioOverviewResponseSchema,
} from "@salgaapp/shared";
import { createReportService } from "./reportService.js";
import { createAppointmentRepository } from "../repositories/appointmentRepository.js";
import { createFinanceRepository } from "../repositories/financeRepository.js";
import { createReportRepository } from "../repositories/reportRepository.js";
import { createNutritionistSettingsRepository } from "../repositories/settingsRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";

const OWNER_ID = "10000000-0000-4000-8000-000000000001";
const SESSION_ID = "session-id";

/** Decimal falso: só o toNumber é usado pelos repositórios. */
const decimal = (value: number) =>
  ({ toNumber: () => value }) as unknown as Prisma.Decimal;

function dateOffset(days: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

const MARIANA = "20000000-0000-4000-8000-000000000001";
const RAFAEL = "20000000-0000-4000-8000-000000000002";
const BEATRIZ = "20000000-0000-4000-8000-000000000003";

const pacientes = [
  { id: MARIANA, nome: "Mariana Costa", contato: "(11) 99999-1001", arquivadoEm: null },
  { id: RAFAEL, nome: "Rafael Almeida", contato: "(11) 99999-1002", arquivadoEm: null },
  { id: BEATRIZ, nome: "Beatriz Oliveira", contato: "(11) 99999-1003", arquivadoEm: null },
];

type AgendamentoFake = {
  id: string;
  pacienteId: string | null;
  pacienteNome: string;
  contato: string;
  data: Date;
  horario: string;
  duracao: number;
  atendimento: string;
  tipoConsulta: string;
  local: string;
  observacao: string;
  status: string;
};

const agendamentos: AgendamentoFake[] = [
  { id: "a1", pacienteId: MARIANA, pacienteNome: "Mariana Costa", contato: "(11) 99999-1001", data: dateOffset(-12), horario: "09:00", duracao: 50, atendimento: "particular", tipoConsulta: "avaliacao_nutricional", local: "consultorio", observacao: "Agendamento de demonstração", status: "concluida" },
  { id: "a2", pacienteId: MARIANA, pacienteNome: "Mariana Costa", contato: "(11) 99999-1001", data: dateOffset(5), horario: "10:30", duracao: 50, atendimento: "particular", tipoConsulta: "consulta_de_retorno", local: "consultorio", observacao: "Agendamento de demonstração", status: "confirmada" },
  { id: "a3", pacienteId: RAFAEL, pacienteNome: "Rafael Almeida", contato: "(11) 99999-1002", data: dateOffset(2), horario: "14:00", duracao: 50, atendimento: "particular", tipoConsulta: "acompanhamento", local: "consultorio", observacao: "Agendamento de demonstração", status: "aguardando_confirmacao" },
  { id: "a4", pacienteId: null, pacienteNome: "Nova paciente (sem cadastro)", contato: "(11) 99999-2001", data: dateOffset(9), horario: "11:00", duracao: 50, atendimento: "particular", tipoConsulta: "primeira_consulta", local: "consultorio", observacao: "Agendamento de demonstração", status: "aguardando_confirmacao" },
  { id: "a5", pacienteId: RAFAEL, pacienteNome: "Rafael Almeida", contato: "(11) 99999-1002", data: dateOffset(-6), horario: "14:00", duracao: 50, atendimento: "particular", tipoConsulta: "consulta_de_retorno", local: "consultorio", observacao: "Agendamento de demonstração", status: "concluida" },
  { id: "a6", pacienteId: MARIANA, pacienteNome: "Mariana Costa", contato: "(11) 99999-1001", data: dateOffset(-3), horario: "09:00", duracao: 50, atendimento: "particular", tipoConsulta: "avaliacao_nutricional", local: "consultorio", observacao: "Agendamento de demonstração", status: "concluida" },
  { id: "a7", pacienteId: BEATRIZ, pacienteNome: "Beatriz Oliveira", contato: "(11) 99999-1003", data: dateOffset(-1), horario: "11:00", duracao: 50, atendimento: "particular", tipoConsulta: "primeira_consulta", local: "consultorio", observacao: "Agendamento de demonstração", status: "falta" },
  { id: "a8", pacienteId: MARIANA, pacienteNome: "Mariana Costa", contato: "(11) 99999-1001", data: dateOffset(-8), horario: "10:30", duracao: 50, atendimento: "particular", tipoConsulta: "consulta_de_retorno", local: "consultorio", observacao: "Agendamento de demonstração", status: "cancelada" },
];

type LancamentoFake = {
  id: string;
  tipo: string;
  descricao: string;
  valor: Prisma.Decimal;
  data: Date;
  dataVencimento: Date;
  categoria: string;
  formaPagamento: string | null;
  status: string;
  pacienteNome: string | null;
  pacienteId: string | null;
  agendamentoId: string | null;
  paciente: { nome: string } | null;
};

const lancamentos: LancamentoFake[] = [
  { id: "f1", tipo: "receita", descricao: "Consulta — Mariana Costa", valor: decimal(180), data: dateOffset(-12), dataVencimento: dateOffset(-12), categoria: "Consultas", formaPagamento: "pix", status: "pago", pacienteNome: "Mariana Costa", pacienteId: MARIANA, agendamentoId: "a1", paciente: { nome: "Mariana Costa" } },
  { id: "f2", tipo: "receita", descricao: "Consulta de retorno — Rafael Almeida", valor: decimal(100), data: dateOffset(0), dataVencimento: dateOffset(5), categoria: "Consultas", formaPagamento: "cartao_credito", status: "pendente", pacienteNome: "Rafael Almeida", pacienteId: RAFAEL, agendamentoId: null, paciente: { nome: "Rafael Almeida" } },
  { id: "f3", tipo: "receita", descricao: "Consulta — Beatriz Oliveira", valor: decimal(150), data: dateOffset(-20), dataVencimento: dateOffset(-10), categoria: "Consultas", formaPagamento: "dinheiro", status: "pendente", pacienteNome: "Beatriz Oliveira", pacienteId: BEATRIZ, agendamentoId: null, paciente: { nome: "Beatriz Oliveira" } },
  { id: "f4", tipo: "despesa", descricao: "Aluguel do consultório", valor: decimal(1200), data: dateOffset(-5), dataVencimento: dateOffset(-5), categoria: "Consultório", formaPagamento: "pix", status: "pago", pacienteNome: null, pacienteId: null, agendamentoId: null, paciente: null },
  { id: "f5", tipo: "despesa", descricao: "Internet do consultório", valor: decimal(120), data: dateOffset(0), dataVencimento: dateOffset(3), categoria: "Consultório", formaPagamento: "cartao_debito", status: "pendente", pacienteNome: null, pacienteId: null, agendamentoId: null, paciente: null },
  { id: "f6", tipo: "receita", descricao: "Consulta de retorno — Rafael Almeida", valor: decimal(150), data: dateOffset(-6), dataVencimento: dateOffset(-6), categoria: "Consultas", formaPagamento: "pix", status: "pago", pacienteNome: "Rafael Almeida", pacienteId: RAFAEL, agendamentoId: "a5", paciente: { nome: "Rafael Almeida" } },
  { id: "f7", tipo: "receita", descricao: "Avaliação nutricional — Mariana Costa", valor: decimal(180), data: dateOffset(-3), dataVencimento: dateOffset(-3), categoria: "Consultas", formaPagamento: "pix", status: "pago", pacienteNome: "Mariana Costa", pacienteId: MARIANA, agendamentoId: "a5", paciente: { nome: "Mariana Costa" } },
];

const toTime = (value: unknown): number =>
  value instanceof Date ? value.getTime() : new Date(value as string).getTime();

function filtraAgendamentos(
  where: Prisma.AgendamentoWhereInput | undefined,
): AgendamentoFake[] {
  let rows = agendamentos.filter((row) => {
    if (where?.nutricionistaId && where.nutricionistaId !== OWNER_ID) return false;
    const status = where?.status;
    if (typeof status === "string" && row.status !== status) return false;
    if (typeof status === "object") {
      if (
        status.in &&
        Array.isArray(status.in) &&
        !status.in.includes(row.status as StatusAgendamento)
      ) {
        return false;
      }
      if (status.not && row.status === status.not) return false;
    }
    const pacienteId = where?.pacienteId;
    if (
      pacienteId !== null &&
      typeof pacienteId === "object" &&
      pacienteId.not === null &&
      row.pacienteId === null
    ) {
      return false;
    }
    const data = where?.data;
    if (data && typeof data === "object" && !(data instanceof Date)) {
      if (data.gte && toTime(row.data) < toTime(data.gte)) return false;
      if (data.lte && toTime(row.data) > toTime(data.lte)) return false;
      if (data.lt && toTime(row.data) >= toTime(data.lt)) return false;
    }
    return true;
  });
  rows = [...rows].sort(
    (a, b) => toTime(a.data) - toTime(b.data) || a.horario.localeCompare(b.horario),
  );
  return rows;
}

function buildService() {
  const db = {
    agendamento: {
      findMany: async (args: Prisma.AgendamentoFindManyArgs) => {
        let rows = filtraAgendamentos(args.where);
        if (args.distinct?.includes("pacienteId")) {
          const vistos = new Set<string>();
          rows = rows.filter((row) => {
            if (row.pacienteId === null || vistos.has(row.pacienteId)) return false;
            vistos.add(row.pacienteId);
            return true;
          });
        }
        return rows;
      },
    },
    paciente: {
      findMany: async () => pacientes.filter((p) => p.arquivadoEm === null),
    },
    lancamentoFinanceiro: {
      findMany: async (args: Prisma.LancamentoFinanceiroFindManyArgs) => {
        const where = args.where ?? {};
        return lancamentos.filter((row) => {
          const data = where.data;
          if (data && typeof data === "object" && !(data instanceof Date)) {
            if (data.gte && toTime(row.data) < toTime(data.gte)) return false;
            if (data.lte && toTime(row.data) > toTime(data.lte)) return false;
          }
          return true;
        });
      },
    },
    configuracaoNutricionista: {
      findUnique: async () => ({
        formulaPadrao: "mifflin",
        fatoresAtividade: { ...DEFAULT_SETTINGS.fatoresAtividade },
        timezone: "America/Sao_Paulo",
        valorConsultaBase: decimal(150),
        valorRetornoBase: decimal(100),
        valorRetornoUsaBase: false,
        horaInicioExpediente: "08:00",
        horaFimExpediente: "18:00",
        diasAtendimento: [1, 2, 3, 4, 5],
        duracaoConsultaPadraoMin: 45,
        intervaloEntreConsultasMin: 10,
        formasPagamento: ["pix", "dinheiro", "cartao_credito", "cartao_debito"],
        primeiroDiaSemana: "segunda",
        lembretes: null,
        intervaloRetornoPadraoDias: 30,
        avisoCancelamentoHoras: 24,
        antecedenciaMarcacaoPacienteHoras: 2,
        horizonteMarcacaoPacienteDias: 60,
      }),
    },
    medicao: {
      // Não usado pelo overview; só completa o `Db` do reportRepository.
      findMany: async () => [],
    },
    despesaRecorrente: {
      // Não usado pelo overview; só completa o `Db` do financeRepository.
      findMany: async () => [],
    },
  } as unknown as Pick<
    PrismaClient,
    | "agendamento"
    | "paciente"
    | "medicao"
    | "lancamentoFinanceiro"
    | "despesaRecorrente"
    | "configuracaoNutricionista"
  >;

  return createReportService({
    sessions: {
      findSessionOwner: async () => OWNER_ID,
    } as unknown as SessionRepository,
    appointments: createAppointmentRepository(db),
    lancamentos: createFinanceRepository(db),
    settings: createNutritionistSettingsRepository(db),
    reports: createReportRepository(db),
    patients: {} as unknown as PatientRepository,
  });
}

function mesCorrente(): { inicio: string; fim: string } {
  const hoje = new Date();
  const inicio = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const ultimoDia = new Date(
    Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return { inicio, fim: `${inicio.slice(0, 7)}-${String(ultimoDia).padStart(2, "0")}` };
}

describe("overview com dados do seed (regressão)", () => {
  it("a resposta do overview passa no schema da tela", async () => {
    const { inicio, fim } = mesCorrente();

    const service = buildService();
    const result = await service.overview(SESSION_ID, inicio, fim);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const parsed = relatorioOverviewResponseSchema.safeParse({ relatorio: result.data });
    if (!parsed.success) {
      // eslint-disable-next-line no-console
      console.log(JSON.stringify(parsed.error.flatten(), null, 2));
    }
    expect(parsed.success).toBe(true);
  });

  it("consulta concluída com data futura não quebra a validação da resposta", async () => {
    const { inicio, fim } = mesCorrente();

    // Consulta concluída datada no futuro (ex.: concluída por engano na
    // agenda): a última concluída do paciente fica depois de hoje.
    agendamentos.push({
      id: "a9",
      pacienteId: RAFAEL,
      pacienteNome: "Rafael Almeida",
      contato: "(11) 99999-1002",
      data: dateOffset(3),
      horario: "09:00",
      duracao: 50,
      atendimento: "particular",
      tipoConsulta: "consulta_de_retorno",
      local: "consultorio",
      observacao: "Agendamento de demonstração",
      status: "concluida",
    });

    const service = buildService();
    const result = await service.overview(SESSION_ID, inicio, fim);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const parsed = relatorioOverviewResponseSchema.safeParse({ relatorio: result.data });
    if (!parsed.success) {
      // eslint-disable-next-line no-console
      console.log(JSON.stringify(parsed.error.flatten(), null, 2));
    }
    expect(parsed.success).toBe(true);
  });
});
