import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ACTIVITY_FACTORS,
  DEFAULT_SETTINGS,
} from "@salgaapp/shared";
import type {
  AppointmentCreateInput,
  AppointmentRecord,
  AppointmentUpdateInput,
  DespesaRecorrenteRecord,
  LancamentoFinanceiroRecord,
  PatientRecord,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { FinanceRepository } from "../repositories/financeRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { createAppointmentService } from "./appointmentService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";
const ADMIN_ID = "admin-id";
const ALVO_ID = "00000000-0000-4000-8000-000000000010";
const OUTRO_ADMIN_ID = "00000000-0000-4000-8000-000000000011";

function profileMock(
  overrides: {
    id?: string;
    nome?: string;
    email?: string;
    papel?: "NUTRICIONISTA" | "ADMINISTRADOR";
  } = {}
) {
  return {
    id: overrides.id ?? ALVO_ID,
    email: overrides.email ?? "ana@example.com",
    nome: overrides.nome ?? "Ana Souza",
    crn: "CRN-3 12345",
    logoPath: null,
    papel: overrides.papel ?? "NUTRICIONISTA",
  };
}

function nutritionistsMock(
  overrides: Partial<NutritionistRepository> = {}
): NutritionistRepository {
  return {
    findProfile: async (id: string) => {
      if (id === ADMIN_ID)
        return profileMock({
          id: ADMIN_ID,
          nome: "Admin",
          email: "admin@salgaapp.local",
          papel: "ADMINISTRADOR",
        });
      if (id === OUTRO_ADMIN_ID)
        return profileMock({
          id: OUTRO_ADMIN_ID,
          nome: "Outro Admin",
          email: "outro-admin@salgaapp.local",
          papel: "ADMINISTRADOR",
        });
      if (id === ALVO_ID) return profileMock();
      return null;
    },
    ...overrides,
  } as unknown as NutritionistRepository;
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
  overrides: Partial<AppointmentCreateInput> = {}
): AppointmentCreateInput {
  return {
    paciente: "Maria Silva",
    data: "2026-12-10",
    dataNascimento: "1990-05-20",
    sexo: "F",
    horario: "09:00",
    duracao: 60,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    contato: "maria@example.com",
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
  overrides: Partial<AppointmentRepository> = {}
): AppointmentRepository {
  return {
    createAppointment: async () => appointmentRecord(),
    listAppointments: async () => [appointmentRecord()],
    findAppointment: async () => appointmentRecord(),
    updateAppointment: async () => appointmentRecord(),
    deleteAppointment: async () => true,
    cancelUpcomingByPatient: async () => 0,
    findConflicts: async () => [],
    findUpcomingByPatient: async () => null,
    findSummaryByPatientIds: async () => new Map(),
    listByPatient: async () => [],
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
    descricao: "Primeira consulta",
    valor: 220,
    data: "2026-12-10",
    dataVencimento: "2026-12-10",
    categoria: "Consulta",
    formaPagamento: "pix",
    status: "pago",
    pacienteId: "patient-id",
    pacienteNome: "Maria Silva",
    agendamentoId: "appointment-id",
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function lancamentosMock(
  overrides: Partial<FinanceRepository> = {},
): FinanceRepository {
  return {
    listLancamentos: async () => [lancamentoRecord()],
    createLancamento: async () => lancamentoRecord(),
    findLancamento: async () => null,
    findLancamentoByAgendamento: async () => null,
    updateLancamento: async () => lancamentoRecord(),
    deleteLancamento: async () => true,
    listRecorrencias: async () => [],
    createRecorrencia: async () =>
      recorrenciaRecordForAppointmentTests(),
    findRecorrencia: async () => recorrenciaRecordForAppointmentTests(),
    updateRecorrencia: async () => recorrenciaRecordForAppointmentTests(),
    deleteRecorrencia: async () => true,
    garantirLancamentoRecorrente: async () => lancamentoRecord(),
    garantirCodigoVerificadorRecibo: async () => lancamentoRecord(),
    findReciboPorCodigoVerificador: async () => null,
    ...overrides,
  };
}

function recorrenciaRecordForAppointmentTests(): DespesaRecorrenteRecord {
  return {
    id: "recorrencia-id",
    nutricionistaId: OWNER_ID,
    descricao: "Aluguel",
    valor: 1500,
    categoria: "Aluguel",
    formaPagamento: null,
    diaVencimento: 10,
    ativa: true,
    criadoEm: new Date("2026-11-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-11-01T10:00:00.000Z"),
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

function patientsMock(
  overrides: Partial<PatientRepository> = {}
): PatientRepository {
  return {
    findPatientOwner: async () => null,
    createPatient: async () => patientRecord(),
    listPatients: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
    findPatient: async () => null,
    updatePatient: async () => patientRecord(),
    archivePatient: async () => true,
    restorePatient: async () => patientRecord(),
    ...overrides,
  };
}

describe("appointmentService.list", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock(),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.list(SESSION_ID);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve os agendamentos do nutricionista", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.list(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.pacienteNome).toBe("Maria Silva");
  });
});

describe("appointmentService.findUpcomingByPatient", () => {
  function serviceWith(
    appointments: Partial<AppointmentRepository>,
    patients: Partial<PatientRepository>,
    ownerId: string | null = OWNER_ID,
  ) {
    return createAppointmentService({
      sessions: sessionsMock(ownerId),
      appointments: appointmentsMock(appointments),
      patients: patientsMock(patients),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });
  }

  // Tipado como Partial<PatientRepository> para que "F"/"ativo" sejam
  // conferidos contra os enums do Prisma (Sexo/StatusPaciente): sem a
  // anotação, o objeto infere sexo/status como string e não é atribuível.
  const donoDoPaciente: Partial<PatientRepository> = {
    findPatientOwner: async () => ({
      id: "patient-id",
      nome: "Maria Silva",
      contato: "maria@example.com",
      dataNascimento: "1990-05-20",
      sexo: "F",
      status: "ativo",
    }),
  };

  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = serviceWith({}, {}, null);

    const result = await service.findUpcomingByPatient(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando o paciente não pertence ao nutricionista", async () => {
    const service = serviceWith({}, { findPatientOwner: async () => null });

    const result = await service.findUpcomingByPatient(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("devolve a próxima consulta futura do paciente", async () => {
    const proxima = appointmentRecord({ data: "2026-12-15", horario: "10:00" });
    const service = serviceWith(
      { findUpcomingByPatient: async () => proxima },
      donoDoPaciente,
    );

    const result = await service.findUpcomingByPatient(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: true, data: proxima });
  });

  it("devolve null quando não há consulta futura", async () => {
    const service = serviceWith(
      { findUpcomingByPatient: async () => null },
      donoDoPaciente,
    );

    const result = await service.findUpcomingByPatient(SESSION_ID, "patient-id");

    expect(result).toEqual({ success: true, data: null });
  });

  it("consulta o repositório com o nutricionista e o paciente da sessão", async () => {
    const chamadas: Array<unknown> = [];
    const service = serviceWith(
      {
        findUpcomingByPatient: async (...args: unknown[]) => {
          chamadas.push(args);
          return null;
        },
      },
      donoDoPaciente,
    );

    await service.findUpcomingByPatient(SESSION_ID, "patient-id");

    expect(chamadas).toHaveLength(1);
    const args = chamadas[0] as Array<unknown>;
    expect(args[0]).toBe(OWNER_ID);
    expect(args[1]).toBe("patient-id");
    // Data e hora de referência no formato AAAA-MM-DD / HH:mm.
    expect(args[2]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(args[3]).toMatch(/^\d{2}:\d{2}$/);
  });
});

describe("appointmentService.create", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock(),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.create(SESSION_ID, createInput());

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde SCHEDULE_CONFLICT quando há agendamento no mesmo horário", async () => {
    let cadastros = 0;
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        findConflicts: async () => [
          {
            id: "other-id",
            nutricionistaId: OWNER_ID,
            pacienteId: null,
            pacienteNome: "Outro",
            data: new Date("2026-12-10T00:00:00.000Z"),
            horario: "09:30",
            duracao: 60,
            atendimento: "particular",
            tipoConsulta: "primeira_consulta",
            local: "consultorio",
            observacao: null,
            status: "confirmada",
            criadoEm: new Date(),
            atualizadoEm: new Date(),
          },
        ],
      }),
      patients: patientsMock({
        createPatient: async () => {
          cadastros += 1;
          return patientRecord();
        },
      }),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.create(SESSION_ID, createInput());

    expect(result).toEqual({ success: false, reason: "SCHEDULE_CONFLICT" });
    // Conflito barra antes do cadastro: nenhum paciente órfão sem consulta.
    expect(cadastros).toBe(0);
  });

  it("responde PATIENT_NOT_FOUND quando o paciente não pertence ao nutricionista", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(),
      patients: patientsMock({ findPatientOwner: async () => null }),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.create(
      SESSION_ID,
      createInput({ pacienteId: "123e4567-e89b-12d3-a456-426614174001" })
    );

    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("cria o agendamento vinculado ao paciente com nome e contato dele", async () => {
    const created: Array<{
      ownerId: string;
      patientId: string | null;
      data: unknown;
    }> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        createAppointment: async (ownerId, patientId, data) => {
          created.push({ ownerId, patientId, data });
          return appointmentRecord();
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
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.create(
      SESSION_ID,
      createInput({ pacienteId: "123e4567-e89b-12d3-a456-426614174001" })
    );

    expect(result.success).toBe(true);
    expect(created).toHaveLength(1);
    expect(created[0]?.patientId).toBe("patient-id");
    expect(
      (created[0]?.data as { pacienteNome: string }).pacienteNome
    ).toBe("Maria Silva");
    expect((created[0]?.data as { contato: string }).contato).toBe(
      "maria@example.com"
    );
  });

  // Regressão (2026-12-20): o novo atendimento com paciente novo criava
  // só o agendamento, com pacienteId nulo — o paciente não aparecia na
  // listagem e a Agenda não tinha ficha para abrir.
  it("cadastra o paciente e vincula a consulta quando nenhum id é informado", async () => {
    const pacientesCriados: Array<{ ownerId: string; data: unknown }> = [];
    const consultasCriadas: Array<{ patientId: string | null }> = [];
    const auditoria: Array<Record<string, unknown>> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        createAppointment: async (_ownerId, patientId) => {
          consultasCriadas.push({ patientId });
          return appointmentRecord({ pacienteId: patientId });
        },
      }),
      patients: patientsMock({
        createPatient: async (ownerId, data) => {
          pacientesCriados.push({ ownerId, data });
          return patientRecord({ id: "novo-paciente-id" });
        },
      }),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
      audit: {
        record: async (input: Record<string, unknown>) => {
          auditoria.push(input);
        },
      },
    });

    const result = await service.create(SESSION_ID, createInput());

    expect(result.success).toBe(true);
    if (!result.success) return;
    // Paciente ativo do dono da sessão, com os dados do formulário —
    // nascimento convertido para o formato do cadastro (DD/MM/AAAA),
    // como o paciente criado na aba Pacientes.
    expect(pacientesCriados).toEqual([
      {
        ownerId: OWNER_ID,
        data: {
          nome: "Maria Silva",
          dataNascimento: "20/05/1990",
          sexo: "F",
          contato: "maria@example.com",
          status: "ativo",
        },
      },
    ]);
    // A consulta nasce vinculada: é o pacienteId que a Agenda usa para
    // abrir a ficha.
    expect(consultasCriadas[0]?.patientId).toBe("novo-paciente-id");
    expect(result.data.pacienteId).toBe("novo-paciente-id");
    expect(auditoria.map((item) => item.acao)).toEqual([
      "PACIENTE_CRIADO",
      "CONSULTA_CRIADA",
    ]);
  });

  it("não cadastra paciente novo quando um paciente existente é selecionado", async () => {
    let cadastros = 0;
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(),
      patients: patientsMock({
        findPatientOwner: async () => ({
          id: "patient-id",
          nome: "Maria Silva",
          contato: "maria@example.com",
          dataNascimento: "1990-05-20",
          sexo: "F",
          status: "ativo",
        }),
        createPatient: async () => {
          cadastros += 1;
          return patientRecord();
        },
      }),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.create(
      SESSION_ID,
      createInput({ pacienteId: "123e4567-e89b-12d3-a456-426614174001" })
    );

    expect(result.success).toBe(true);
    expect(cadastros).toBe(0);
  });
});

describe("appointmentService.update", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock(),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {});

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando o agendamento não existe", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({ findAppointment: async () => null }),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {});

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("responde PATIENT_NOT_FOUND quando o paciente vinculado não pertence ao nutricionista", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(),
      patients: patientsMock({ findPatientOwner: async () => null }),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {});

    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("responde PATIENT_NOT_FOUND quando o novo paciente não pertence ao nutricionista", async () => {
    const existing = appointmentRecord({ pacienteId: null });
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        findAppointment: async () => existing,
      }),
      patients: patientsMock({ findPatientOwner: async () => null }),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const input: AppointmentUpdateInput = {
      pacienteId: "123e4567-e89b-12d3-a456-426614174002",
    };
    const result = await service.update(SESSION_ID, "appointment-id", input);

    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("mescla os campos enviados com os valores atuais e devolve o atualizado", async () => {
    const updated: Array<{ data: unknown }> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        updateAppointment: async (_ownerId, _id, data) => {
          updated.push({ data });
          return appointmentRecord({ horario: "10:00", status: "confirmada" });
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
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      horario: "10:00",
      status: "confirmada",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.horario).toBe("10:00");
    expect(result.data.status).toBe("confirmada");
    const sent = updated[0]?.data as { horario: string; data: string };
    expect(sent.horario).toBe("10:00");
    expect(sent.data).toBe("2026-12-10");
  });

  it("limpa as observações quando a edição envia note null", async () => {
    const updated: Array<{ data: unknown }> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        findAppointment: async () =>
          appointmentRecord({ note: "trazer exames recentes" }),
        updateAppointment: async (_ownerId, _id, data) => {
          updated.push({ data });
          return appointmentRecord({ note: null });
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
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      note: null,
    });

    expect(result.success).toBe(true);
    const sent = updated[0]?.data as { note: string | null };
    expect(sent.note).toBeNull();
  });

  it("troca o paciente e usa o nome e o contato do cadastro do paciente novo", async () => {
    const updated: Array<{ data: unknown }> = [];
    const novoPacienteId = "123e4567-e89b-12d3-a456-426614174002";
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        updateAppointment: async (_ownerId, _id, data) => {
          updated.push({ data });
          return appointmentRecord({
            pacienteId: novoPacienteId,
            pacienteNome: "Ana Souza",
          });
        },
      }),
      patients: patientsMock({
        findPatientOwner: async (_ownerId, patientId) =>
          patientId === novoPacienteId
            ? {
                id: novoPacienteId,
                nome: "Ana Souza",
                contato: "ana@example.com",
                dataNascimento: "1985-03-10",
                sexo: "F",
                status: "ativo",
              }
            : {
                id: "patient-id",
                nome: "Maria Silva",
                contato: "maria@example.com",
                dataNascimento: "1990-05-20",
                sexo: "F",
                status: "ativo",
              },
      }),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      pacienteId: novoPacienteId,
    });

    expect(result.success).toBe(true);
    const sent = updated[0]?.data as {
      pacienteId: string;
      pacienteNome: string;
      contato: string;
    };
    expect(sent.pacienteId).toBe(novoPacienteId);
    expect(sent.pacienteNome).toBe("Ana Souza");
    expect(sent.contato).toBe("ana@example.com");
  });

  it("edita o nome livre de agendamento sem paciente vinculado", async () => {
    const updated: Array<{ data: unknown }> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        findAppointment: async () =>
          appointmentRecord({ pacienteId: null }),
        updateAppointment: async (_ownerId, _id, data) => {
          updated.push({ data });
          return appointmentRecord({
            pacienteId: null,
            pacienteNome: "Novo Nome",
          });
        },
      }),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      pacienteNome: "Novo Nome",
    });

    expect(result.success).toBe(true);
    const sent = updated[0]?.data as { pacienteNome: string };
    expect(sent.pacienteNome).toBe("Novo Nome");
  });

  it("rejeita a edição para horário em conflito com outra consulta", async () => {
    let updateCalled = false;
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        // findConflicts devolve a linha bruta do Prisma (data: Date,
        // observacao), não AppointmentRecord (data: string, note).
        findConflicts: async () => [
          {
            id: "other-id",
            nutricionistaId: OWNER_ID,
            pacienteId: null,
            pacienteNome: "Outro",
            data: new Date("2026-12-11T00:00:00.000Z"),
            horario: "09:00",
            duracao: 60,
            atendimento: "particular",
            tipoConsulta: "primeira_consulta",
            local: "consultorio",
            observacao: null,
            status: "confirmada",
            criadoEm: new Date(),
            atualizadoEm: new Date(),
          },
        ],
        updateAppointment: async () => {
          updateCalled = true;
          return appointmentRecord();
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
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      data: "2026-12-11",
      horario: "09:00",
    });

    expect(result).toEqual({ success: false, reason: "SCHEDULE_CONFLICT" });
    expect(updateCalled).toBe(false);
  });

  it("não conflita ao salvar sem mudar data e hora (a própria consulta fica fora)", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        // Sem o id excluído, a própria consulta contaria como conflito.
        // findConflicts devolve a linha bruta do Prisma (data: Date,
        // observacao), não AppointmentRecord (data: string, note).
        findConflicts: async (_ownerId, _slot, excludeAppointmentId) =>
          excludeAppointmentId
            ? []
            : [
                {
                  id: "other-id",
                  nutricionistaId: OWNER_ID,
                  pacienteId: null,
                  pacienteNome: "Outro",
                  data: new Date("2026-12-10T00:00:00.000Z"),
                  horario: "09:00",
                  duracao: 60,
                  atendimento: "particular",
                  tipoConsulta: "primeira_consulta",
                  local: "consultorio",
                  observacao: null,
                  status: "confirmada",
                  criadoEm: new Date(),
                  atualizadoEm: new Date(),
                },
              ],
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
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      tipoConsulta: "acompanhamento",
    });

    expect(result.success).toBe(true);
  });

  it("responde NOT_FOUND quando a atualização não encontra o agendamento", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({ updateAppointment: async () => null }),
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
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      horario: "10:00",
    });

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("cria o lançamento de receita ao concluir uma consulta particular", async () => {
    const created: Array<unknown> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        updateAppointment: async () =>
          appointmentRecord({ status: "concluida" }),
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
      lancamentos: lancamentosMock({
        createLancamento: async (_ownerId, data) => {
          created.push(data);
          return lancamentoRecord();
        },
      }),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      status: "concluida",
      financeiro: { valor: 220, formaPagamento: "pix", status: "pago" },
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.lancamento?.id).toBe("lancamento-id");
    expect(created).toHaveLength(1);
    const sent = created[0] as {
      tipo: string;
      descricao: string;
      valor: number;
      categoria: string;
      formaPagamento: string;
      status: string;
      pacienteId: string | null;
      agendamentoId: string | null;
    };
    expect(sent.tipo).toBe("receita");
    expect(sent.descricao).toBe("Primeira consulta");
    expect(sent.valor).toBe(220);
    expect(sent.categoria).toBe("Consulta");
    expect(sent.formaPagamento).toBe("pix");
    expect(sent.status).toBe("pago");
    expect(sent.pacienteId).toBe("patient-id");
    expect(sent.agendamentoId).toBe("appointment-id");
  });

  it("cria notificação de pagamento pendente ao concluir com lançamento pendente", async () => {
    const criadas: Array<unknown> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        updateAppointment: async () =>
          appointmentRecord({ status: "concluida" }),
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
      lancamentos: lancamentosMock({
        createLancamento: async () =>
          lancamentoRecord({ status: "pendente" }),
      }),
      settings: settingsMock(),
      notificacoes: {
        criar: async (input: unknown) => {
          criadas.push(input);
        },
      },
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      status: "concluida",
      financeiro: { valor: 220, formaPagamento: "pix", status: "pendente" },
    });

    expect(result.success).toBe(true);
    expect(criadas).toHaveLength(1);
    expect(criadas[0]).toMatchObject({
      tipo: "pagamento",
      titulo: "Pagamento pendente de Maria Silva",
      chave: "pagamento:appointment-id",
    });
  });

  it("não cria notificação ao concluir com lançamento pago nem ao marcar falta", async () => {
    const criadas: Array<unknown> = [];
    const base = {
      sessions: sessionsMock(OWNER_ID),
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
      lancamentos: lancamentosMock({
        createLancamento: async () => lancamentoRecord({ status: "pago" }),
      }),
      settings: settingsMock(),
      notificacoes: {
        criar: async (input: unknown) => {
          criadas.push(input);
        },
      },
    };

    const pago = createAppointmentService({
      ...base,
      appointments: appointmentsMock({
        updateAppointment: async () =>
          appointmentRecord({ status: "concluida" }),
      }),
    });
    await pago.update(SESSION_ID, "appointment-id", {
      status: "concluida",
      financeiro: { valor: 220, formaPagamento: "pix", status: "pago" },
    });

    const falta = createAppointmentService({
      ...base,
      appointments: appointmentsMock({
        updateAppointment: async () =>
          appointmentRecord({ status: "falta" }),
      }),
    });
    const resultadoFalta = await falta.update(SESSION_ID, "appointment-id", {
      status: "falta",
    });
    expect(resultadoFalta.success).toBe(true);
    // Marcar a falta é uma ação do nutricionista, não um evento para
    // avisá-lo: nenhuma notificação é criada (ver docs/decisoes.md).
    expect(criadas).toHaveLength(0);
  });

  it("usa a categoria Retorno para consulta de retorno", async () => {
    const created: Array<unknown> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        updateAppointment: async () =>
          appointmentRecord({
            status: "concluida",
            tipoConsulta: "consulta_de_retorno",
          }),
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
      lancamentos: lancamentosMock({
        createLancamento: async (_ownerId, data) => {
          created.push(data);
          return lancamentoRecord();
        },
      }),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      status: "concluida",
      financeiro: { valor: 150, formaPagamento: "dinheiro", status: "pendente" },
    });

    expect(result.success).toBe(true);
    const sent = created[0] as { descricao: string; categoria: string };
    expect(sent.descricao).toBe("Consulta de retorno");
    expect(sent.categoria).toBe("Retorno");
  });

  it("não cria lançamento ao concluir atendimento hospitalar", async () => {
    const created: Array<unknown> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        updateAppointment: async () =>
          appointmentRecord({
            status: "concluida",
            atendimento: "hospitalar",
          }),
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
      lancamentos: lancamentosMock({
        createLancamento: async (_ownerId, data) => {
          created.push(data);
          return lancamentoRecord();
        },
      }),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      status: "concluida",
      financeiro: { valor: 220, formaPagamento: "pix", status: "pago" },
    });

    expect(result.success).toBe(true);
    expect(created).toHaveLength(0);
  });

  it("não duplica o lançamento ao reconcluir uma consulta que já tem lançamento", async () => {
    const created: Array<unknown> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        updateAppointment: async () =>
          appointmentRecord({ status: "concluida" }),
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
      lancamentos: lancamentosMock({
        findLancamentoByAgendamento: async () => lancamentoRecord(),
        createLancamento: async (_ownerId, data) => {
          created.push(data);
          return lancamentoRecord();
        },
      }),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      status: "concluida",
      financeiro: { valor: 220, formaPagamento: "pix", status: "pago" },
    });

    expect(result.success).toBe(true);
    expect(created).toHaveLength(0);
  });

  it("não cria lançamento quando conclui sem os dados financeiros", async () => {
    const created: Array<unknown> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        updateAppointment: async () =>
          appointmentRecord({ status: "concluida" }),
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
      lancamentos: lancamentosMock({
        createLancamento: async (_ownerId, data) => {
          created.push(data);
          return lancamentoRecord();
        },
      }),
      settings: settingsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      status: "concluida",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.lancamento).toBeNull();
    expect(created).toHaveLength(0);
  });
});

describe("appointmentService.remove", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock(),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.remove(SESSION_ID, "appointment-id");

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando nada foi apagado", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        findAppointment: async () => appointmentRecord({ status: "cancelada" }),
        deleteAppointment: async () => false,
      }),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.remove(SESSION_ID, "appointment-id");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("apaga o agendamento cancelado e responde sucesso", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        findAppointment: async () => appointmentRecord({ status: "cancelada" }),
      }),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.remove(SESSION_ID, "appointment-id");

    expect(result).toEqual({ success: true });
  });

  it.each(["aguardando_confirmacao", "confirmada", "concluida", "falta"] as const)(
    "rejeita a exclusão de consulta com status %s",
    async (status) => {
      const deleteAppointment = vi.fn(async () => true);
      const service = createAppointmentService({
        sessions: sessionsMock(OWNER_ID),
        appointments: appointmentsMock({
          findAppointment: async () => appointmentRecord({ status }),
          deleteAppointment,
        }),
        patients: patientsMock(),
        lancamentos: lancamentosMock(),
        settings: settingsMock(),
      });

      const result = await service.remove(SESSION_ID, "appointment-id");

      expect(result).toEqual({ success: false, reason: "NAO_CANCELADA" });
      expect(deleteAppointment).not.toHaveBeenCalled();
    }
  );
});

describe("appointmentService.remove em modo persona", () => {
  function serviceEmPersona(
    overrides: {
      appointments?: Partial<AppointmentRepository>;
      sessionsOwner?: string | null;
    } = {}
  ) {
    return createAppointmentService({
      sessions: sessionsMock(overrides.sessionsOwner ?? ADMIN_ID),
      appointments: appointmentsMock(overrides.appointments),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock(),
    });
  }

  it("admin em persona exclui consulta confirmada, sem passar pelo cancelamento", async () => {
    const deleteAppointment = vi.fn(async () => true);
    const service = serviceEmPersona({
      appointments: {
        findAppointment: async () =>
          appointmentRecord({ status: "confirmada", nutricionistaId: ALVO_ID }),
        deleteAppointment,
      },
    });

    const result = await service.remove(SESSION_ID, "appointment-id", ALVO_ID);

    expect(result).toEqual({ success: true });
    expect(deleteAppointment).toHaveBeenCalledWith(ALVO_ID, "appointment-id");
  });

  it.each(["aguardando_confirmacao", "confirmada", "concluida", "falta"] as const)(
    "admin em persona exclui consulta com status %s",
    async (status) => {
      const service = serviceEmPersona({
        appointments: {
          findAppointment: async () =>
            appointmentRecord({ status, nutricionistaId: ALVO_ID }),
        },
      });

      const result = await service.remove(SESSION_ID, "appointment-id", ALVO_ID);

      expect(result).toEqual({ success: true });
    }
  );

  it("rejeita persona quando quem chama não é administrador", async () => {
    const deleteAppointment = vi.fn(async () => true);
    const service = serviceEmPersona({
      sessionsOwner: OWNER_ID,
      appointments: {
        findAppointment: async () =>
          appointmentRecord({ status: "confirmada", nutricionistaId: ALVO_ID }),
        deleteAppointment,
      },
    });

    const result = await service.remove(SESSION_ID, "appointment-id", ALVO_ID);

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
    expect(deleteAppointment).not.toHaveBeenCalled();
  });

  it("rejeita persona com alvo inexistente", async () => {
    const deleteAppointment = vi.fn(async () => true);
    const service = serviceEmPersona({
      appointments: {
        findAppointment: async () => appointmentRecord({ status: "confirmada" }),
        deleteAppointment,
      },
    });

    const result = await service.remove(
      SESSION_ID,
      "appointment-id",
      "00000000-0000-4000-8000-000000000099"
    );

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
    expect(deleteAppointment).not.toHaveBeenCalled();
  });

  it("rejeita persona como si mesmo", async () => {
    const deleteAppointment = vi.fn(async () => true);
    const service = serviceEmPersona({
      appointments: {
        findAppointment: async () => appointmentRecord({ status: "confirmada" }),
        deleteAppointment,
      },
    });

    const result = await service.remove(SESSION_ID, "appointment-id", ADMIN_ID);

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
    expect(deleteAppointment).not.toHaveBeenCalled();
  });

  it("rejeita persona com alvo administrador", async () => {
    const deleteAppointment = vi.fn(async () => true);
    const service = serviceEmPersona({
      appointments: {
        findAppointment: async () => appointmentRecord({ status: "confirmada" }),
        deleteAppointment,
      },
    });

    const result = await service.remove(
      SESSION_ID,
      "appointment-id",
      OUTRO_ADMIN_ID
    );

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
    expect(deleteAppointment).not.toHaveBeenCalled();
  });

  it("rejeita persona com header inválido (não é UUID)", async () => {
    const deleteAppointment = vi.fn(async () => true);
    const service = serviceEmPersona({
      appointments: {
        findAppointment: async () => appointmentRecord({ status: "confirmada" }),
        deleteAppointment,
      },
    });

    const result = await service.remove(SESSION_ID, "appointment-id", "nao-um-uuid");

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
    expect(deleteAppointment).not.toHaveBeenCalled();
  });

  it("sem o repositório de nutricionistas, a persona é rejeitada", async () => {
    const deleteAppointment = vi.fn(async () => true);
    const service = createAppointmentService({
      sessions: sessionsMock(ADMIN_ID),
      appointments: appointmentsMock({
        findAppointment: async () => appointmentRecord({ status: "confirmada" }),
        deleteAppointment,
      }),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
    });

    const result = await service.remove(SESSION_ID, "appointment-id", ALVO_ID);

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
    expect(deleteAppointment).not.toHaveBeenCalled();
  });

  it("responde NOT_FOUND quando a consulta não é do nutricionista-alvo", async () => {
    const service = serviceEmPersona({
      appointments: {
        findAppointment: async () => null,
      },
    });

    const result = await service.remove(SESSION_ID, "appointment-id", ALVO_ID);

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });
});

describe("appointmentService.create/update em modo persona", () => {
  function serviceEmPersona(
    overrides: {
      appointments?: Partial<AppointmentRepository>;
      patients?: Partial<PatientRepository>;
      sessionsOwner?: string | null;
    } = {},
  ) {
    return createAppointmentService({
      sessions: sessionsMock(overrides.sessionsOwner ?? ADMIN_ID),
      appointments: appointmentsMock(overrides.appointments),
      patients: patientsMock(overrides.patients),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock(),
    });
  }

  it("cria a consulta em nome do alvo", async () => {
    const createAppointment = vi.fn(async () =>
      appointmentRecord({ nutricionistaId: ALVO_ID }),
    );
    const createPatient = vi.fn(async () =>
      patientRecord({ nutricionistaId: ALVO_ID }),
    );
    const service = serviceEmPersona({
      appointments: { createAppointment },
      patients: { createPatient },
    });

    const result = await service.create(SESSION_ID, createInput(), ALVO_ID);

    expect(result.success).toBe(true);
    // O paciente novo é cadastrado para o alvo (não para o admin) e a
    // consulta nasce vinculada a ele.
    expect(createPatient).toHaveBeenCalledWith(
      ALVO_ID,
      expect.objectContaining({ nome: "Maria Silva", status: "ativo" }),
    );
    expect(createAppointment).toHaveBeenCalledWith(
      ALVO_ID,
      "patient-id",
      expect.objectContaining({ pacienteNome: "Maria Silva" }),
    );
  });

  it("atualiza o status da consulta do alvo", async () => {
    const updateAppointment = vi.fn(async () =>
      appointmentRecord({ nutricionistaId: ALVO_ID, status: "concluida" }),
    );
    const service = serviceEmPersona({
      appointments: {
        findAppointment: async () =>
          appointmentRecord({
            nutricionistaId: ALVO_ID,
            status: "confirmada",
            pacienteId: null,
          }),
        updateAppointment,
      },
    });

    const result = await service.update(
      SESSION_ID,
      "appointment-id",
      { status: "concluida" },
      ALVO_ID,
    );

    expect(result.success).toBe(true);
    expect(updateAppointment).toHaveBeenCalledWith(
      ALVO_ID,
      "appointment-id",
      expect.objectContaining({ status: "concluida" }),
    );
  });

  it("rejeita a criação quando quem chama não é administrador", async () => {
    const service = serviceEmPersona({ sessionsOwner: OWNER_ID });

    const result = await service.create(SESSION_ID, createInput(), ALVO_ID);

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
  });
});

describe("appointmentService.list em modo persona", () => {
  it("lista os agendamentos do nutricionista-alvo", async () => {
    const listAppointments = vi.fn(async () => [appointmentRecord()]);
    const service = createAppointmentService({
      sessions: sessionsMock(ADMIN_ID),
      appointments: appointmentsMock({ listAppointments }),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.list(SESSION_ID, ALVO_ID);

    expect(result.success).toBe(true);
    expect(listAppointments).toHaveBeenCalledWith(ALVO_ID);
  });

  it("rejeita a listagem quando a persona é inválida", async () => {
    const listAppointments = vi.fn(async () => [appointmentRecord()]);
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({ listAppointments }),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock(),
    });

    const result = await service.list(SESSION_ID, ALVO_ID);

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
    expect(listAppointments).not.toHaveBeenCalled();
  });
});

describe("appointmentService — auditoria", () => {
  function serviceWithAudit(overrides: {
    appointments?: Partial<AppointmentRepository>;
    patients?: Partial<PatientRepository>;
    lancamentos?: Partial<FinanceRepository>;
  } = {}) {
    const record = vi.fn(async () => {});
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(overrides.appointments),
      patients: patientsMock(overrides.patients),
      lancamentos: lancamentosMock(overrides.lancamentos),
      settings: settingsMock(),
      audit: { record },
    });
    return { service, record };
  }

  const detalhe = "Maria Silva — 10/12/2026 às 09:00 (Primeira consulta, Aguardando confirmação)";

  it("registra a criação da consulta com paciente, data e horário", async () => {
    const { service, record } = serviceWithAudit();

    const result = await service.create(SESSION_ID, createInput());
    expect(result.success).toBe(true);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "CONSULTA_CRIADA",
      entidade: "consulta",
      entidadeId: "appointment-id",
      detalhes: detalhe,
    });
  });

  it("registra a atualização e inclui a receita gerada ao concluir", async () => {
    const { service, record } = serviceWithAudit({
      appointments: {
        updateAppointment: async () => appointmentRecord({ status: "concluida" }),
      },
      patients: {
        findPatientOwner: async () => ({
          id: "patient-id",
          nome: "Maria Silva",
          contato: "maria@example.com",
          dataNascimento: "1990-05-20",
          sexo: "F",
          status: "ativo",
        }),
      },
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      status: "concluida",
      financeiro: { valor: 220, formaPagamento: "pix", status: "pago" },
    } as AppointmentUpdateInput);
    expect(result.success).toBe(true);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "CONSULTA_ATUALIZADA",
      entidade: "consulta",
      entidadeId: "appointment-id",
      detalhes: "Maria Silva — 10/12/2026 às 09:00 (Primeira consulta, Concluída) — receita R$ 220,00 gerada",
    });
  });

  it("registra a exclusão da consulta cancelada", async () => {
    const { service, record } = serviceWithAudit({
      appointments: {
        findAppointment: async () => appointmentRecord({ status: "cancelada" }),
      },
    });

    await service.remove(SESSION_ID, "appointment-id");
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "CONSULTA_EXCLUIDA",
      entidade: "consulta",
      entidadeId: "appointment-id",
      detalhes: "Maria Silva — 10/12/2026 às 09:00 (Primeira consulta, Cancelada)",
    });
  });

  it("não registra auditoria quando a exclusão é rejeitada", async () => {
    const { service, record } = serviceWithAudit();

    const result = await service.remove(SESSION_ID, "appointment-id");
    expect(result).toEqual({ success: false, reason: "NAO_CANCELADA" });
    expect(record).not.toHaveBeenCalled();
  });

  it("registra a exclusão em persona com ator admin, alvo no detalhe e código próprio", async () => {
    const record = vi.fn(async () => {});
    const service = createAppointmentService({
      sessions: sessionsMock(ADMIN_ID),
      appointments: appointmentsMock({
        findAppointment: async () =>
          appointmentRecord({ status: "confirmada", nutricionistaId: ALVO_ID }),
      }),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock(),
      audit: { record },
    });

    const result = await service.remove(SESSION_ID, "appointment-id", ALVO_ID);
    expect(result).toEqual({ success: true });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: ADMIN_ID,
      acao: "CONSULTA_EXCLUIDA_EM_PERSONA",
      entidade: "consulta",
      entidadeId: "appointment-id",
      detalhes:
        "Maria Silva — 10/12/2026 às 09:00 (Primeira consulta, Confirmada) — em modo persona, em nome de Ana Souza",
    });
  });

  it("não registra auditoria quando a exclusão em persona é rejeitada", async () => {
    const record = vi.fn(async () => {});
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        findAppointment: async () => appointmentRecord({ status: "confirmada" }),
      }),
      patients: patientsMock(),
      lancamentos: lancamentosMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock(),
      audit: { record },
    });

    const result = await service.remove(SESSION_ID, "appointment-id", ALVO_ID);
    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
    expect(record).not.toHaveBeenCalled();
  });
});
