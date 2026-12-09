// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AppointmentRecord, PatientListRecord, PatientRecord } from "@salgaapp/shared";
import { DEFAULT_SETTINGS } from "@salgaapp/shared";
import { FormsNewAppointment } from "./forms-appointment";
import { useAppointmentContext } from "../../stores/appointment-store";
import { useSettingsStore } from "../../stores/settings-store";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

// Paciente do seed (apps/api/prisma/seed.ts): nascimento em AAAA-MM-DD.
const MARIANA_ID = "20000000-0000-4000-8000-000000000001";

function marianaRecord(): PatientRecord {
  return {
    id: MARIANA_ID,
    cpf: null,
    nutricionistaId: "10000000-0000-4000-8000-000000000001",
    nome: "Mariana Costa",
    dataNascimento: "1992-04-18",
    sexo: "F",
    contato: "(11) 99999-1001",
    email: "mariana@example.local",
    telefone: "(11) 99999-1001",
    metaPesoKg: null,
    metaPesoData: null,
    arquivadoEm: null,
    status: "ativo",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
  };
}

function marianaList(): PatientListRecord {
  return {
    ...marianaRecord(),
    agendamentos: { proximo: null, ultimo: null },
  };
}

function appointmentRecord(): AppointmentRecord {
  return {
    id: "70000000-0000-4000-8000-000000000099",
    nutricionistaId: "10000000-0000-4000-8000-000000000001",
    pacienteId: MARIANA_ID,
    pacienteNome: "Mariana Costa",
    data: "2026-12-10",
    horario: "14:00",
    duracao: 45,
    atendimento: "particular",
    tipoConsulta: "consulta_de_retorno",
    local: "consultorio",
    note: null,
    status: "aguardando_confirmacao",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
  };
}

/** Próximo dia útil (seg–sex), em AAAA-MM-DD local — dentro do expediente padrão. */
function proximoDiaUtil(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  while (date.getDay() === 0 || date.getDay() === 6) {
    date.setDate(date.getDate() + 1);
  }
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

describe("FormsNewAppointment — agendar paciente do seed", () => {
  const posted: unknown[] = [];

  beforeEach(() => {
    posted.length = 0;
    apiMock.apiRequest.mockReset();
    apiMock.apiRequest.mockImplementation(async (path: string, config?: { method?: string; data?: unknown }) => {
      if (path.startsWith("/patients")) {
        return { pacientes: { items: [marianaList()], total: 1, page: 1, pageSize: 10 } };
      }
      if (path === "/me/settings") {
        return { configuracoes: DEFAULT_SETTINGS };
      }
      if (path === "/appointments" && config?.method === "POST") {
        posted.push(config.data);
        return { agendamento: appointmentRecord() };
      }
      throw new Error(`rota não mockada: ${path}`);
    });
    useSettingsStore.getState().setSettings(DEFAULT_SETTINGS);
    useAppointmentContext.getState().clearPatient();
  });

  function preencherData(container: HTMLElement) {
    const dateInput = container.querySelector("#appointment-date-input") as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: proximoDiaUtil() } });
  }

  it("agendar paciente selecionado no autocomplete envia nascimento ISO e pacienteId", async () => {
    const onClose = vi.fn();
    const { container } = render(<FormsNewAppointment onClose={onClose} />);

    fireEvent.change(screen.getByPlaceholderText("Ex.: Ana Carolina Souza"), {
      target: { value: "Mariana" },
    });
    const suggestion = await screen.findByRole("button", { name: "Mariana Costa" }, { timeout: 5000 });
    fireEvent.click(suggestion);

    // Regressão: toISODate("1992-04-18") devolvia null (só entende
    // DD/MM/AAAA) e o nascimento ia nulo no payload — a API respondia
    // DADOS_INVALIDOS ("Os dados enviados são inválidos") ao agendar
    // qualquer paciente existente.
    const birthInput = container.querySelector("#appointment-birthdate-input") as HTMLInputElement;
    expect(birthInput.value).toBe("1992-04-18");

    preencherData(container);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar à agenda/ }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      paciente: "Mariana Costa",
      pacienteId: MARIANA_ID,
      dataNascimento: "1992-04-18",
      sexo: "F",
      contato: "(11) 99999-1001",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("agendar a partir da ficha do paciente envia pacienteId e nascimento sem voltar um dia", async () => {
    // Regressão: o fluxo da lista de pacientes preenchia nome/nascimento/
    // sexo/contato mas nunca o pacienteId (payload com "" — UUID inválido),
    // e convertia o nascimento com `new Date(iso).toLocaleDateString`,
    // que em America/Sao_Paulo voltava um dia (1992-04-17).
    useAppointmentContext.getState().setPatient(marianaRecord());
    const onClose = vi.fn();
    const { container } = render(<FormsNewAppointment onClose={onClose} />);

    const birthInput = container.querySelector("#appointment-birthdate-input") as HTMLInputElement;
    expect(birthInput.value).toBe("1992-04-18");

    preencherData(container);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar à agenda/ }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      paciente: "Mariana Costa",
      pacienteId: MARIANA_ID,
      dataNascimento: "1992-04-18",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("agendar paciente novo (sem seleção) não envia pacienteId vazio", async () => {
    const onClose = vi.fn();
    const { container } = render(<FormsNewAppointment onClose={onClose} />);

    fireEvent.change(screen.getByPlaceholderText("Ex.: Ana Carolina Souza"), {
      target: { value: "Novo Paciente" },
    });
    fireEvent.change(screen.getByLabelText(/Contato Principal/), {
      target: { value: "(11) 99999-1999" },
    });
    preencherData(container);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar à agenda/ }));

    await waitFor(() => expect(posted).toHaveLength(1));
    const payload = posted[0] as Record<string, unknown>;
    expect(payload.paciente).toBe("Novo Paciente");
    expect(payload).not.toHaveProperty("pacienteId");
    expect(onClose).toHaveBeenCalled();
  });
});
