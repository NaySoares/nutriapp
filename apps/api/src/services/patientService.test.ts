import { describe, expect, it, vi } from "vitest";
import type {
  AppointmentRecord,
  PatientCreateInput,
  PatientRecord,
  PatientUpdateInput,
} from "@salgaapp/shared";
import { DEFAULT_ACTIVITY_FACTORS, DEFAULT_SETTINGS } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import { createPatientService } from "./patientService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";

function patientRecord(
  overrides: Partial<PatientRecord> = {}
): PatientRecord {
  return {
    id: "patient-id",
    cpf: null,
    nutricionistaId: OWNER_ID,
    nome: "Maria Silva",
    dataNascimento: "1990-05-20",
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

function appointmentRecord(
  overrides: Partial<AppointmentRecord> = {}
): AppointmentRecord {
  return {
    id: "appointment-id",
    nutricionistaId: OWNER_ID,
    pacienteId: "patient-id",
    pacienteNome: "Maria Silva",
    data: "2026-12-10",
    horario: "09:00",
    duracao: 60,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "aguardando_confirmacao",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function createInput(
  overrides: Partial<PatientCreateInput> = {}
): PatientCreateInput {
  return {
    nome: "Maria Silva",
    dataNascimento: "1990-05-20",
    sexo: "F",
    contato: "maria@example.com",
    status: "ativo",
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

function patientsMock(
  overrides: Partial<PatientRepository> = {}
): PatientRepository {
  return {
    findPatientOwner: async () => null,
    createPatient: async () => patientRecord(),
    listPatients: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
    findPatient: async () => patientRecord(),
    updatePatient: async () => patientRecord(),
    archivePatient: async () => true,
    restorePatient: async () => patientRecord(),
    ...overrides,
  };
}

function appointmentsMock(
  overrides: Partial<AppointmentRepository> = {}
): AppointmentRepository {
  return {
    createAppointment: async () => appointmentRecord(),
    listAppointments: async () => [],
    findAppointment: async () => null,
    updateAppointment: async () => null,
    deleteAppointment: async () => false,
    cancelUpcomingByPatient: async () => 0,
    findConflicts: async () => [],
    findUpcomingByPatient: async () => null,
    findSummaryByPatientIds: async () => new Map(),
    listByPatient: async () => [],
    ...overrides,
  };
}

function settingsMock(
  overrides: Partial<SettingsRepository> = {}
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

describe("patientService.list", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createPatientService({
      sessions: sessionsMock(null),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.list(SESSION_ID, false, {});

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando não há configuração do nutricionista", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock({ findNutritionistSettings: async () => null }),
    });

    const result = await service.list(SESSION_ID, false, {});

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("enriquece cada paciente com o resumo de agendamentos", async () => {
    const next = appointmentRecord({ status: "confirmada" });
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({
        listPatients: async () => ({
          items: [patientRecord(), patientRecord({ id: "patient-2" })],
          total: 2,
          page: 1,
          pageSize: 50,
        }),
      }),
      appointments: appointmentsMock({
        findSummaryByPatientIds: async () =>
          new Map([
            ["patient-id", { proximo: next, ultimo: null }],
          ]),
      }),
      settings: settingsMock(),
    });

    const result = await service.list(SESSION_ID, false, {});

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.total).toBe(2);
    expect(result.data.items[0]?.agendamentos.proximo?.id).toBe(
      "appointment-id"
    );
    expect(result.data.items[0]?.agendamentos.ultimo).toBeNull();
    expect(result.data.items[1]?.agendamentos).toEqual({
      proximo: null,
      ultimo: null,
    });
  });

  it("repasse o filtro de arquivados e a busca para o repositório", async () => {
    const listed: Array<{ includeArchived: boolean; filters: unknown }> = [];
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({
        listPatients: async (_ownerId, includeArchived, filters) => {
          listed.push({ includeArchived: includeArchived ?? false, filters });
          return { items: [], total: 0, page: 1, pageSize: 50 };
        },
      }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    await service.list(SESSION_ID, true, { q: "Maria" });

    expect(listed).toHaveLength(1);
    expect(listed[0]?.includeArchived).toBe(true);
    expect(listed[0]?.filters).toEqual({ q: "Maria" });
  });
});

describe("patientService.create", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createPatientService({
      sessions: sessionsMock(null),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.create(SESSION_ID, createInput());

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("cria o paciente para o nutricionista da sessão", async () => {
    const created: Array<{ ownerId: string; data: PatientCreateInput }> = [];
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({
        createPatient: async (ownerId, data) => {
          created.push({ ownerId, data });
          return patientRecord();
        },
      }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.create(SESSION_ID, createInput());

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nome).toBe("Maria Silva");
    expect(created[0]?.ownerId).toBe(OWNER_ID);
    expect(created[0]?.data.nome).toBe("Maria Silva");
  });
});

describe("patientService.get", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createPatientService({
      sessions: sessionsMock(null),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.get(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando o paciente não pertence ao nutricionista", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({ findPatient: async () => null }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.get(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("devolve o paciente", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.get(SESSION_ID, "patient-id");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.id).toBe("patient-id");
  });
});

describe("patientService.update", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createPatientService({
      sessions: sessionsMock(null),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const input: PatientUpdateInput = { nome: "Maria Souza" };
    const result = await service.update(SESSION_ID, "patient-id", input);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando o paciente some após a atualização", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({ findPatient: async () => null }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const input: PatientUpdateInput = { nome: "Maria Souza" };
    const result = await service.update(SESSION_ID, "patient-id", input);

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("propaga o erro quando o repositório falha ao atualizar", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({
        updatePatient: async () => {
          throw new Error("falha no banco");
        },
      }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const input: PatientUpdateInput = { nome: "Maria Souza" };

    await expect(
      service.update(SESSION_ID, "patient-id", input)
    ).rejects.toThrow("falha no banco");
  });

  it("atualiza e devolve o paciente atualizado", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({
        findPatient: async () => patientRecord({ nome: "Maria Souza" }),
      }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const input: PatientUpdateInput = { nome: "Maria Souza" };
    const result = await service.update(SESSION_ID, "patient-id", input);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nome).toBe("Maria Souza");
  });
});

describe("patientService.archive", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createPatientService({
      sessions: sessionsMock(null),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.archive(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando o paciente não é arquivado", async () => {
    const cancelUpcoming = vi.fn(async () => 0);
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({ archivePatient: async () => false }),
      appointments: appointmentsMock({
        cancelUpcomingByPatient: cancelUpcoming,
      }),
      settings: settingsMock(),
    });

    const result = await service.archive(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
    // Nada é cancelado quando o arquivamento não acontece.
    expect(cancelUpcoming).not.toHaveBeenCalled();
  });

  it("arquiva o paciente e responde sucesso sem consultas futuras", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.archive(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: true, consultasCanceladas: 0 });
  });

  it("cancela as consultas futuras junto com o arquivamento", async () => {
    const cancelUpcoming = vi.fn(async () => 2);
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock(),
      appointments: appointmentsMock({
        cancelUpcomingByPatient: cancelUpcoming,
      }),
      settings: settingsMock(),
    });

    const result = await service.archive(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: true, consultasCanceladas: 2 });
    expect(cancelUpcoming).toHaveBeenCalledWith(
      OWNER_ID,
      "patient-id",
      expect.any(String),
      expect.any(String),
    );
  });
});

describe("patientService.restore", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createPatientService({
      sessions: sessionsMock(null),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.restore(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando o paciente não pertence ao nutricionista", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({ findPatient: async () => null }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.restore(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("responde NOT_FOUND quando o paciente já está ativo", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({
        findPatient: async () =>
          patientRecord({ arquivadoEm: null }),
        restorePatient: async () => null,
      }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.restore(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("restaura o paciente arquivado e devolve o registro com arquivadoEm nulo", async () => {
    const service = createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock({
        findPatient: async () =>
          patientRecord({ arquivadoEm: new Date("2026-12-09T10:00:00.000Z") }),
        restorePatient: async () => patientRecord({ arquivadoEm: null }),
      }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
    });

    const result = await service.restore(SESSION_ID, "patient-id");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.arquivadoEm).toBeNull();
    expect(result.data.id).toBe("patient-id");
  });
});

describe("patientService registra auditoria", () => {
  function auditMock(recorded: Array<Record<string, unknown>>) {
    return {
      record: async (input: Record<string, unknown>) => {
        recorded.push(input);
        return undefined;
      },
    };
  }

  function serviceWithAudit(recorded: Array<Record<string, unknown>>) {
    return createPatientService({
      sessions: sessionsMock(OWNER_ID),
      patients: patientsMock(),
      appointments: appointmentsMock(),
      settings: settingsMock(),
      audit: auditMock(recorded),
    });
  }

  it("registra PACIENTE_CRIADO ao criar", async () => {
    const recorded: Array<Record<string, unknown>> = [];
    const service = serviceWithAudit(recorded);

    const result = await service.create(SESSION_ID, createInput());

    expect(result.success).toBe(true);
    expect(recorded).toEqual([
      {
        nutricionistaId: OWNER_ID,
        acao: "PACIENTE_CRIADO",
        entidade: "paciente",
        entidadeId: "patient-id",
        detalhes: "Maria Silva",
      },
    ]);
  });

  it("registra PACIENTE_ATUALIZADO ao atualizar", async () => {
    const recorded: Array<Record<string, unknown>> = [];
    const service = serviceWithAudit(recorded);

    const result = await service.update(SESSION_ID, "patient-id", {
      nome: "Maria Souza",
    });

    expect(result.success).toBe(true);
    expect(recorded).toEqual([
      {
        nutricionistaId: OWNER_ID,
        acao: "PACIENTE_ATUALIZADO",
        entidade: "paciente",
        entidadeId: "patient-id",
        detalhes: "Maria Silva",
      },
    ]);
  });

  it("registra PACIENTE_ARQUIVADO ao arquivar", async () => {
    const recorded: Array<Record<string, unknown>> = [];
    const service = serviceWithAudit(recorded);

    const result = await service.archive(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: true, consultasCanceladas: 0 });
    expect(recorded).toEqual([
      {
        nutricionistaId: OWNER_ID,
        acao: "PACIENTE_ARQUIVADO",
        entidade: "paciente",
        entidadeId: "patient-id",
        detalhes: "Maria Silva",
      },
    ]);
  });

  it("registra PACIENTE_RESTAURADO ao restaurar", async () => {
    const recorded: Array<Record<string, unknown>> = [];
    const service = serviceWithAudit(recorded);

    const result = await service.restore(SESSION_ID, "patient-id");

    expect(result.success).toBe(true);
    expect(recorded).toEqual([
      {
        nutricionistaId: OWNER_ID,
        acao: "PACIENTE_RESTAURADO",
        entidade: "paciente",
        entidadeId: "patient-id",
        detalhes: "Maria Silva",
      },
    ]);
  });

  it("não registra nada na listagem nem na leitura", async () => {
    const recorded: Array<Record<string, unknown>> = [];
    const service = serviceWithAudit(recorded);

    await service.list(SESSION_ID, false, {});
    await service.get(SESSION_ID, "patient-id");

    expect(recorded).toEqual([]);
  });
});

describe("patientService em modo persona", () => {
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

  function auditMock(recorded: Array<Record<string, unknown>>) {
    return {
      record: async (input: Record<string, unknown>) => {
        recorded.push(input);
        return undefined;
      },
    };
  }

  function serviceEmPersona(
    recorded: Array<Record<string, unknown>> = [],
    sessionsOwner: string | null = ADMIN_ID,
  ) {
    return createPatientService({
      sessions: sessionsMock(sessionsOwner),
      patients: patientsMock({
        // Os pacientes criados/lidos em persona pertencem ao alvo.
        createPatient: async () => patientRecord({ nutricionistaId: ALVO_ID }),
        findPatient: async () => patientRecord({ nutricionistaId: ALVO_ID }),
        updatePatient: async () => patientRecord({ nutricionistaId: ALVO_ID }),
      }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock() as never,
      audit: auditMock(recorded),
    });
  }

  it("lista os pacientes do alvo", async () => {
    const listPatients = vi.fn(async () => ({
      items: [patientRecord({ nutricionistaId: ALVO_ID })],
      total: 1,
      page: 1,
      pageSize: 50,
    }));
    const service = createPatientService({
      sessions: sessionsMock(ADMIN_ID),
      patients: patientsMock({ listPatients }),
      appointments: appointmentsMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock() as never,
    });

    const result = await service.list(SESSION_ID, false, {}, ALVO_ID);

    expect(result.success).toBe(true);
    expect(listPatients).toHaveBeenCalledWith(ALVO_ID, false, {});
  });

  it("cria o paciente em nome do alvo e audita no id do admin", async () => {
    const recorded: Array<Record<string, unknown>> = [];
    const service = serviceEmPersona(recorded);

    const result = await service.create(SESSION_ID, createInput(), ALVO_ID);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.nutricionistaId).toBe(ALVO_ID);
    }
    expect(recorded).toEqual([
      {
        nutricionistaId: ADMIN_ID,
        acao: "PACIENTE_CRIADO",
        entidade: "paciente",
        entidadeId: "patient-id",
        detalhes: "Maria Silva — em modo persona, em nome de Ana Souza",
      },
    ]);
  });

  it("rejeita persona quando quem chama não é administrador", async () => {
    const service = serviceEmPersona([], OWNER_ID);

    const result = await service.create(SESSION_ID, createInput(), ALVO_ID);

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
  });

  it("rejeita persona com alvo inexistente", async () => {
    const service = serviceEmPersona([]);

    const result = await service.create(
      SESSION_ID,
      createInput(),
      "00000000-0000-4000-8000-000000000099",
    );

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
  });
});
