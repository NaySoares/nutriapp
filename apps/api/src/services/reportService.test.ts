import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ACTIVITY_FACTORS,
  DEFAULT_SETTINGS,
  hojeNoFuso,
} from "@salgaapp/shared";
import type {
  AppointmentRecord,
  DespesaRecorrenteRecord,
  LancamentoFinanceiroRecord,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { FinanceRepository } from "../repositories/financeRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import type {
  PatientActivity,
  ReportRepository,
} from "../repositories/reportRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { PatientRecord } from "@salgaapp/shared";
import type { Prisma } from "@prisma/client";
import { createReportService } from "./reportService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";
const INICIO = "2026-12-01";
const FIM = "2026-12-31";

/** Data AAAA-MM-DD `dias` antes de hoje (fuso do consultório). */
function diasAtras(dias: number): string {
  const hoje = new Date(`${hojeNoFuso("America/Sao_Paulo")}T00:00:00.000Z`);
  hoje.setUTCDate(hoje.getUTCDate() - dias);
  return hoje.toISOString().slice(0, 10);
}

/** Data AAAA-MM-DD `dias` depois de hoje (fuso do consultório). */
function diasDepois(dias: number): string {
  const hoje = new Date(`${hojeNoFuso("America/Sao_Paulo")}T00:00:00.000Z`);
  hoje.setUTCDate(hoje.getUTCDate() + dias);
  return hoje.toISOString().slice(0, 10);
}

function appointmentRecord(
  overrides: Partial<AppointmentRecord> = {},
): AppointmentRecord {
  return {
    id: "appointment-id",
    nutricionistaId: OWNER_ID,
    pacienteId: "patient-1",
    pacienteNome: "Maria Silva",
    data: "2026-12-10",
    horario: "09:00",
    duracao: 60,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "concluida",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function lancamentoRecord(
  overrides: Partial<LancamentoFinanceiroRecord> = {},
): LancamentoFinanceiroRecord {
  return {
    id: "lancamento-id",
    nutricionistaId: OWNER_ID,
    tipo: "receita",
    descricao: "Consulta",
    valor: 220,
    data: "2026-12-05",
    dataVencimento: "2026-12-05",
    categoria: "Consulta",
    formaPagamento: "pix",
    status: "pago",
    pacienteId: "patient-1",
    pacienteNome: "Maria Silva",
    agendamentoId: "appointment-1",
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
    criadoEm: new Date("2026-12-05T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-05T10:00:00.000Z"),
    ...overrides,
  };
}

function sessionsMock(ownerId: string | null): SessionRepository {
  return {
    createSession: async () => ({ id: SESSION_ID, nutricionistaId: OWNER_ID }),
    findValidSession: async () => null,
    findSessionOwner: async () => ownerId,
    rotateSession: async () => 1,
    revokeSession: async () => 1,
    revokeSessions: async () => 1,
  };
}

function appointmentsMock(
  items: AppointmentRecord[],
): AppointmentRepository {
  return {
    createAppointment: async () => appointmentRecord(),
    listAppointments: async () => items,
    findAppointment: async () => appointmentRecord(),
    updateAppointment: async () => appointmentRecord(),
    deleteAppointment: async () => true,
    cancelUpcomingByPatient: async () => 0,
    findConflicts: async () => [],
    findUpcomingByPatient: async () => null,
    findSummaryByPatientIds: async () => new Map(),
  };
}

function recorrenciaRecord(
  overrides: Partial<DespesaRecorrenteRecord> = {},
): DespesaRecorrenteRecord {
  return {
    id: "recorrencia-id",
    nutricionistaId: OWNER_ID,
    descricao: "Aluguel",
    valor: 1500,
    categoria: "Aluguel",
    formaPagamento: "pix",
    diaVencimento: 10,
    ativa: true,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function lancamentosMock(
  items: LancamentoFinanceiroRecord[],
  listSpy?: ReturnType<typeof vi.fn>,
): FinanceRepository {
  return {
    listLancamentos: listSpy ?? (async () => items),
    createLancamento: async () => lancamentoRecord(),
    findLancamento: async () => lancamentoRecord(),
    findLancamentoByAgendamento: async () => null,
    updateLancamento: async () => lancamentoRecord(),
    deleteLancamento: async () => true,
    listRecorrencias: async () => [],
    createRecorrencia: async () => recorrenciaRecord(),
    findRecorrencia: async () => recorrenciaRecord(),
    updateRecorrencia: async () => recorrenciaRecord(),
    deleteRecorrencia: async () => true,
    garantirLancamentoRecorrente: async () => lancamentoRecord(),
    garantirCodigoVerificadorRecibo: async () => lancamentoRecord(),
    findReciboPorCodigoVerificador: async () => null,
  };
}

function settingsMock(
  overrides: Partial<typeof DEFAULT_SETTINGS> = {},
): SettingsRepository {
  return {
    findNutritionistSettings: async () => ({
      formulaPadrao: "mifflin",
      fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
      timezone: "America/Sao_Paulo",
    }),
    findSettings: async () => ({ ...DEFAULT_SETTINGS, ...overrides }),
    updateSettings: async () => ({ ...DEFAULT_SETTINGS, ...overrides }),
  };
}

function reportsMock(
  overrides: Partial<ReportRepository> = {},
): ReportRepository {
  return {
    findCompletedPatientIdsBefore: async () => new Set<string>(),
    listActivePatients: async () => [],
    findPatientActivity: async () => new Map<string, PatientActivity>(),
    findMeasurementsInPeriod: async () => [],
    findLatestImcByPatient: async () => [],
    ...overrides,
  };
}

function patientRecord(
  overrides: Partial<PatientRecord> = {},
): PatientRecord {
  return {
    id: "patient-1",
    cpf: null,
    nutricionistaId: OWNER_ID,
    nome: "Maria Silva",
    dataNascimento: "15/03/1990",
    sexo: "F",
    contato: "maria@example.com",
    email: "maria@example.com",
    telefone: null,
    metaPesoKg: null,
    metaPesoData: null,
    arquivadoEm: null,
    status: "ativo",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function patientsMock(
  patient: PatientRecord | null = patientRecord(),
): PatientRepository {
  return {
    findPatientOwner: async () => null,
    createPatient: async () => patientRecord(),
    findPatient: async () => patient,
    updatePatient: async () => patientRecord(),
    archivePatient: async () => true,
    restorePatient: async () => patientRecord(),
    listPatients: async () => ({
      items: patient ? [patient] : [],
      total: patient ? 1 : 0,
      page: 1,
      pageSize: 100,
    }),
  };
}

/** Linha de medição como devolvida pelo Prisma (Decimal com toNumber). */
type MeasurementRowOverrides = Partial<{
  pacienteId: string;
  data: Date;
  pesoKg: Prisma.Decimal;
  alturaCm: Prisma.Decimal;
  imc: Prisma.Decimal;
  tmbKcal: Prisma.Decimal;
  getKcal: Prisma.Decimal;
  circunferencias: Prisma.JsonValue | null;
  rcq: Prisma.Decimal | null;
  percentualGordura: Prisma.Decimal | null;
  massaMagraKg: Prisma.Decimal | null;
  massaGordaKg: Prisma.Decimal | null;
  formulaGordura: string;
  aguaCorporalPct: Prisma.Decimal | null;
  gorduraVisceral: Prisma.Decimal | null;
  massaMuscularKg: Prisma.Decimal | null;
}>;

function measurementRow(
  overrides: MeasurementRowOverrides = {},
): {
  pacienteId: string;
  data: Date;
  pesoKg: Prisma.Decimal;
  alturaCm: Prisma.Decimal;
  imc: Prisma.Decimal;
  tmbKcal: Prisma.Decimal;
  getKcal: Prisma.Decimal;
  circunferencias: Prisma.JsonValue | null;
  rcq: Prisma.Decimal | null;
  percentualGordura: Prisma.Decimal | null;
  massaMagraKg: Prisma.Decimal | null;
  massaGordaKg: Prisma.Decimal | null;
  formulaGordura: string;
  aguaCorporalPct: Prisma.Decimal | null;
  gorduraVisceral: Prisma.Decimal | null;
  massaMuscularKg: Prisma.Decimal | null;
} {
  const decimal = (value: number) =>
    ({ toNumber: () => value }) as unknown as Prisma.Decimal;
  return {
    pacienteId: "patient-1",
    data: new Date("2026-12-05T00:00:00.000Z"),
    pesoKg: decimal(80),
    alturaCm: decimal(170),
    imc: decimal(27.7),
    tmbKcal: decimal(1500),
    getKcal: decimal(1800),
    circunferencias: { cintura: 78, quadril: 102 },
    rcq: decimal(0.765),
    percentualGordura: decimal(18.4),
    massaMagraKg: decimal(65.3),
    massaGordaKg: decimal(14.7),
    formulaGordura: "jackson_pollock_4",
    aguaCorporalPct: null,
    gorduraVisceral: null,
    massaMuscularKg: null,
    ...overrides,
  };
}

const appointmentsFixture = [
  appointmentRecord({
    id: "a1",
    pacienteId: "patient-1",
    data: "2026-12-03",
    duracao: 60,
    tipoConsulta: "primeira_consulta",
    status: "concluida",
  }),
  appointmentRecord({
    id: "a2",
    pacienteId: "patient-2",
    pacienteNome: "João Santos",
    data: "2026-12-10",
    duracao: 45,
    tipoConsulta: "consulta_de_retorno",
    status: "concluida",
  }),
  appointmentRecord({
    id: "a3",
    pacienteId: "patient-3",
    pacienteNome: "Ana Souza",
    data: "2026-12-15",
    duracao: 60,
    tipoConsulta: "primeira_consulta",
    status: "falta",
  }),
  appointmentRecord({
    id: "a4",
    pacienteId: "patient-1",
    data: "2026-12-20",
    duracao: 60,
    tipoConsulta: "acompanhamento",
    status: "cancelada",
  }),
  appointmentRecord({
    id: "a5",
    pacienteId: "patient-2",
    pacienteNome: "João Santos",
    data: "2026-12-22",
    duracao: 45,
    tipoConsulta: "acompanhamento",
    status: "confirmada",
  }),
];

const entriesFixture = [
  lancamentoRecord({
    id: "e1",
    valor: 220,
    data: "2026-12-03",
    formaPagamento: "pix",
    status: "pago",
    agendamentoId: "a1",
  }),
  lancamentoRecord({
    id: "e2",
    valor: 150,
    data: "2026-12-10",
    formaPagamento: "dinheiro",
    status: "pago",
    pacienteId: "patient-2",
    pacienteNome: "João Santos",
    agendamentoId: "a2",
  }),
  lancamentoRecord({
    id: "e3",
    valor: 200,
    data: "2026-12-15",
    formaPagamento: "pix",
    status: "pendente",
    agendamentoId: null,
  }),
  lancamentoRecord({
    id: "e4",
    valor: 100,
    data: "2026-12-01",
    formaPagamento: null,
    status: "vencido",
    agendamentoId: null,
  }),
  lancamentoRecord({
    id: "e5",
    tipo: "despesa",
    descricao: "Aluguel",
    valor: 120,
    data: "2026-12-05",
    categoria: "Aluguel",
    formaPagamento: "pix",
    status: "pago",
    pacienteId: null,
    pacienteNome: null,
    agendamentoId: null,
  }),
];

describe("reportService.overview", () => {
  it("retorna UNAUTHORIZED sem sessão válida", async () => {
    const service = createReportService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports: reportsMock(),
      patients: patientsMock(),
    });

    const result = await service.overview(SESSION_ID, INICIO, FIM);
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("agrega consultório e financeiro do período", async () => {
    const service = createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(appointmentsFixture),
      lancamentos: lancamentosMock(entriesFixture),
      settings: settingsMock(),
      reports: reportsMock(),
      patients: patientsMock(),
    });

    const result = await service.overview(SESSION_ID, INICIO, FIM);
    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.inicio).toBe(INICIO);
    expect(result.data.fim).toBe(FIM);
    // Consultório: 2 concluídas (1 retorno), 1 falta, 1 cancelamento.
    expect(result.data.consultorio).toEqual({
      consultasRealizadas: 2,
      novosPacientes: 2,
      retornos: 1,
      taxaRetorno: 50,
      // Dezembro/2026 tem 23 dias úteis (seg–sex) × 600 min = 13800 min;
      // ocupados: 60+45+60+45 = 210 min (cancelada não ocupa).
      taxaOcupacao: 1.5,
      // 2 realizadas ÷ 4 agendadas não canceladas.
      taxaComparecimento: 50,
      faltas: 1,
      cancelamentos: 1,
    });
    // Financeiro: receitas pagas 220 + 150.
    expect(result.data.receitaPorMes).toEqual([
      { mes: "2026-12", receita: 370 },
    ]);
    expect(result.data.financeiro).toEqual({
      receitaPaga: 370,
      receitaPorFormaPagamento: [
        { formaPagamento: "pix", total: 220 },
        { formaPagamento: "dinheiro", total: 150 },
      ],
      // Receitas de consultas pagas (220 + 150) ÷ 2 consultas realizadas.
      ticketMedioConsulta: 185,
      aReceber: 300,
      aReceberQuantidade: 2,
      vencido: 100,
      vencidoQuantidade: 1,
    });
    expect(result.data.pacientesEmRisco).toEqual([]);
  });

  it("não conta como novo o paciente com consulta concluída antes do período", async () => {
    const service = createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(appointmentsFixture),
      lancamentos: lancamentosMock(entriesFixture),
      settings: settingsMock(),
      reports: reportsMock({
        findCompletedPatientIdsBefore: async () =>
          new Set(["patient-1"]),
      }),
      patients: patientsMock(),
    });

    const result = await service.overview(SESSION_ID, INICIO, FIM);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.consultorio.novosPacientes).toBe(1);
  });

  it("retorna taxas nulas sem base para o cálculo", async () => {
    const service = createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports: reportsMock(),
      patients: patientsMock(),
    });

    const result = await service.overview(SESSION_ID, INICIO, FIM);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.consultorio.taxaRetorno).toBeNull();
    expect(result.data.consultorio.taxaComparecimento).toBeNull();
    expect(result.data.financeiro.ticketMedioConsulta).toBeNull();
  });

  it("busca os lançamentos pelo intervalo do período", async () => {
    const listSpy = vi.fn(async () => entriesFixture);
    const service = createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(appointmentsFixture),
      lancamentos: lancamentosMock(entriesFixture, listSpy),
      settings: settingsMock(),
      reports: reportsMock(),
      patients: patientsMock(),
    });

    await service.overview(SESSION_ID, INICIO, FIM);
    expect(listSpy).toHaveBeenCalledWith(
      OWNER_ID,
      { inicio: INICIO, fim: FIM },
      expect.any(String),
    );
  });

  it("lista pacientes em risco pelo intervalo de retorno das configurações", async () => {
    const activity = new Map<string, PatientActivity>([
      [
        "patient-1",
        {
          pacienteId: "patient-1",
          ultimaConcluida: diasAtras(40),
          proximoAgendamento: null,
        },
      ],
      [
        "patient-2",
        {
          pacienteId: "patient-2",
          ultimaConcluida: diasAtras(10),
          proximoAgendamento: diasDepois(5),
        },
      ],
      [
        "patient-3",
        {
          pacienteId: "patient-3",
          ultimaConcluida: null,
          proximoAgendamento: null,
        },
      ],
      [
        "patient-4",
        {
          pacienteId: "patient-4",
          ultimaConcluida: diasAtras(40),
          proximoAgendamento: diasDepois(1),
        },
      ],
    ]);
    const service = createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      // Intervalo padrão de retorno: 30 dias.
      settings: settingsMock({ intervaloRetornoPadraoDias: 30 }),
      reports: reportsMock({
        listActivePatients: async () => [
          { id: "patient-1", nome: "Maria Silva", contato: "maria@example.com" },
          { id: "patient-2", nome: "João Santos", contato: "joao@example.com" },
          { id: "patient-3", nome: "Ana Souza", contato: "ana@example.com" },
          { id: "patient-4", nome: "Carlos Lima", contato: "carlos@example.com" },
        ],
        findPatientActivity: async () => activity,
      }),
      patients: patientsMock(),
    });

    const result = await service.overview(SESSION_ID, INICIO, FIM);
    expect(result.success).toBe(true);
    if (!result.success) return;

    // Em risco: Ana (nunca atendida) e Maria (última há 40 dias, sem retorno).
    // João tem retorno agendado; Carlos também, mesmo com a última há 40 dias.
    expect(result.data.pacientesEmRisco).toEqual([
      {
        id: "patient-3",
        nome: "Ana Souza",
        contato: "ana@example.com",
        ultimaConsulta: null,
        diasSemConsulta: null,
        motivo: "nunca_atendido",
      },
      {
        id: "patient-1",
        nome: "Maria Silva",
        contato: "maria@example.com",
        ultimaConsulta: diasAtras(40),
        diasSemConsulta: 40,
        motivo: "sem_retorno",
      },
    ]);
  });
});

describe("reportService.clinicalEvolution", () => {
  it("retorna UNAUTHORIZED sem sessão", async () => {
    const service = createReportService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports: reportsMock(),
      patients: patientsMock(),
    });

    const result = await service.clinicalEvolution(SESSION_ID, INICIO, FIM);
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("retorna zeros e null sem medições no período", async () => {
    const service = createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports: reportsMock(),
      patients: patientsMock(),
    });

    const result = await service.clinicalEvolution(SESSION_ID, INICIO, FIM);
    expect(result).toEqual({
      success: true,
      data: {
        inicio: INICIO,
        fim: FIM,
        pacientesComMedicoes: 0,
        pacientesComEvolucao: 0,
        variacaoMediaPesoKg: null,
        variacaoMediaImc: null,
      },
    });
  });

  it("agrega a variação média entre a primeira e a última medição", async () => {
    const service = createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports: reportsMock({
        findMeasurementsInPeriod: async () => [
          measurementRow({
            pacienteId: "patient-1",
            data: new Date("2026-12-05T00:00:00.000Z"),
          }),
          measurementRow({
            pacienteId: "patient-1",
            data: new Date("2026-12-20T00:00:00.000Z"),
            pesoKg: { toNumber: () => 78.5 } as unknown as Prisma.Decimal,
            imc: { toNumber: () => 27.2 } as unknown as Prisma.Decimal,
          }),
          measurementRow({
            pacienteId: "patient-2",
            data: new Date("2026-12-10T00:00:00.000Z"),
          }),
        ],
      }),
      patients: patientsMock(),
    });

    const result = await service.clinicalEvolution(SESSION_ID, INICIO, FIM);
    expect(result).toEqual({
      success: true,
      data: {
        inicio: INICIO,
        fim: FIM,
        pacientesComMedicoes: 2,
        pacientesComEvolucao: 1,
        variacaoMediaPesoKg: -1.5,
        variacaoMediaImc: -0.5,
      },
    });
  });
});

describe("reportService.patientReport", () => {
  it("retorna UNAUTHORIZED sem sessão", async () => {
    const service = createReportService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports: reportsMock(),
      patients: patientsMock(),
    });

    const result = await service.patientReport(
      SESSION_ID,
      "patient-1",
      INICIO,
      FIM,
    );
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("retorna PATIENT_NOT_FOUND para paciente de outro nutricionista", async () => {
    const service = createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports: reportsMock(),
      patients: patientsMock(null),
    });

    const result = await service.patientReport(
      SESSION_ID,
      "patient-1",
      INICIO,
      FIM,
    );
    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("devolve dados, consultas do período e medições do paciente", async () => {
    const service = createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(appointmentsFixture),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports: reportsMock({
        findMeasurementsInPeriod: async () => [
          measurementRow({
            data: new Date("2026-12-05T00:00:00.000Z"),
          }),
        ],
      }),
      patients: patientsMock(),
    });

    const result = await service.patientReport(
      SESSION_ID,
      "patient-1",
      INICIO,
      FIM,
    );
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.inicio).toBe(INICIO);
    expect(result.data.fim).toBe(FIM);
    expect(result.data.paciente).toEqual({
      id: "patient-1",
      nome: "Maria Silva",
      dataNascimento: "15/03/1990",
      sexo: "F",
      contato: "maria@example.com",
      email: "maria@example.com",
      telefone: null,
    });
    // Só as consultas do paciente (a1 concluída e a4 cancelada, ambas de patient-1).
    expect(result.data.consultas.map((item) => item.data)).toEqual([
      "2026-12-03",
      "2026-12-20",
    ]);
    expect(result.data.medicoes).toEqual([
      {
        data: "2026-12-05",
        pesoKg: 80,
        alturaCm: 170,
        imc: 27.7,
        tmbKcal: 1500,
        getKcal: 1800,
        circunferencias: { cintura: 78, quadril: 102 },
        rcq: 0.765,
        percentualGordura: 18.4,
        massaMagraKg: 65.3,
        massaGordaKg: 14.7,
        formulaGordura: "jackson_pollock_4",
        aguaCorporalPct: null,
        gorduraVisceral: null,
        massaMuscularKg: null,
      },
    ]);
  });
});

describe("reportService.clinicalProfile", () => {
  const serviceCom = (reports: ReportRepository) =>
    createReportService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports,
      patients: patientsMock(),
    });

  it("retorna UNAUTHORIZED sem sessão", async () => {
    const service = createReportService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock([]),
      lancamentos: lancamentosMock([]),
      settings: settingsMock(),
      reports: reportsMock(),
      patients: patientsMock(),
    });

    const result = await service.clinicalProfile(SESSION_ID);
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("distribui o último IMC por faixa e conta quem não tem medição", async () => {
    const service = serviceCom(
      reportsMock({
        listActivePatients: async () => [
          { id: "patient-1", nome: "Maria Silva", contato: "maria@example.com" },
          { id: "patient-2", nome: "João Santos", contato: "joao@example.com" },
          { id: "patient-3", nome: "Ana Lima", contato: "ana@example.com" },
          { id: "patient-4", nome: "Pedro Rocha", contato: "pedro@example.com" },
          { id: "patient-5", nome: "Lia Prado", contato: "lia@example.com" },
        ],
        findLatestImcByPatient: async () => [
          { pacienteId: "patient-1", imc: 17.5 },
          { pacienteId: "patient-2", imc: 22.0 },
          { pacienteId: "patient-3", imc: 27.5 },
          { pacienteId: "patient-4", imc: 31.0 },
        ],
      }),
    );

    const result = await service.clinicalProfile(SESSION_ID);
    expect(result).toEqual({
      success: true,
      data: {
        totalPacientes: 5,
        comMedicao: 4,
        semMedicao: 1,
        baixoPeso: 1,
        eutrofico: 1,
        sobrepeso: 1,
        obesidade: 1,
      },
    });
  });

  it("classifica nas bordas da OMS (18,5 / 25 / 30)", async () => {
    const service = serviceCom(
      reportsMock({
        listActivePatients: async () => [
          { id: "patient-1", nome: "A", contato: "a@example.com" },
          { id: "patient-2", nome: "B", contato: "b@example.com" },
          { id: "patient-3", nome: "C", contato: "c@example.com" },
        ],
        findLatestImcByPatient: async () => [
          { pacienteId: "patient-1", imc: 18.5 },
          { pacienteId: "patient-2", imc: 25 },
          { pacienteId: "patient-3", imc: 30 },
        ],
      }),
    );

    const result = await service.clinicalProfile(SESSION_ID);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({
      totalPacientes: 3,
      comMedicao: 3,
      semMedicao: 0,
      baixoPeso: 0,
      eutrofico: 1,
      sobrepeso: 1,
      obesidade: 1,
    });
  });

  it("sem pacientes ativos, tudo zero", async () => {
    const service = serviceCom(reportsMock());

    const result = await service.clinicalProfile(SESSION_ID);
    expect(result).toEqual({
      success: true,
      data: {
        totalPacientes: 0,
        comMedicao: 0,
        semMedicao: 0,
        baixoPeso: 0,
        eutrofico: 0,
        sobrepeso: 0,
        obesidade: 0,
      },
    });
  });
});
