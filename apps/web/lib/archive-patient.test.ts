import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AppointmentRecord } from "@salgaapp/shared";
import {
  archivePatient,
  archiveSuccessMessage,
  filterFutureAppointments,
  isFutureAppointment,
  listFutureAppointments,
  restorePatient,
} from "./archive-patient";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("./api", () => ({
  apiRequest: apiMock.apiRequest,
}));

function appointment(
  overrides: Partial<AppointmentRecord> = {},
): AppointmentRecord {
  return {
    id: "appointment-id",
    nutricionistaId: "owner-id",
    pacienteId: "patient-id",
    pacienteNome: "Maria Silva",
    data: "2027-01-15",
    horario: "09:00",
    duracao: 60,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "confirmada",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

// Data fixa para os testes de "futuro": 10/12/2026 às 14:00 (horário local).
const NOW = new Date(2026, 11, 10, 14, 0, 0);

describe("isFutureAppointment", () => {
  it("aceita consulta confirmada em data futura", () => {
    expect(isFutureAppointment(appointment(), NOW)).toBe(true);
  });

  it("aceita consulta aguardando confirmação", () => {
    expect(
      isFutureAppointment(
        appointment({ status: "aguardando_confirmacao" }),
        NOW,
      ),
    ).toBe(true);
  });

  it("rejeita consulta de hoje em horário já passado", () => {
    expect(
      isFutureAppointment(
        appointment({ data: "2026-12-10", horario: "09:00" }),
        NOW,
      ),
    ).toBe(false);
  });

  it("aceita consulta de hoje em horário ainda por vir", () => {
    expect(
      isFutureAppointment(
        appointment({ data: "2026-12-10", horario: "15:00" }),
        NOW,
      ),
    ).toBe(true);
  });

  it("rejeita consulta passada, concluída, com falta ou cancelada", () => {
    expect(
      isFutureAppointment(
        appointment({ data: "2026-12-01", status: "concluida" }),
        NOW,
      ),
    ).toBe(false);
    expect(
      isFutureAppointment(appointment({ status: "falta" }), NOW),
    ).toBe(false);
    expect(
      isFutureAppointment(appointment({ status: "cancelada" }), NOW),
    ).toBe(false);
  });
});

describe("filterFutureAppointments", () => {
  it("filtra por paciente e ordena por data e horário", () => {
    const items = [
      appointment({ id: "a2", data: "2027-01-20", horario: "10:00" }),
      appointment({ id: "a1", data: "2027-01-15", horario: "09:00" }),
      appointment({ id: "outro", pacienteId: "other-id" }),
      appointment({ id: "passada", data: "2026-12-01", status: "falta" }),
    ];

    expect(filterFutureAppointments(items, "patient-id", NOW)).toEqual([
      expect.objectContaining({ id: "a1" }),
      expect.objectContaining({ id: "a2" }),
    ]);
  });
});

describe("listFutureAppointments e archivePatient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lista as consultas futuras do paciente a partir de /appointments", async () => {
    apiMock.apiRequest.mockResolvedValue({
      agendamentos: [
        appointment({ id: "futura" }),
        appointment({ id: "outro", pacienteId: "other-id" }),
      ],
    });

    const result = await listFutureAppointments("patient-id");

    expect(apiMock.apiRequest).toHaveBeenCalledWith("/appointments");
    expect(result).toEqual([expect.objectContaining({ id: "futura" })]);
  });

  it("arquiva com POST sem corpo e devolve a contagem de canceladas", async () => {
    apiMock.apiRequest.mockResolvedValue({
      status: "ok",
      consultasCanceladas: 2,
    });

    const result = await archivePatient("patient-id");

    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/patients/patient-id/archive",
      { method: "POST" },
    );
    expect(result).toEqual({ status: "ok", consultasCanceladas: 2 });
  });
});

describe("archiveSuccessMessage", () => {
  it("sem consultas canceladas, só confirma o arquivamento", () => {
    expect(archiveSuccessMessage(0)).toBe("Paciente arquivado.");
  });

  it("com uma consulta, usa o singular", () => {
    expect(archiveSuccessMessage(1)).toBe(
      "Paciente arquivado. 1 consulta futura foi cancelada.",
    );
  });

  it("com várias consultas, usa o plural", () => {
    expect(archiveSuccessMessage(3)).toBe(
      "Paciente arquivado. 3 consultas futuras foram canceladas.",
    );
  });
});

describe("restorePatient", () => {
  it("chama o POST de restore e devolve o paciente atualizado", async () => {
    apiMock.apiRequest.mockResolvedValue({
      paciente: { id: "patient-1", arquivadoEm: null },
    });

    const result = await restorePatient("patient-1");

    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/patients/patient-1/restore",
      { method: "POST" },
    );
    expect(result.paciente.arquivadoEm).toBeNull();
  });
});
