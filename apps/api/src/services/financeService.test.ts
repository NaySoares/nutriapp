import { describe, expect, it } from "vitest";
import {
  DEFAULT_ACTIVITY_FACTORS,
  DEFAULT_SETTINGS,
} from "@salgaapp/shared";
import type {
  LancamentoFinanceiroCreate,
  LancamentoFinanceiroRecord,
  LancamentoFinanceiroUpdate,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { FinanceRepository } from "../repositories/financeRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import { createFinanceService } from "./financeService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";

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
    pacienteId: "patient-id",
    pacienteNome: "Maria Silva",
    agendamentoId: null,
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

function lancamentosMock(
  overrides: Partial<FinanceRepository> = {},
): FinanceRepository {
  return {
    listLancamentos: async () => [lancamentoRecord()],
    createLancamento: async () => lancamentoRecord(),
    findLancamento: async () => lancamentoRecord(),
    findLancamentoByAgendamento: async () => null,
    updateLancamento: async () => lancamentoRecord(),
    deleteLancamento: async () => true,
    ...overrides,
  };
}

function patientsMock(
  overrides: Partial<PatientRepository> = {},
): PatientRepository {
  return {
    findPatientOwner: async () => ({
      id: "patient-id",
      nome: "Maria Silva",
      contato: "maria@example.com",
      dataNascimento: "1990-05-20",
      sexo: "F",
      status: "ativo",
    }),
    createPatient: async () => {
      throw new Error("não usado neste teste");
    },
    listPatients: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
    findPatient: async () => null,
    updatePatient: async () => {
      throw new Error("não usado neste teste");
    },
    archivePatient: async () => true,
    ...overrides,
  };
}

function settingsMock(
  overrides: Partial<SettingsRepository> = {},
): SettingsRepository {
  return {
    findNutritionistSettings: async () => ({
      formulaPadrao: "mifflin",
      fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
      timezone: "America/Sao_Paulo",
    }),
    findSettings: async () => ({ ...DEFAULT_SETTINGS }),
    updateSettings: async () => ({ ...DEFAULT_SETTINGS }),
    ...overrides,
  };
}

function createInput(
  overrides: Partial<LancamentoFinanceiroCreate> = {},
): LancamentoFinanceiroCreate {
  return {
    tipo: "receita",
    descricao: "Consulta",
    valor: 220,
    data: "2026-12-05",
    categoria: "Consulta",
    formaPagamento: "pix",
    ...overrides,
  };
}

function serviceWith(overrides: {
  sessions?: SessionRepository;
  lancamentos?: FinanceRepository;
  patients?: PatientRepository;
  settings?: SettingsRepository;
} = {}) {
  return createFinanceService({
    sessions: overrides.sessions ?? sessionsMock(OWNER_ID),
    lancamentos: overrides.lancamentos ?? lancamentosMock(),
    patients: overrides.patients ?? patientsMock(),
    settings: overrides.settings ?? settingsMock(),
  });
}

describe("financeService.list", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = serviceWith({ sessions: sessionsMock(null) });

    const result = await service.list(SESSION_ID, { mes: "2026-12" });

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve os lançamentos do nutricionista", async () => {
    const service = serviceWith();

    const result = await service.list(SESSION_ID, { mes: "2026-12" });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.descricao).toBe("Consulta");
  });
});

describe("financeService.create", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = serviceWith({ sessions: sessionsMock(null) });

    const result = await service.create(SESSION_ID, createInput());

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("usa a própria data como vencimento e nasce pendente quando não informados", async () => {
    const created: Array<unknown> = [];
    const service = serviceWith({
      lancamentos: lancamentosMock({
        createLancamento: async (_ownerId, data) => {
          created.push(data);
          return lancamentoRecord();
        },
      }),
      patients: patientsMock({
        findPatientOwner: async () => ({
          id: "patient-id",
          nome: "Maria Silva",
          contato: "maria@example.com",
          dataNascimento: "1990-05-20",
          sexo: "F",
          status: "ativo",
        }),
      }),
    });

    const result = await service.create(
      SESSION_ID,
      createInput({ pacienteId: "patient-id" }),
    );

    expect(result.success).toBe(true);
    const sent = created[0] as {
      dataVencimento: string;
      status: string;
      pacienteNome: string | null;
      agendamentoId: string | null;
    };
    expect(sent.dataVencimento).toBe("2026-12-05");
    expect(sent.status).toBe("pendente");
    expect(sent.pacienteNome).toBe("Maria Silva");
    expect(sent.agendamentoId).toBeNull();
  });

  it("responde PATIENT_NOT_FOUND quando o paciente não pertence ao nutricionista", async () => {
    const service = serviceWith({
      patients: patientsMock({ findPatientOwner: async () => null }),
    });

    const result = await service.create(
      SESSION_ID,
      createInput({ pacienteId: "123e4567-e89b-12d3-a456-426614174001" }),
    );

    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("cria despesa sem paciente e sem forma de pagamento", async () => {
    const service = serviceWith();

    const result = await service.create(
      SESSION_ID,
      createInput({
        tipo: "despesa",
        descricao: "Aluguel do consultório",
        valor: 1500,
        categoria: "Aluguel",
        formaPagamento: null,
        pacienteId: null,
      }),
    );

    expect(result.success).toBe(true);
  });
});

describe("financeService.update", () => {
  it("responde NOT_FOUND quando o lançamento não existe", async () => {
    const service = serviceWith({
      lancamentos: lancamentosMock({ findLancamento: async () => null }),
    });

    const update: LancamentoFinanceiroUpdate = { status: "pago" };
    const result = await service.update(SESSION_ID, "lancamento-id", update);

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("dá baixa marcando como pago", async () => {
    const updated: Array<unknown> = [];
    const service = serviceWith({
      lancamentos: lancamentosMock({
        findLancamento: async () =>
          lancamentoRecord({ status: "pendente" }),
        updateLancamento: async (_ownerId, _id, data) => {
          updated.push(data);
          return lancamentoRecord({ status: "pago" });
        },
      }),
    });

    const result = await service.update(SESSION_ID, "lancamento-id", {
      status: "pago",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.status).toBe("pago");
    expect(updated[0]).toMatchObject({ status: "pago" });
  });

  it("responde PATIENT_NOT_FOUND ao vincular paciente de outro nutricionista", async () => {
    const service = serviceWith({
      patients: patientsMock({ findPatientOwner: async () => null }),
    });

    const result = await service.update(SESSION_ID, "lancamento-id", {
      pacienteId: "123e4567-e89b-12d3-a456-426614174001",
    });

    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });
});

describe("financeService.remove", () => {
  it("responde NOT_FOUND quando nada foi apagado", async () => {
    const service = serviceWith({
      lancamentos: lancamentosMock({ deleteLancamento: async () => false }),
    });

    const result = await service.remove(SESSION_ID, "lancamento-id");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("apaga e responde sucesso", async () => {
    const service = serviceWith();

    const result = await service.remove(SESSION_ID, "lancamento-id");

    expect(result).toEqual({ success: true });
  });
});

describe("financeService.summary", () => {
  it("soma receitas e despesas pagas, saldo e a receber do mês", async () => {
    const rows = [
      lancamentoRecord({
        id: "1",
        tipo: "receita",
        valor: 220,
        status: "pago",
      }),
      lancamentoRecord({
        id: "2",
        tipo: "receita",
        valor: 150,
        status: "pendente",
        dataVencimento: "2026-12-20",
      }),
      lancamentoRecord({
        id: "3",
        tipo: "receita",
        valor: 100,
        status: "vencido",
        dataVencimento: "2026-12-01",
      }),
      lancamentoRecord({
        id: "4",
        tipo: "despesa",
        descricao: "Aluguel",
        valor: 120,
        status: "pago",
        categoria: "Aluguel",
      }),
      lancamentoRecord({
        id: "5",
        tipo: "despesa",
        descricao: "Software",
        valor: 50,
        status: "pendente",
        categoria: "Software",
      }),
    ];
    const service = serviceWith({
      lancamentos: lancamentosMock({ listLancamentos: async () => rows }),
    });

    const result = await service.summary(SESSION_ID, "2026-12");

    expect(result).toEqual({
      success: true,
      data: {
        mes: "2026-12",
        receitas: 220,
        despesas: 120,
        saldo: 100,
        aReceber: 250,
        aReceberQuantidade: 2,
        vencido: 100,
        vencidoQuantidade: 1,
      },
    });
  });

  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = serviceWith({ sessions: sessionsMock(null) });

    const result = await service.summary(SESSION_ID, "2026-12");

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});
