// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  DEFAULT_SETTINGS,
  type AppointmentRecord,
} from "@salgaapp/shared";
import { useHeaderStore } from "../../../stores/header-store";
import { useSettingsStore } from "../../../stores/settings-store";
import { getWeekDates } from "../../../utils/date";
import AgendaPage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

const searchParamsState = { value: "" };

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(searchParamsState.value),
}));

/** Datas da semana atual (domingo a sábado), como o hook da página. */
function semanaAtual(): string[] {
  const hoje = new Date().toLocaleDateString("en-CA");
  return getWeekDates(hoje, "domingo");
}

function agendamento(
  overrides: Partial<AppointmentRecord> & { id: string },
): AppointmentRecord {
  return {
    nutricionistaId: "nutri-1",
    pacienteId: "paciente-1",
    pacienteNome: "Paciente",
    data: semanaAtual()[0]!,
    horario: "09:00",
    duracao: 50,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "confirmada",
    criadoEm: new Date(),
    atualizadoEm: new Date(),
    ...overrides,
  };
}

function agendamentosExemplo(): AppointmentRecord[] {
  const semana = semanaAtual();
  return [
    agendamento({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      pacienteNome: "Ana Confirmada",
      atendimento: "particular",
      status: "confirmada",
      data: semana[0]!,
      horario: "09:00",
    }),
    agendamento({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      pacienteNome: "Bruno Falta",
      atendimento: "hospitalar",
      status: "falta",
      data: semana[1]!,
      horario: "10:00",
    }),
    agendamento({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      pacienteNome: "Carla Falta",
      atendimento: "particular",
      status: "falta",
      data: semana[2]!,
      horario: "11:00",
    }),
  ];
}

beforeEach(() => {
  vi.clearAllMocks();
  searchParamsState.value = "";
  useHeaderStore.getState().reset();
  useSettingsStore.setState({ settings: null });
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url === "/appointments") {
      return { agendamentos: agendamentosExemplo() };
    }
    if (url === "/me/settings") {
      return {
        configuracoes: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "domingo" },
      };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
});

async function renderAgenda() {
  render(<AgendaPage />);
  await waitFor(() => {
    expect(screen.getByText("Ana Confirmada")).toBeInTheDocument();
  });
}

describe("AgendaPage — filtros do calendário", () => {
  it("mostra os atendimentos da semana sem filtro", async () => {
    await renderAgenda();
    expect(screen.getByText("Bruno Falta")).toBeInTheDocument();
    expect(screen.getByText("Carla Falta")).toBeInTheDocument();
  });

  it("o filtro de status mostra só as faltas", async () => {
    await renderAgenda();
    fireEvent.change(screen.getByLabelText("Filtrar status da consulta"), {
      target: { value: "falta" },
    });
    expect(screen.queryByText("Ana Confirmada")).not.toBeInTheDocument();
    expect(screen.getByText("Bruno Falta")).toBeInTheDocument();
    expect(screen.getByText("Carla Falta")).toBeInTheDocument();
  });

  it("o filtro de modalidade mostra só os particulares", async () => {
    await renderAgenda();
    fireEvent.change(screen.getByLabelText("Filtrar modalidade"), {
      target: { value: "particular" },
    });
    expect(screen.getByText("Ana Confirmada")).toBeInTheDocument();
    expect(screen.queryByText("Bruno Falta")).not.toBeInTheDocument();
    expect(screen.getByText("Carla Falta")).toBeInTheDocument();
  });

  it("o cartão de faltas aplica o filtro de falta", async () => {
    await renderAgenda();
    fireEvent.click(
      screen.getByRole("button", { name: /Faltas para revisar/ }),
    );
    expect(screen.queryByText("Ana Confirmada")).not.toBeInTheDocument();
    expect(screen.getByText("Bruno Falta")).toBeInTheDocument();
    expect(screen.getByText("Carla Falta")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Filtrar status da consulta") as HTMLSelectElement,
    ).toHaveValue("falta");
  });

  it("aplica o filtro de status vindo da query string (?status=falta)", async () => {
    searchParamsState.value = "status=falta";
    render(<AgendaPage />);
    await waitFor(() => {
      expect(screen.getByText("Bruno Falta")).toBeInTheDocument();
    });
    expect(screen.queryByText("Ana Confirmada")).not.toBeInTheDocument();
    expect(screen.getByText("Carla Falta")).toBeInTheDocument();
  });

  it("ignora valor inválido na query string e mostra tudo", async () => {
    searchParamsState.value = "status=inexistente";
    render(<AgendaPage />);
    await waitFor(() => {
      expect(screen.getByText("Ana Confirmada")).toBeInTheDocument();
    });
    expect(screen.getByText("Bruno Falta")).toBeInTheDocument();
  });

  it("limpar os filtros restaura a lista da semana", async () => {
    await renderAgenda();
    fireEvent.change(screen.getByLabelText("Filtrar status da consulta"), {
      target: { value: "falta" },
    });
    expect(screen.queryByText("Ana Confirmada")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Limpar/ }));
    expect(screen.getByText("Ana Confirmada")).toBeInTheDocument();
    expect(screen.getByText("Bruno Falta")).toBeInTheDocument();
  });
});
