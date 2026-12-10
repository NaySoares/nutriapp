// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  AppointmentRecord,
  PatientListRecord,
} from "@salgaapp/shared";
import PatientsPage from "./page";

const { apiMock, toastMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  toastMock: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: toastMock,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

function paciente(
  overrides: Partial<PatientListRecord> = {},
): PatientListRecord {
  return {
    id: "patient-1",
    cpf: null,
    nutricionistaId: "owner-id",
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
    agendamentos: { proximo: null, ultimo: null },
    ...overrides,
  };
}

function agendamento(
  overrides: Partial<AppointmentRecord> = {},
): AppointmentRecord {
  return {
    id: "appointment-1",
    nutricionistaId: "owner-id",
    pacienteId: "patient-1",
    pacienteNome: "Maria Silva",
    data: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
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

// Estado da API mockada, ajustado por teste antes do render.
let pacientesMock: PatientListRecord[];
let agendamentosMock: AppointmentRecord[];
let archiveRejects: Error | null;

beforeEach(() => {
  vi.clearAllMocks();
  pacientesMock = [paciente()];
  agendamentosMock = [agendamento()];
  archiveRejects = null;
  apiMock.apiRequest.mockImplementation(
    async (url: string, config?: { method?: string }) => {
      if (url === "/patients") {
        return {
          pacientes: {
            items: pacientesMock,
            total: pacientesMock.length,
            page: 1,
            pageSize: 10,
          },
        };
      }
      if (url === "/appointments") {
        return { agendamentos: agendamentosMock };
      }
      if (url === "/patients/patient-1/archive" && config?.method === "POST") {
        if (archiveRejects) throw archiveRejects;
        const futuras = agendamentosMock.filter(
          (item) =>
            item.pacienteId === "patient-1" &&
            item.status !== "cancelada" &&
            item.status !== "concluida" &&
            item.status !== "falta",
        );
        return { status: "ok", consultasCanceladas: futuras.length };
      }
      throw new Error(`URL não mockada: ${url}`);
    },
  );
});

async function abrirDialogoArquivamento() {
  render(<PatientsPage />);
  await screen.findByRole("button", {
    name: "Arquivar paciente Maria Silva",
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Arquivar paciente Maria Silva" }),
  );
  await screen.findByRole("dialog");
}

describe("PatientsPage — arquivamento", () => {
  it("não tem mais o botão falso de deletar: o botão é Arquivar e não chama alert", async () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    render(<PatientsPage />);

    await screen.findByText("Maria Silva");
    expect(
      screen.queryByRole("button", { name: /Deletar paciente/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Arquivar paciente Maria Silva" }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Arquivar paciente Maria Silva" }),
    );
    await screen.findByRole("dialog");
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("lista as consultas futuras no aviso de cancelamento", async () => {
    await abrirDialogoArquivamento();

    expect(
      screen.getByRole("heading", { name: "Arquivar Maria Silva?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 consulta futura será cancelada:"),
    ).toBeInTheDocument();
    expect(screen.getByText(/09:00/)).toBeInTheDocument();
    expect(screen.getByText(/Confirmada/)).toBeInTheDocument();
  });

  it("confirma o arquivamento, chama o POST e tira o paciente da lista", async () => {
    await abrirDialogoArquivamento();

    fireEvent.click(
      screen.getByRole("button", { name: "Arquivar paciente" }),
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/patients/patient-1/archive",
        { method: "POST" },
      );
    });
    expect(toastMock.success).toHaveBeenCalledWith(
      "Paciente arquivado. 1 consulta futura foi cancelada.",
    );
    expect(
      screen.queryByRole("button", {
        name: "Arquivar paciente Maria Silva",
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("sem consultas futuras, avisa que não há nada para cancelar", async () => {
    agendamentosMock = [];
    render(<PatientsPage />);
    await screen.findByRole("button", {
      name: "Arquivar paciente Maria Silva",
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Arquivar paciente Maria Silva" }),
    );

    await screen.findByRole("dialog");
    expect(
      screen.getByText("Nenhuma consulta futura para cancelar."),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Arquivar paciente" }),
    );
    await waitFor(() => {
      expect(toastMock.success).toHaveBeenCalledWith("Paciente arquivado.");
    });
  });

  it("erro da API mostra toast de erro e mantém o paciente na lista", async () => {
    archiveRejects = new Error("Falha ao arquivar.");
    await abrirDialogoArquivamento();

    fireEvent.click(
      screen.getByRole("button", { name: "Arquivar paciente" }),
    );

    await waitFor(() => {
      expect(toastMock.error).toHaveBeenCalledWith("Falha ao arquivar.");
    });
    expect(
      screen.getByRole("button", { name: "Arquivar paciente Maria Silva" }),
    ).toBeInTheDocument();
  });
});
