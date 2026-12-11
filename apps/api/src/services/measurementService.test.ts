import { describe, expect, it, vi } from "vitest";
import { DEFAULT_ACTIVITY_FACTORS } from "@salgaapp/shared";
import type { Prisma } from "@prisma/client";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { MeasurementRepository } from "../repositories/measurementRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { AppointmentRecord } from "@salgaapp/shared";
import type { MeasurementRecord } from "../types/measurement.js";
import { createMeasurementService } from "./measurementService.js";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "session-id";
const PATIENT_ID = "33333333-3333-4333-8333-333333333333";
const APPOINTMENT_ID = "55555555-5555-4555-8555-555555555555";
const OTHER_APPOINTMENT_ID = "66666666-6666-4555-8555-666666666666";

/** Decimal falso: só o toNumber é usado pelo serviço. */
const decimal = (value: number) =>
  ({ toNumber: () => value }) as unknown as Prisma.Decimal;

function sessionsMock(ownerId: string | null): SessionRepository {
  return {
    findSessionOwner: async (sessionId: string) =>
      sessionId === SESSION_ID ? ownerId : null,
    createSession: async () => ({ id: "session", nutricionistaId: OWNER_ID }),
    findSession: async () => null,
    revokeSession: async () => true,
    revokeOtherSessions: async () => 0,
  } as unknown as SessionRepository;
}

function patientsMock(): PatientRepository {
  return {
    findPatientOwner: async (nutritionistId: string, patientId: string) =>
      // O paciente pertence sempre a OWNER_ID; outro nutricionista não o vê.
      nutritionistId === OWNER_ID && patientId === PATIENT_ID
        ? { id: PATIENT_ID, dataNascimento: "1992-04-18", sexo: "F" as const }
        : null,
  } as unknown as PatientRepository;
}

function settingsMock(
  formula: "mifflin" | "harris_benedict" = "mifflin",
  withSettings = true,
): SettingsRepository {
  return {
    findNutritionistSettings: async () =>
      withSettings
        ? {
            formulaPadrao: formula,
            fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
            timezone: "America/Sao_Paulo",
          }
        : null,
  } as unknown as SettingsRepository;
}

function appointmentRecord(
  overrides: Partial<AppointmentRecord> = {},
): AppointmentRecord {
  return {
    id: APPOINTMENT_ID,
    nutricionistaId: OWNER_ID,
    pacienteId: PATIENT_ID,
    pacienteNome: "Maria Silva",
    data: "2026-12-08",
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

function appointmentsMock(): AppointmentRepository {
  return {
    findAppointment: async (_nutritionistId: string, appointmentId: string) => {
      if (appointmentId === APPOINTMENT_ID) return appointmentRecord();
      if (appointmentId === OTHER_APPOINTMENT_ID) {
        return appointmentRecord({
          id: OTHER_APPOINTMENT_ID,
          pacienteId: "44444444-4444-4333-8333-444444444444",
        });
      }
      return null;
    },
  } as unknown as AppointmentRepository;
}

/** Repositório de medições em memória. */
function measurementsMock(): MeasurementRepository & {
  rows: MeasurementRecord[];
} {
  const rows: MeasurementRecord[] = [];
  let counter = 0;

  const toRow = (
    patientId: string,
    data: Omit<Prisma.MedicaoUncheckedCreateInput, "pacienteId">,
  ): MeasurementRecord => {
    counter += 1;
    const num = (value: number | Prisma.Decimal | null | undefined) =>
      value === null || value === undefined
        ? null
        : decimal(typeof value === "number" ? value : value.toNumber());
    return {
      id: `77777777-7777-4777-8777-${String(counter).padStart(12, "0")}`,
      pacienteId: patientId,
      data: data.data as Date,
      pesoKg: decimal(data.pesoKg as number),
      alturaCm: decimal(data.alturaCm as number),
      circunferencias: (data.circunferencias as Prisma.JsonValue) ?? null,
      dobrasCutaneas: (data.dobrasCutaneas as Prisma.JsonValue) ?? null,
      nivelAtividade: data.nivelAtividade as string,
      tmbKcal: decimal(data.tmbKcal as number),
      getKcal: decimal(data.getKcal as number),
      imc: decimal(data.imc as number),
      rcq: num(data.rcq as number | null),
      percentualGordura: num(data.percentualGordura as number | null),
      massaMagraKg: num(data.massaMagraKg as number | null),
      massaGordaKg: num(data.massaGordaKg as number | null),
      formulaUsada: data.formulaUsada as string,
      fatorUsado: decimal(data.fatorUsado as number),
      formulaGordura:
        (data.formulaGordura as string | undefined) ?? "jackson_pollock_4",
      aguaCorporalPct: num(data.aguaCorporalPct as number | null),
      gorduraVisceral: num(data.gorduraVisceral as number | null),
      massaMuscularKg: num(data.massaMuscularKg as number | null),
      observacao: (data.observacao as string | null) ?? null,
      consultaId: (data.consultaId as string | null) ?? null,
      registradoPorId: (data.registradoPorId as string | null) ?? null,
      criadoEm: new Date("2026-12-08T10:00:00.000Z"),
      atualizadoEm: new Date("2026-12-08T10:00:00.000Z"),
    };
  };

  return {
    rows,
    findPatientOwner: async () => null,
    // O serviço de medições não usa; existe para o mock satisfazer o
    // tipo do repositório (o motor de notificações usa).
    hasMeasurements: async () => rows.length > 0,
    createMeasurement: async (
      patientId: string,
      data: Omit<Prisma.MedicaoUncheckedCreateInput, "pacienteId">,
    ) => {
      const row = toRow(patientId, data);
      rows.push(row);
      return row;
    },
    listMeasurements: async (nutritionistId: string, patientId: string) =>
      nutritionistId === OWNER_ID && patientId === PATIENT_ID
        ? [...rows].sort((a, b) => b.data.getTime() - a.data.getTime())
        : [],
    findMeasurement: async (nutritionistId: string, measurementId: string) => {
      if (nutritionistId !== OWNER_ID) return null;
      return rows.find((row) => row.id === measurementId) ?? null;
    },
    updateMeasurement: async (
      nutritionistId: string,
      measurementId: string,
      data: Prisma.MedicaoUncheckedUpdateInput,
    ) => {
      if (nutritionistId !== OWNER_ID) return null;
      const row = rows.find((item) => item.id === measurementId);
      if (!row) return null;
      const updated = toRow(row.pacienteId, {
        ...row,
        ...data,
        pesoKg: (data.pesoKg as number | undefined) ?? row.pesoKg.toNumber(),
        alturaCm:
          (data.alturaCm as number | undefined) ?? row.alturaCm.toNumber(),
        tmbKcal: (data.tmbKcal as number | undefined) ?? row.tmbKcal.toNumber(),
        getKcal: (data.getKcal as number | undefined) ?? row.getKcal.toNumber(),
        imc: (data.imc as number | undefined) ?? row.imc.toNumber(),
        fatorUsado:
          (data.fatorUsado as number | undefined) ?? row.fatorUsado.toNumber(),
      } as Prisma.MedicaoUncheckedCreateInput);
      Object.assign(row, { ...updated, id: row.id });
      return row;
    },
    deleteMeasurement: async (
      nutritionistId: string,
      measurementId: string,
    ) => {
      if (nutritionistId !== OWNER_ID) return false;
      const index = rows.findIndex((row) => row.id === measurementId);
      if (index === -1) return false;
      rows.splice(index, 1);
      return true;
    },
  };
}

function buildService(overrides: {
  ownerId?: string | null;
  formula?: "mifflin" | "harris_benedict";
  withSettings?: boolean;
  measurements?: MeasurementRepository & { rows: MeasurementRecord[] };
  patients?: PatientRepository;
  audit?: { record: ReturnType<typeof vi.fn> };
} = {}) {
  const ownerId = overrides.ownerId !== undefined ? overrides.ownerId : OWNER_ID;
  const measurements = overrides.measurements ?? measurementsMock();
  return {
    measurements,
    service: createMeasurementService({
      sessions: sessionsMock(ownerId),
      measurements,
      patients: overrides.patients ?? patientsMock(),
      settings: settingsMock(overrides.formula, overrides.withSettings ?? true),
      appointments: appointmentsMock(),
      audit: overrides.audit,
    }),
  };
}

/** Paciente: mulher, nascida em 1992-04-18 (34 anos em 2026-12-08). */
const createInput = {
  data: "2026-12-08",
  pesoKg: 70,
  alturaCm: 165,
  circunferencias: { cintura: 78, quadril: 102 },
  dobrasCutaneas: { tricipital: 20, subescapular: 18, supraIliaca: 22, abdominal: 25 },
  nivelAtividade: "moderado" as const,
  observacao: "Primeira avaliação.",
};

describe("measurementService.create", () => {
  it("retorna UNAUTHORIZED sem sessão válida", async () => {
    const { service } = buildService({ ownerId: null });
    const result = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("retorna PATIENT_NOT_FOUND para paciente de outro nutricionista", async () => {
    const { service } = buildService({ ownerId: "outro-id" });
    const result = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("calcula IMC, TMB, GET, RCQ, % de gordura e massas com a fórmula das Configurações", async () => {
    const { service } = buildService();
    const result = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(result.success).toBe(true);
    if (!result.success) return;

    const medicao = result.data;
    expect(medicao.pesoKg).toBe(70);
    expect(medicao.imc).toBeCloseTo(25.71, 2);
    expect(medicao.classificacaoImc).toBe("sobrepeso");
    // Mulher, 34 anos na data da medição: 10·70 + 6,25·165 − 5·34 − 161.
    expect(medicao.tmbKcal).toBe(1400.25);
    expect(medicao.getKcal).toBeCloseTo(2170.39, 2);
    expect(medicao.formulaUsada).toBe("mifflin");
    expect(medicao.fatorUsado).toBe(1.55);
    expect(medicao.formulaGordura).toBe("jackson_pollock_4");
    expect(medicao.aguaCorporalPct).toBeNull();
    expect(medicao.gorduraVisceral).toBeNull();
    expect(medicao.massaMuscularKg).toBeNull();
    expect(medicao.rcq).toBeCloseTo(0.765, 3);
    expect(medicao.percentualGordura).toBeCloseTo(18.41, 2);
    expect(medicao.massaGordaKg).toBeCloseTo(12.89, 2);
    expect(medicao.massaMagraKg).toBeCloseTo(57.11, 2);
    expect(medicao.registradoPorId).toBe(OWNER_ID);
    expect(medicao.observacao).toBe("Primeira avaliação.");
    expect(medicao.consultaId).toBeNull();
  });

  it("usa Harris-Benedict quando é a fórmula padrão das Configurações", async () => {
    const { service } = buildService({ formula: "harris_benedict" });
    const result = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.formulaUsada).toBe("harris_benedict");
    // 447,593 + 9,247·70 + 3,098·165 − 4,33·34
    expect(result.data.tmbKcal).toBeCloseTo(1458.83, 2);
  });

  it("usa os padrões (Mifflin) quando não há configurações", async () => {
    const { service } = buildService({ withSettings: false });
    const result = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.formulaUsada).toBe("mifflin");
    expect(result.data.tmbKcal).toBe(1400.25);
  });

  it("devolve null para RCQ e % de gordura sem os dados completos", async () => {
    const { service } = buildService();
    const result = await service.create(SESSION_ID, PATIENT_ID, {
      data: "2026-12-08",
      pesoKg: 70,
      alturaCm: 165,
      nivelAtividade: "moderado",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.rcq).toBeNull();
    expect(result.data.percentualGordura).toBeNull();
    expect(result.data.massaMagraKg).toBeNull();
    expect(result.data.massaGordaKg).toBeNull();
    expect(result.data.imc).toBeCloseTo(25.71, 2);
  });

  it("usa a fórmula de gordura escolhida (Faulkner e Pollock 7 dobras)", async () => {
    const { service } = buildService();

    const faulkner = await service.create(SESSION_ID, PATIENT_ID, {
      ...createInput,
      formulaGordura: "faulkner",
    });
    expect(faulkner.success).toBe(true);
    if (!faulkner.success) return;
    // Faulkner ignora idade e sexo: 0,153 × 85 + 5,783.
    expect(faulkner.data.formulaGordura).toBe("faulkner");
    expect(faulkner.data.percentualGordura).toBeCloseTo(18.788, 3);

    const seteDobras = await service.create(SESSION_ID, PATIENT_ID, {
      ...createInput,
      dobrasCutaneas: {
        ...createInput.dobrasCutaneas,
        peitoral: 15,
        axilarMedia: 14,
        coxa: 24,
      },
      formulaGordura: "jackson_pollock_7",
    });
    expect(seteDobras.success).toBe(true);
    if (!seteDobras.success) return;
    // Mulher, 34 anos, soma das 7 dobras 138.
    expect(seteDobras.data.formulaGordura).toBe("jackson_pollock_7");
    expect(seteDobras.data.percentualGordura).toBeCloseTo(26.657, 3);
  });

  it("grava a bioimpedância informada e mantém a fórmula ao editar", async () => {
    const { service } = buildService();
    const created = await service.create(SESSION_ID, PATIENT_ID, {
      ...createInput,
      formulaGordura: "faulkner",
      aguaCorporalPct: 52.5,
      gorduraVisceral: 8,
      massaMuscularKg: 48.2,
    });
    expect(created.success).toBe(true);
    if (!created.success) return;
    expect(created.data.aguaCorporalPct).toBe(52.5);
    expect(created.data.gorduraVisceral).toBe(8);
    expect(created.data.massaMuscularKg).toBe(48.2);

    // Corrigir o peso não apaga a bioimpedância nem troca a fórmula.
    const updated = await service.update(SESSION_ID, created.data.id, {
      pesoKg: 68,
    });
    expect(updated.success).toBe(true);
    if (!updated.success) return;
    expect(updated.data.formulaGordura).toBe("faulkner");
    expect(updated.data.aguaCorporalPct).toBe(52.5);
    expect(updated.data.gorduraVisceral).toBe(8);
    expect(updated.data.massaMuscularKg).toBe(48.2);
  });

  it("aceita vínculo opcional com consulta do mesmo paciente", async () => {
    const { service } = buildService();
    const result = await service.create(SESSION_ID, PATIENT_ID, {
      ...createInput,
      consultaId: APPOINTMENT_ID,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.consultaId).toBe(APPOINTMENT_ID);
  });

  it("rejeita vínculo com consulta de outro paciente", async () => {
    const { service } = buildService();
    const result = await service.create(SESSION_ID, PATIENT_ID, {
      ...createInput,
      consultaId: OTHER_APPOINTMENT_ID,
    });
    expect(result).toEqual({ success: false, reason: "CONSULTA_NOT_FOUND" });
  });

  it("rejeita vínculo com consulta inexistente", async () => {
    const { service } = buildService();
    const result = await service.create(SESSION_ID, PATIENT_ID, {
      ...createInput,
      consultaId: "99999999-9999-4999-8999-999999999999",
    });
    expect(result).toEqual({ success: false, reason: "CONSULTA_NOT_FOUND" });
  });
});

describe("measurementService.list", () => {
  it("lista em ordem decrescente de data e só do paciente do nutricionista", async () => {
    const { service } = buildService();
    await service.create(SESSION_ID, PATIENT_ID, {
      ...createInput,
      data: "2026-11-08",
      pesoKg: 72,
    });
    await service.create(SESSION_ID, PATIENT_ID, {
      ...createInput,
      data: "2026-12-08",
      pesoKg: 70,
    });

    const result = await service.list(SESSION_ID, PATIENT_ID);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toHaveLength(2);
    expect(result.data[0]?.data).toBe("2026-12-08");
    expect(result.data[1]?.data).toBe("2026-11-08");
  });

  it("retorna PATIENT_NOT_FOUND para paciente de outro nutricionista", async () => {
    const { service } = buildService({ ownerId: "outro-id" });
    const result = await service.list(SESSION_ID, PATIENT_ID);
    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });
});

describe("measurementService.update", () => {
  it("recalcula os indicadores ao corrigir o peso", async () => {
    const { service, measurements } = buildService();
    const created = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(created.success).toBe(true);
    if (!created.success) return;

    const result = await service.update(SESSION_ID, created.data.id, {
      pesoKg: 68,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.pesoKg).toBe(68);
    expect(result.data.imc).toBeCloseTo(24.98, 2);
    expect(result.data.classificacaoImc).toBe("eutrofico");
    expect(result.data.tmbKcal).toBeCloseTo(1380.25, 2);
    expect(measurements.rows).toHaveLength(1);
  });

  it("desvincula a consulta com consultaId null", async () => {
    const { service } = buildService();
    const created = await service.create(SESSION_ID, PATIENT_ID, {
      ...createInput,
      consultaId: APPOINTMENT_ID,
    });
    expect(created.success).toBe(true);
    if (!created.success) return;

    const result = await service.update(SESSION_ID, created.data.id, {
      consultaId: null,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.consultaId).toBeNull();
  });

  it("retorna MEASUREMENT_NOT_FOUND para medição de outro nutricionista", async () => {
    const measurements = measurementsMock();
    const { service } = buildService({ measurements });
    const created = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(created.success).toBe(true);
    if (!created.success) return;

    const other = createMeasurementService({
      sessions: sessionsMock("outro-id"),
      measurements,
      patients: patientsMock(),
      settings: settingsMock(),
      appointments: appointmentsMock(),
    });
    const result = await other.update(SESSION_ID, created.data.id, {
      pesoKg: 68,
    });
    expect(result).toEqual({
      success: false,
      reason: "MEASUREMENT_NOT_FOUND",
    });
  });
});

describe("measurementService.remove", () => {
  it("remove e depois não encontra mais a medição", async () => {
    const { service } = buildService();
    const created = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(created.success).toBe(true);
    if (!created.success) return;

    expect(await service.remove(SESSION_ID, created.data.id)).toEqual({
      success: true,
    });
    expect(await service.remove(SESSION_ID, created.data.id)).toEqual({
      success: false,
      reason: "MEASUREMENT_NOT_FOUND",
    });
  });
});

describe("measurementService — auditoria", () => {
  // O mock padrão de paciente não tem nome; a auditoria usa o nome.
  const patientsComNome = () =>
    ({
      findPatientOwner: async (nutritionistId: string, patientId: string) =>
        nutritionistId === OWNER_ID && patientId === PATIENT_ID
          ? { id: PATIENT_ID, nome: "Maria Silva", dataNascimento: "1992-04-18", sexo: "F" as const }
          : null,
    }) as unknown as PatientRepository;

  function serviceWithAudit() {
    const record = vi.fn(async () => {});
    const { service } = buildService({
      patients: patientsComNome(),
      audit: { record },
    });
    return { service, record };
  }

  it("registra a criação da medição com paciente, data, peso e IMC", async () => {
    const { service, record } = serviceWithAudit();

    const result = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(result.success).toBe(true);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "MEDICAO_CRIADA",
      entidade: "medicao",
      entidadeId: expect.any(String),
      detalhes: "Maria Silva — 08/12/2026, 70 kg (IMC 25,7)",
    });
  });

  it("registra a atualização e a exclusão da medição", async () => {
    const { service, record } = serviceWithAudit();

    const created = await service.create(SESSION_ID, PATIENT_ID, createInput);
    expect(created.success).toBe(true);
    if (!created.success) return;

    const updated = await service.update(SESSION_ID, created.data.id, {
      pesoKg: 71,
    });
    expect(updated.success).toBe(true);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: "MEDICAO_ATUALIZADA",
        detalhes: expect.stringContaining("Maria Silva — 08/12/2026, 71 kg (IMC 26,1)"),
      }),
    );

    const removed = await service.remove(SESSION_ID, created.data.id);
    expect(removed).toEqual({ success: true });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "MEDICAO_EXCLUIDA",
      entidade: "medicao",
      entidadeId: created.data.id,
      detalhes: "Maria Silva — 08/12/2026, 71 kg",
    });
  });
});

describe("measurementService em modo persona", () => {
  const ADMIN_ID = "admin-id";
  const ALVO_ID = "00000000-0000-4000-8000-000000000010";

  function nutritionistsMock() {
    return {
      findProfile: async (id: string) => {
        if (id === ADMIN_ID)
          return {
            id: ADMIN_ID,
            email: "admin@salgaapp.local",
            nome: "Admin",
            crn: null,
            logoPath: null,
            papel: "ADMINISTRADOR" as const,
          };
        if (id === ALVO_ID)
          return {
            id: ALVO_ID,
            email: "ana@example.com",
            nome: "Ana Souza",
            crn: "CRN-3 12345",
            logoPath: null,
            papel: "NUTRICIONISTA" as const,
          };
        return null;
      },
    };
  }

  // O paciente pertence ao alvo em persona (o mock padrão só conhece OWNER_ID).
  const patientsDoAlvo = () =>
    ({
      findPatientOwner: async (nutritionistId: string, patientId: string) =>
        nutritionistId === ALVO_ID && patientId === PATIENT_ID
          ? { id: PATIENT_ID, nome: "Maria Silva", dataNascimento: "1992-04-18", sexo: "F" as const }
          : null,
    }) as unknown as PatientRepository;

  function serviceEmPersona(
    record = vi.fn(async () => {}),
    sessionsOwner: string | null = ADMIN_ID,
  ) {
    // O mock padrão de medições só lista para OWNER_ID; em persona o
    // dono é o alvo, então a listagem aceita o alvo.
    const measurements = measurementsMock();
    const measurementsDoAlvo = {
      ...measurements,
      listMeasurements: async (nutritionistId: string, patientId: string) =>
        nutritionistId === ALVO_ID && patientId === PATIENT_ID
          ? [...measurements.rows].sort((a, b) => b.data.getTime() - a.data.getTime())
          : [],
    };
    const service = createMeasurementService({
      sessions: sessionsMock(sessionsOwner),
      measurements: measurementsDoAlvo,
      patients: patientsDoAlvo(),
      settings: settingsMock(),
      appointments: appointmentsMock(),
      nutritionists: nutritionistsMock() as never,
      audit: { record },
    });
    return { service, record };
  }

  it("cria a medição do paciente do alvo e audita no id do admin", async () => {
    const { service, record } = serviceEmPersona();

    const result = await service.create(SESSION_ID, PATIENT_ID, createInput, ALVO_ID);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.pacienteId).toBe(PATIENT_ID);
    }
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: ADMIN_ID,
      acao: "MEDICAO_CRIADA",
      entidade: "medicao",
      entidadeId: expect.any(String),
      detalhes:
        "Maria Silva — 08/12/2026, 70 kg (IMC 25,7) — em modo persona, em nome de Ana Souza",
    });
  });

  it("lista as medições do paciente do alvo", async () => {
    const { service } = serviceEmPersona();

    const created = await service.create(SESSION_ID, PATIENT_ID, createInput, ALVO_ID);
    expect(created.success).toBe(true);
    const listed = await service.list(SESSION_ID, PATIENT_ID, ALVO_ID);
    expect(listed.success).toBe(true);
    if (listed.success) {
      expect(listed.data).toHaveLength(1);
    }
  });

  it("não vê o paciente do alvo fora de persona", async () => {
    // Sem o header de persona, o admin não é dono do paciente do alvo.
    const { service } = serviceEmPersona();

    const result = await service.list(SESSION_ID, PATIENT_ID);

    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("rejeita persona quando quem chama não é administrador", async () => {
    const { service } = serviceEmPersona(vi.fn(async () => {}), OWNER_ID);

    const result = await service.create(SESSION_ID, PATIENT_ID, createInput, ALVO_ID);

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
  });
});
