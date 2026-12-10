// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { toast } from "sonner";
import {
  DEFAULT_SETTINGS,
  type AppointmentRecord,
} from "@salgaapp/shared";
import { useHeaderStore } from "../../../stores/header-store";
import { usePersonaStore } from "../../../stores/persona-store";
import { useSettingsStore } from "../../../stores/settings-store";
import { getWeekDates } from "../../../utils/date";
import AgendaPage from "./page";

const { apiMock, confirmarMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  confirmarMock: vi.fn(async () => true),
}));

const searchParamsState = { value: "" };

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

// A confirmação dupla abre um modal pelo ModalHost (não renderizado
// aqui): o teste controla a resposta diretamente.
vi.mock("../../../lib/persona", () => ({
  confirmarAcaoEmPersona: confirmarMock,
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
    agendamento({
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      pacienteNome: "Daniela Cancelada",
      atendimento: "particular",
      status: "cancelada",
      data: semana[3]!,
      horario: "12:00",
    }),
  ];
}

beforeEach(() => {
  vi.clearAllMocks();
  searchParamsState.value = "";
  window.localStorage.clear();
  useHeaderStore.getState().reset();
  usePersonaStore.setState({ persona: null });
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

describe("AgendaPage — excluir consulta cancelada", () => {
  async function abrirDetalhe(nome: string) {
    await renderAgenda();
    fireEvent.click(screen.getByText(nome));
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: nome }),
      ).toBeInTheDocument();
    });
  }

  it("mostra o botão de excluir só no detalhe da consulta cancelada", async () => {
    await renderAgenda();
    fireEvent.click(screen.getByText("Daniela Cancelada"));
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: "Daniela Cancelada" }),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: "Excluir consulta" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Daniela Cancelada" }),
      ).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("Ana Confirmada"));
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: "Ana Confirmada" }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: "Excluir consulta" }),
    ).not.toBeInTheDocument();
  });

  it("exclui a consulta cancelada após confirmar no diálogo", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
      if (url === "/appointments") {
        return { agendamentos: agendamentosExemplo() };
      }
      if (url === "/me/settings") {
        return {
          configuracoes: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "domingo" },
        };
      }
      if (config?.method === "DELETE") {
        return { status: "ok" };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    await abrirDetalhe("Daniela Cancelada");
    fireEvent.click(screen.getByRole("button", { name: "Excluir consulta" }));

    // A exclusão pede a confirmação dupla (assíncrona, mockada aqui)
    // antes de abrir o diálogo.
    const dialogo = await screen.findByRole("dialog", {
      name: "Excluir consulta cancelada?",
    });
    expect(dialogo).toBeInTheDocument();
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Excluir consulta" }),
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/appointments/dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        { method: "DELETE" },
      );
    });
    expect(screen.queryByText("Daniela Cancelada")).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Consulta excluída.");
  });

  it("voltar no diálogo de confirmação não exclui", async () => {
    await abrirDetalhe("Daniela Cancelada");
    fireEvent.click(screen.getByRole("button", { name: "Excluir consulta" }));

    const dialogo = await screen.findByRole("dialog", {
      name: "Excluir consulta cancelada?",
    });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Voltar" }));

    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/appointments/dddddddd"),
      expect.objectContaining({ method: "DELETE" }),
    );
    // O detalhe continua aberto (nome no título do modal e no cartão).
    expect(screen.getAllByText("Daniela Cancelada").length).toBeGreaterThan(0);
  });

  it("mostra erro quando a exclusão falha e mantém a consulta", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
      if (url === "/appointments") {
        return { agendamentos: agendamentosExemplo() };
      }
      if (url === "/me/settings") {
        return {
          configuracoes: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "domingo" },
        };
      }
      if (config?.method === "DELETE") {
        throw new Error("Somente consultas canceladas podem ser excluídas.");
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    await abrirDetalhe("Daniela Cancelada");
    fireEvent.click(screen.getByRole("button", { name: "Excluir consulta" }));

    const dialogo = await screen.findByRole("dialog", {
      name: "Excluir consulta cancelada?",
    });
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Excluir consulta" }),
    );

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "Somente consultas canceladas podem ser excluídas.",
      );
    });
    expect(screen.getByText("Daniela Cancelada")).toBeInTheDocument();
  });
});

describe("AgendaPage — modo persona", () => {
  const PERSONA_ALVO = {
    nutricionistaId: "00000000-0000-4000-8000-000000000010",
    nome: "Ana Souza",
    email: "ana@example.com",
  };

  async function abrirDetalhe(nome: string) {
    await renderAgenda();
    fireEvent.click(screen.getByText(nome));
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: nome }),
      ).toBeInTheDocument();
    });
  }

  beforeEach(() => {
    usePersonaStore.setState({ persona: PERSONA_ALVO });
  });

  it("mostra a agenda do nutricionista-alvo no título", async () => {
    await renderAgenda();

    expect(
      screen.getByRole("heading", { name: "Agenda de Ana Souza" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Você está vendo a agenda de Ana Souza em modo persona/)
    ).toBeInTheDocument();
  });

  it("oferece novo atendimento em modo persona", async () => {
    await renderAgenda();

    expect(useHeaderStore.getState().config.actions).toBeDefined();
  });

  it("mostra o botão de excluir no detalhe da consulta confirmada em modo persona", async () => {
    await abrirDetalhe("Ana Confirmada");

    expect(
      screen.getByRole("button", { name: "Excluir consulta" }),
    ).toBeInTheDocument();
  });

  it("permite a mudança de status em modo persona", async () => {
    await abrirDetalhe("Ana Confirmada");

    // "Confirmada" segue desabilitada por ser o status atual; as demais
    // ações existem em persona (antes, todas vinham desabilitadas).
    for (const nome of ["Concluída", "Falta", "Cancelada"]) {
      expect(
        screen.getByRole("button", { name: nome })
      ).not.toBeDisabled();
    }
    expect(
      screen.getByRole("button", { name: "Confirmada" })
    ).toBeDisabled();
  });

  it("exclui a consulta confirmada após a confirmação dupla", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
      if (url === "/appointments") {
        return { agendamentos: agendamentosExemplo() };
      }
      if (url === "/me/settings") {
        return {
          configuracoes: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "domingo" },
        };
      }
      if (config?.method === "DELETE") {
        return { status: "ok" };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    await abrirDetalhe("Ana Confirmada");
    fireEvent.click(screen.getByRole("button", { name: "Excluir consulta" }));

    // Primeiro passo: confirmação dupla do modo persona (mockada aqui —
    // o modal real vive no ModalHost e é testado em lib/persona.test.ts).
    await waitFor(() => {
      expect(confirmarMock).toHaveBeenCalledWith(
        "Esta exclusão altera os dados desse nutricionista",
      );
    });

    // Segundo passo: confirmação normal da exclusão.
    const dialogo = screen.getByRole("dialog", {
      name: "Excluir consulta?",
    });
    expect(dialogo).toBeInTheDocument();
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Excluir consulta" }),
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/appointments/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        { method: "DELETE" },
      );
    });
    expect(screen.queryByText("Ana Confirmada")).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Consulta excluída.");
  });

  it("recusar a confirmação dupla não abre o diálogo de exclusão", async () => {
    confirmarMock.mockResolvedValueOnce(false);
    await abrirDetalhe("Ana Confirmada");
    fireEvent.click(screen.getByRole("button", { name: "Excluir consulta" }));

    await waitFor(() => {
      expect(confirmarMock).toHaveBeenCalled();
    });
    expect(
      screen.queryByRole("dialog", { name: "Excluir consulta?" })
    ).not.toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/appointments/aaaaaaaa"),
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("mudar o status em modo persona pede a confirmação dupla antes", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
      if (url === "/appointments") {
        return { agendamentos: agendamentosExemplo() };
      }
      if (url === "/me/settings") {
        return {
          configuracoes: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "domingo" },
        };
      }
      if (config?.method === "PATCH") {
        return { agendamento: agendamento({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", status: "cancelada" }) };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    await abrirDetalhe("Ana Confirmada");
    fireEvent.click(screen.getByRole("button", { name: "Cancelada" }));

    await waitFor(() => {
      expect(confirmarMock).toHaveBeenCalledWith(
        "Esta alteração muda os dados desse nutricionista",
      );
    });
  });
});
