import { describe, expect, it } from "vitest";
import type {
  AppointmentCreateInput,
  AppointmentRecord,
  AppointmentUpdateInput,
  PatientRecord,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import { createAppointmentService } from "./appointmentService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";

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
    findConflicts: async () => [],
    findSummaryByPatientIds: async () => new Map(),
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
    ...overrides,
  };
}

describe("appointmentService.list", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock(),
      patients: patientsMock(),
    });

    const result = await service.list(SESSION_ID);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve os agendamentos do nutricionista", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(),
      patients: patientsMock(),
    });

    const result = await service.list(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.pacienteNome).toBe("Maria Silva");
  });
});

describe("appointmentService.create", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock(),
      patients: patientsMock(),
    });

    const result = await service.create(SESSION_ID, createInput());

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde SCHEDULE_CONFLICT quando há agendamento no mesmo horário", async () => {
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
      patients: patientsMock(),
    });

    const result = await service.create(SESSION_ID, createInput());

    expect(result).toEqual({ success: false, reason: "SCHEDULE_CONFLICT" });
  });

  it("responde PATIENT_NOT_FOUND quando o paciente não pertence ao nutricionista", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(),
      patients: patientsMock({ findPatientOwner: async () => null }),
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

  it("cria o agendamento sem paciente quando nenhum id é informado", async () => {
    const created: Array<{ patientId: string | null }> = [];
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({
        createAppointment: async (_ownerId, patientId) => {
          created.push({ patientId });
          return appointmentRecord({ pacienteId: null });
        },
      }),
      patients: patientsMock(),
    });

    const result = await service.create(SESSION_ID, createInput());

    expect(result.success).toBe(true);
    expect(created[0]?.patientId).toBeNull();
  });
});

describe("appointmentService.update", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock(),
      patients: patientsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {});

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando o agendamento não existe", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({ findAppointment: async () => null }),
      patients: patientsMock(),
    });

    const result = await service.update(SESSION_ID, "appointment-id", {});

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("responde PATIENT_NOT_FOUND quando o paciente vinculado não pertence ao nutricionista", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(),
      patients: patientsMock({ findPatientOwner: async () => null }),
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
    });

    const result = await service.update(SESSION_ID, "appointment-id", {
      horario: "10:00",
    });

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });
});

describe("appointmentService.remove", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(null),
      appointments: appointmentsMock(),
      patients: patientsMock(),
    });

    const result = await service.remove(SESSION_ID, "appointment-id");

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("responde NOT_FOUND quando nada foi apagado", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock({ deleteAppointment: async () => false }),
      patients: patientsMock(),
    });

    const result = await service.remove(SESSION_ID, "appointment-id");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("apaga o agendamento e responde sucesso", async () => {
    const service = createAppointmentService({
      sessions: sessionsMock(OWNER_ID),
      appointments: appointmentsMock(),
      patients: patientsMock(),
    });

    const result = await service.remove(SESSION_ID, "appointment-id");

    expect(result).toEqual({ success: true });
  });
});
