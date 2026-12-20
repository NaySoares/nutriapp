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
import { useModalStore } from "../../../stores/modal-store";
import { usePersonaStore } from "../../../stores/persona-store";
import { useSettingsStore } from "../../../stores/settings-store";
import { ModalHost } from "../../../components/ui/modal/modal-host";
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

/**
 * Sexta-feira futura para a edição: a sexta da semana atual quando
 * ainda está no futuro; senão, a sexta da semana seguinte. A data
 * precisa ser futura e em dia útil — senão o formulário bloqueia o
 * salvamento ("Só são permitidos agendamentos para datas futuras.") e
 * o teste passa a depender do dia/hora em que roda (quebra na sexta
 * após 09:00 e no sábado, quando a sexta da semana já passou).
 */
function sextaFutura(): string {
  const semana = semanaAtual();
  const sexta = semana[5]!;
  const hoje = new Date().toLocaleDateString("en-CA");
  if (sexta > hoje) return sexta;
  const proxima = new Date(`${sexta}T12:00:00`);
  proxima.setDate(proxima.getDate() + 7);
  return proxima.toLocaleDateString("en-CA");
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

// O nome pode aparecer duas vezes (trilha do dia + calendário) quando o
// dia selecionado é o do agendamento; por isso getAllByText(...)[0].
async function renderAgenda() {
  render(<AgendaPage />);
  await waitFor(() => {
    expect(screen.getAllByText("Ana Confirmada")[0]!).toBeInTheDocument();
  });
}

describe("AgendaPage — filtros do calendário", () => {
  it("mostra os atendimentos da semana sem filtro", async () => {
    await renderAgenda();
    expect(screen.getAllByText("Bruno Falta")[0]!).toBeInTheDocument();
    expect(screen.getAllByText("Carla Falta")[0]!).toBeInTheDocument();
  });

  it("o filtro de status mostra só as faltas", async () => {
    await renderAgenda();
    fireEvent.change(screen.getByLabelText("Filtrar status da consulta"), {
      target: { value: "falta" },
    });
    expect(screen.queryByText("Ana Confirmada")).not.toBeInTheDocument();
    expect(screen.getAllByText("Bruno Falta")[0]!).toBeInTheDocument();
    expect(screen.getAllByText("Carla Falta")[0]!).toBeInTheDocument();
  });

  it("o filtro de modalidade mostra só os particulares", async () => {
    await renderAgenda();
    fireEvent.change(screen.getByLabelText("Filtrar modalidade"), {
      target: { value: "particular" },
    });
    expect(screen.getAllByText("Ana Confirmada")[0]!).toBeInTheDocument();
    expect(screen.queryByText("Bruno Falta")).not.toBeInTheDocument();
    expect(screen.getAllByText("Carla Falta")[0]!).toBeInTheDocument();
  });

  it("o cartão de faltas aplica o filtro de falta", async () => {
    await renderAgenda();
    fireEvent.click(
      screen.getByRole("button", { name: /Faltas para revisar/ }),
    );
    expect(screen.queryByText("Ana Confirmada")).not.toBeInTheDocument();
    expect(screen.getAllByText("Bruno Falta")[0]!).toBeInTheDocument();
    expect(screen.getAllByText("Carla Falta")[0]!).toBeInTheDocument();
    expect(
      screen.getByLabelText("Filtrar status da consulta") as HTMLSelectElement,
    ).toHaveValue("falta");
  });

  it("aplica o filtro de status vindo da query string (?status=falta)", async () => {
    searchParamsState.value = "status=falta";
    render(<AgendaPage />);
    await waitFor(() => {
      expect(screen.getAllByText("Bruno Falta")[0]!).toBeInTheDocument();
    });
    expect(screen.queryByText("Ana Confirmada")).not.toBeInTheDocument();
    expect(screen.getAllByText("Carla Falta")[0]!).toBeInTheDocument();
  });

  it("ignora valor inválido na query string e mostra tudo", async () => {
    searchParamsState.value = "status=inexistente";
    render(<AgendaPage />);
    await waitFor(() => {
      expect(screen.getAllByText("Ana Confirmada")[0]!).toBeInTheDocument();
    });
    expect(screen.getAllByText("Bruno Falta")[0]!).toBeInTheDocument();
  });

  it("limpar os filtros restaura a lista da semana", async () => {
    await renderAgenda();
    fireEvent.change(screen.getByLabelText("Filtrar status da consulta"), {
      target: { value: "falta" },
    });
    expect(screen.queryByText("Ana Confirmada")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Limpar/ }));
    expect(screen.getAllByText("Ana Confirmada")[0]!).toBeInTheDocument();
    expect(screen.getAllByText("Bruno Falta")[0]!).toBeInTheDocument();
  });
});

describe("AgendaPage — excluir consulta cancelada", () => {
  async function abrirDetalhe(nome: string) {
    await renderAgenda();
    fireEvent.click(screen.getAllByText(nome)[0]!);
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: nome }),
      ).toBeInTheDocument();
    });
  }

  it("mostra o botão de excluir só no detalhe da consulta cancelada", async () => {
    await renderAgenda();
    fireEvent.click(screen.getAllByText("Daniela Cancelada")[0]!);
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
    fireEvent.click(screen.getAllByText("Ana Confirmada")[0]!);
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
    // Lista com estado no mock (como o servidor): o DELETE tira a consulta
    // da lista e o refetch após excluir devolve a lista sem ela.
    let lista = agendamentosExemplo();
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
      if (url === "/appointments") {
        return { agendamentos: lista };
      }
      if (url === "/me/settings") {
        return {
          configuracoes: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "domingo" },
        };
      }
      if (config?.method === "DELETE") {
        lista = lista.filter(
          (item) => item.id !== "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        );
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
    // A exclusão recarrega a lista do servidor (reconciliação): o GET
    // inicial mais o refetch após excluir = 2 chamadas.
    await waitFor(() => {
      expect(
        apiMock.apiRequest.mock.calls.filter(
          (call) => call[0] === "/appointments",
        ),
      ).toHaveLength(2);
    });
    expect(screen.queryByText("Daniela Cancelada")).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Consulta excluída.");
  });

  it("a exclusão traz a consulta de volta quando o servidor ainda a lista", async () => {
    // Regressão do item 4: a remoção local é otimista; se o servidor
    // ainda devolve a consulta no refetch, ela volta à tela em vez de
    // sumir em silêncio (a lista do servidor é a fonte da verdade).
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

    // O diálogo abre após a confirmação em persona (assíncrona mesmo
    // fora de persona: `confirmarAcaoEmPersona` devolve uma promise).
    const dialogo = await screen.findByRole("dialog", {
      name: "Excluir consulta cancelada?",
    });
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Excluir consulta" }),
    );

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("Consulta excluída.");
    });
    await waitFor(() => {
      expect(screen.getAllByText("Daniela Cancelada")[0]!).toBeInTheDocument();
    });
  }, 20000);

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
    expect(screen.getAllByText("Daniela Cancelada")[0]!).toBeInTheDocument();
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
    fireEvent.click(screen.getAllByText(nome)[0]!);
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
    // Lista com estado no mock (como o servidor): o DELETE tira a consulta
    // da lista e o refetch após excluir devolve a lista sem ela.
    let lista = agendamentosExemplo();
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
      if (url === "/appointments") {
        return { agendamentos: lista };
      }
      if (url === "/me/settings") {
        return {
          configuracoes: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "domingo" },
        };
      }
      if (config?.method === "DELETE") {
        lista = lista.filter(
          (item) => item.id !== "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        );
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

describe("AgendaPage — editar consulta", () => {
  const ANA_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  beforeEach(() => {
    useModalStore.setState({ modalStack: [] });
  });

  async function renderAgendaComModal() {
    render(
      <>
        <AgendaPage />
        <ModalHost />
      </>,
    );
    await waitFor(() => {
      expect(screen.getAllByText("Ana Confirmada")[0]!).toBeInTheDocument();
    });
  }

  it("abre o formulário de edição no detalhe e atualiza a consulta com PATCH", async () => {
    const sexta = sextaFutura();
    const patched: unknown[] = [];
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string; data?: unknown }) => {
      if (url === "/appointments") {
        return { agendamentos: agendamentosExemplo() };
      }
      if (url === "/me/settings") {
        return {
          configuracoes: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "domingo" },
        };
      }
      if (url === "/patients/paciente-1") {
        return {
          paciente: {
            id: "paciente-1",
            nome: "Ana Confirmada",
            dataNascimento: "1990-01-01",
            sexo: "F",
            contato: "ana@example.com",
          },
        };
      }
      if (url.startsWith("/patients?")) {
        return { pacientes: { items: [], total: 0, page: 1, pageSize: 10 } };
      }
      if (url === `/appointments/${ANA_ID}` && config?.method === "PATCH") {
        patched.push(config.data);
        return {
          agendamento: {
            ...agendamentosExemplo()[0]!,
            tipoConsulta: "acompanhamento",
            data: sexta,
          },
        };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    await renderAgendaComModal();
    fireEvent.click(screen.getAllByText("Ana Confirmada")[0]!);
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: "Ana Confirmada" }),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    await waitFor(() => {
      expect(screen.getByText("Editar atendimento")).toBeInTheDocument();
    });
    // Nome pré-preenchido com o da consulta.
    expect(screen.getByDisplayValue("Ana Confirmada")).toBeInTheDocument();

    // A consulta é de domingo (fora do expediente): muda a data para
    // uma sexta-feira futura antes de salvar.
    const container = document;
    const dateInput = container.querySelector(
      "#appointment-date-input",
    ) as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: sexta } });
    const kindSelect = container.querySelector(
      "#appointment-kind-select",
    ) as HTMLSelectElement;
    fireEvent.change(kindSelect, { target: { value: "acompanhamento" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar alterações/ }));

    await waitFor(() => expect(patched).toHaveLength(1));
    expect(patched[0]).toMatchObject({
      data: sexta,
      tipoConsulta: "acompanhamento",
    });
    expect(toast.success).toHaveBeenCalledWith("Consulta atualizada com sucesso.");
    // O formulário fecha e o detalhe continua aberto com os dados novos.
    await waitFor(() => {
      expect(screen.queryByText("Editar atendimento")).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole("dialog", { name: "Ana Confirmada" }),
    ).toBeInTheDocument();
  }, 20000);

  it("mostra o botão Editar em modo persona", async () => {
    usePersonaStore.setState({
      persona: {
        nutricionistaId: "00000000-0000-4000-8000-000000000010",
        nome: "Ana Souza",
        email: "ana@example.com",
      },
    });
    await renderAgendaComModal();
    fireEvent.click(screen.getAllByText("Ana Confirmada")[0]!);
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: "Ana Confirmada" }),
      ).toBeInTheDocument();
    });
    // Em persona todas as ações de agenda existem (a edição abre o mesmo
    // formulário, que pede a confirmação dupla no submit).
    expect(
      screen.getByRole("button", { name: "Editar" }),
    ).toBeInTheDocument();
  });
});

describe("AgendaPage — atualização otimista de status", () => {
  it("reverte o status na tela quando o PATCH falha", async () => {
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
        throw new Error("Falha de rede");
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    await renderAgenda();
    fireEvent.click(screen.getAllByText("Ana Confirmada")[0]!);
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: "Ana Confirmada" }),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Falta" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Falha de rede");
    });
    // Sem o rollback, o cartão passava a mostrar "Falta" enquanto o
    // servidor mantinha "Confirmada" — e o botão Excluir aparecia para
    // uma consulta que a API recusa excluir.
    const card = screen.getAllByText("Ana Confirmada")[0]!.closest("button")!;
    expect(within(card).getByText("Confirmada")).toBeInTheDocument();
    expect(within(card).queryByText("Falta")).not.toBeInTheDocument();
  });
});

describe("AgendaPage — trilha do dia", () => {
  it("mostra a trilha do dia selecionado no topo da página", async () => {
    await renderAgenda();
    expect(
      screen.getByRole("heading", { name: "Trilha do dia" }),
    ).toBeInTheDocument();
  });
});

describe("AgendaPage — ficha do paciente no detalhe da consulta", () => {
  beforeEach(() => {
    useModalStore.setState({ modalStack: [] });
  });

  async function renderAgendaComModal() {
    render(
      <>
        <AgendaPage />
        <ModalHost />
      </>,
    );
    await waitFor(() => {
      expect(screen.getAllByText("Ana Confirmada")[0]!).toBeInTheDocument();
    });
  }

  it("consulta vinculada mostra Abrir Ficha", async () => {
    await renderAgendaComModal();
    fireEvent.click(screen.getAllByText("Ana Confirmada")[0]!);
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: "Ana Confirmada" }),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: "Abrir Ficha" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cadastrar paciente" }),
    ).not.toBeInTheDocument();
  });

  // Regressão (2026-12-20): consulta criada pelo novo atendimento sem
  // paciente vinculado não tinha como ir para a ficha — o botão
  // simplesmente não existia. Agora o detalhe cadastra o paciente
  // (nome pré-preenchido), vincula a consulta e o Abrir Ficha aparece.
  it("consulta sem paciente vinculado cadastra, vincula e passa a abrir a ficha", async () => {
    const orfa = {
      ...agendamentosExemplo()[0]!,
      pacienteId: null,
    };
    const chamadas: Array<{ url: string; method?: string; data?: unknown }> = [];
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        chamadas.push({ url, method: config?.method, data: config?.data });
        if (url === "/appointments") {
          return { agendamentos: [orfa, ...agendamentosExemplo().slice(1)] };
        }
        if (url === "/me/settings") {
          return {
            configuracoes: { ...DEFAULT_SETTINGS, primeiroDiaSemana: "domingo" },
          };
        }
        if (url === "/patients" && config?.method === "POST") {
          return {
            paciente: {
              id: "paciente-novo-id",
              nome: "Ana Confirmada",
              dataNascimento: "20/05/1990",
              sexo: "F",
              contato: "ana@example.com",
              status: "ativo",
            },
          };
        }
        if (url === `/appointments/${orfa.id}` && config?.method === "PATCH") {
          return { agendamento: { ...orfa, pacienteId: "paciente-novo-id" } };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    await renderAgendaComModal();
    fireEvent.click(screen.getAllByText("Ana Confirmada")[0]!);
    await waitFor(() => {
      expect(
        screen.getByRole("dialog", { name: "Ana Confirmada" }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: "Abrir Ficha" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cadastrar paciente" }));
    await waitFor(() => {
      expect(screen.getByText("Novo Paciente")).toBeInTheDocument();
    });
    // Nome da consulta já preenchido no cadastro.
    expect(screen.getByDisplayValue("Ana Confirmada")).toBeInTheDocument();
    fireEvent.change(document.querySelector("#patient-birthdate-input")!, {
      target: { value: "1990-05-20" },
    });
    fireEvent.change(document.querySelector("#patient-contact-input")!, {
      target: { value: "ana@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar paciente/ }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Abrir Ficha" }),
      ).toBeInTheDocument();
    });
    expect(chamadas).toContainEqual({
      url: "/patients",
      method: "POST",
      data: expect.objectContaining({
        nome: "Ana Confirmada",
        dataNascimento: "20/05/1990",
        contato: "ana@example.com",
        status: "ativo",
      }),
    });
    expect(chamadas).toContainEqual({
      url: `/appointments/${orfa.id}`,
      method: "PATCH",
      data: { pacienteId: "paciente-novo-id" },
    });
    expect(toast.success).toHaveBeenCalledWith(
      "Paciente cadastrado e vinculado à consulta.",
    );
  }, 20000);
});
