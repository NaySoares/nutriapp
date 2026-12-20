// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { ReactElement } from "react";
import type {
  AppointmentRecord,
  PatientListRecord,
} from "@salgaapp/shared";
import { toExtensiveDate } from "../../../utils/date";
import { useModalStore } from "../../../stores/modal-store";
import PatientsPage from "./page";

const { apiMock, toastMock, pushMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  toastMock: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
  pushMock: vi.fn(),
}));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: toastMock,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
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
let restoreRejects: Error | null;

beforeEach(() => {
  vi.clearAllMocks();
  pacientesMock = [paciente()];
  agendamentosMock = [agendamento()];
  archiveRejects = null;
  restoreRejects = null;
  apiMock.apiRequest.mockImplementation(
    async (url: string, config?: { method?: string }) => {
      if (url === "/patients" || url.startsWith("/patients?")) {
        return {
          pacientes: {
            items: pacientesMock,
            total: pacientesMock.length,
            page: 1,
            pageSize: 10,
          },
        };
      }
      if (url.endsWith("/acesso-app")) {
        return {
          acesso: {
            status: "liberado",
            emailLogin: "maria@example.com",
            emailFicha: "maria@example.com",
            deveTrocarSenha: false,
            consentimentoPendente: false,
            liberadoEm: "2026-12-15T12:00:00.000Z",
            revogadoEm: null,
            ultimoLoginEm: "2026-12-19T12:00:00.000Z",
            senhaPadraoConfigurada: true,
          },
        };
      }
      if (url.endsWith("/resumo-app")) {
        return {
          resumo: {
            dataReferencia: "2026-12-20",
            diario: {
              registrosHoje: 2,
              energiaKcalHoje: 850,
              ultimaData: "2026-12-20",
            },
            metas: { total: 4, alcancadas: 1, emAndamento: 2 },
            saude: {
              ultimoPesoKg: 70.5,
              ultimaDataPeso: "2026-12-18",
              ultimaAnotacaoData: "2026-12-19",
              totalDocumentos: 1,
            },
            mensagens: {
              naoLidas: 1,
              total: 3,
              ultimaEm: "2026-12-20T12:00:00.000Z",
              ultimoAutor: "paciente",
            },
          },
        };
      }
      if (url === "/appointments") {
        return { agendamentos: agendamentosMock };
      }
      if (url.endsWith("/restore") && config?.method === "POST") {
        if (restoreRejects) throw restoreRejects;
        const id = url.split("/")[2];
        const found = pacientesMock.find((item) => item.id === id);
        if (!found) throw new Error("Paciente não encontrado.");
        return { paciente: { ...found, arquivadoEm: null } };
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

describe("PatientsPage — detalhes com dados reais", () => {
  async function abrirDetalhes() {
    render(<PatientsPage />);
    await screen.findByRole("button", {
      name: "Ver detalhes de Maria Silva",
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Ver detalhes de Maria Silva" }),
    );
    return screen.getByRole("dialog");
  }

  it("mostra atendimento, status, nascimento, sexo e consultas do paciente selecionado", async () => {
    const amanha = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const ontem = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    pacientesMock = [
      paciente({
        agendamentos: {
          proximo: agendamento({ data: amanha }),
          ultimo: agendamento({
            id: "appointment-2",
            data: ontem,
            status: "concluida",
          }),
        },
      }),
    ];

    const dialog = await abrirDetalhes();
    const conteudo = within(dialog);

    expect(conteudo.getByText("Particular")).toBeInTheDocument();
    expect(conteudo.getByText("Ativo")).toBeInTheDocument();
    expect(conteudo.getByText(/20\/05\/1990/)).toBeInTheDocument();
    expect(conteudo.getByText("Feminino")).toBeInTheDocument();
    expect(conteudo.getByText(toExtensiveDate(ontem))).toBeInTheDocument();
    expect(conteudo.getByText(toExtensiveDate(amanha))).toBeInTheDocument();
    expect(
      conteudo.queryByText("Tipo de atendimento não informado"),
    ).not.toBeInTheDocument();
    expect(
      conteudo.queryByText("Classificação registrada"),
    ).not.toBeInTheDocument();
  });

  it("mostra e-mail e telefone separados, sem repetir o contato nas duas linhas", async () => {
    pacientesMock = [
      paciente({ email: "maria@example.com", telefone: "91988887777" }),
    ];

    const dialog = await abrirDetalhes();
    const conteudo = within(dialog);

    expect(conteudo.getByText("maria@example.com")).toBeInTheDocument();
    expect(conteudo.getByText("91988887777")).toBeInTheDocument();
    expect(
      conteudo.queryByText("Telefone não informado"),
    ).not.toBeInTheDocument();
  });

  it("modal mostra estado do aplicativo, resumo rápido e não tem botão Fechar embaixo", async () => {
    const dialog = await abrirDetalhes();
    const conteudo = within(dialog);

    // Estado atual + mesmo botão da ficha.
    expect(await conteudo.findByText("Liberado")).toBeInTheDocument();
    expect(
      conteudo.getByRole("button", {
        name: /Aplicativo liberado — bloquear aplicativo/,
      }),
    ).toBeInTheDocument();

    // Resumo rápido das abas do aplicativo, com dados reais.
    expect(
      await conteudo.findByText(/2 refeições hoje · 850 kcal/),
    ).toBeInTheDocument();
    expect(conteudo.getByText(/1 de 4 metas alcançadas/)).toBeInTheDocument();
    expect(conteudo.getByText(/Último peso 70,5 kg/)).toBeInTheDocument();
    expect(conteudo.getByText(/1 mensagem nova/)).toBeInTheDocument();

    // Cartão abre a aba correspondente na ficha.
    fireEvent.click(
      conteudo.getByRole("button", { name: "Abrir aba Diário na ficha" }),
    );
    expect(pushMock).toHaveBeenCalledWith(
      "/app/paciente?id=patient-1&aba=Di%C3%A1rio",
    );

    // Sem o botão "Fechar" de baixo; ESC fecha.
    expect(
      conteudo.queryByRole("button", { name: "Fechar" }),
    ).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("sem próxima consulta, mostra os textos de ausência reais", async () => {
    const dialog = await abrirDetalhes();
    const conteudo = within(dialog);

    expect(
      conteudo.getByText("Tipo de atendimento não informado"),
    ).toBeInTheDocument();
    expect(conteudo.getByText("Sem consulta")).toBeInTheDocument();
    expect(conteudo.getByText("Não agendado")).toBeInTheDocument();
  });
});

describe("PatientsPage — edição", () => {
  it("botão Editar abre o formulário com os dados do paciente", async () => {
    const openModalSpy = vi.spyOn(useModalStore.getState(), "openModal");
    render(<PatientsPage />);
    await screen.findByRole("button", {
      name: "Editar paciente Maria Silva",
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Editar paciente Maria Silva" }),
    );

    expect(openModalSpy).toHaveBeenCalledTimes(1);
    const content = openModalSpy.mock.calls[0]?.[0] as ReactElement<{
      data: PatientListRecord;
    }>;
    expect(content.props.data.id).toBe("patient-1");
    expect(openModalSpy.mock.calls[0]?.[1]).toBe("side");
    openModalSpy.mockRestore();
  });
});

describe("PatientsPage — filtro de arquivados e restore", () => {
  function arquivado(): PatientListRecord {
    return paciente({
      id: "patient-2",
      nome: "João Arquivado",
      contato: "joao@example.com",
      email: "joao@example.com",
      arquivadoEm: new Date("2026-12-09T10:00:00.000Z"),
    });
  }

  it("por padrão, arquivados ficam fora da lista e o total conta todos", async () => {
    pacientesMock = [paciente(), arquivado()];
    render(<PatientsPage />);

    await screen.findByText("Maria Silva");
    expect(screen.queryByText("João Arquivado")).not.toBeInTheDocument();
    expect(screen.getByText("1 de 2 resultados")).toBeInTheDocument();
  });

  it("filtro Arquivados mostra só os arquivados, com selo e botão Restaurar", async () => {
    pacientesMock = [paciente(), arquivado()];
    render(<PatientsPage />);
    await screen.findByText("Maria Silva");

    fireEvent.change(screen.getByLabelText("Filtrar por arquivamento"), {
      target: { value: "arquivados" },
    });

    expect(screen.getByText("João Arquivado")).toBeInTheDocument();
    expect(screen.queryByText("Maria Silva")).not.toBeInTheDocument();
    expect(screen.getAllByText("Arquivado")).toHaveLength(1);
    expect(
      screen.getByRole("button", {
        name: "Restaurar paciente João Arquivado",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Arquivar paciente João Arquivado",
      }),
    ).not.toBeInTheDocument();
  });

  it("filtro Todos mostra ativos e arquivados juntos", async () => {
    pacientesMock = [paciente(), arquivado()];
    render(<PatientsPage />);
    await screen.findByText("Maria Silva");

    fireEvent.change(screen.getByLabelText("Filtrar por arquivamento"), {
      target: { value: "todos" },
    });

    expect(screen.getByText("Maria Silva")).toBeInTheDocument();
    expect(screen.getByText("João Arquivado")).toBeInTheDocument();
    expect(screen.getByText("2 de 2 resultados")).toBeInTheDocument();
  });

  it("restaurar chama o POST, mostra toast e tira o paciente da vista de arquivados", async () => {
    pacientesMock = [paciente(), arquivado()];
    render(<PatientsPage />);
    await screen.findByText("Maria Silva");
    fireEvent.change(screen.getByLabelText("Filtrar por arquivamento"), {
      target: { value: "arquivados" },
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Restaurar paciente João Arquivado",
      }),
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/patients/patient-2/restore",
        { method: "POST" },
      );
    });
    expect(toastMock.success).toHaveBeenCalledWith(
      "Paciente João Arquivado restaurado.",
    );
    expect(screen.queryByText("João Arquivado")).not.toBeInTheDocument();
  });

  it("erro da API no restore mostra toast de erro e mantém o paciente", async () => {
    restoreRejects = new Error("Falha ao restaurar.");
    pacientesMock = [paciente(), arquivado()];
    render(<PatientsPage />);
    await screen.findByText("Maria Silva");
    fireEvent.change(screen.getByLabelText("Filtrar por arquivamento"), {
      target: { value: "arquivados" },
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Restaurar paciente João Arquivado",
      }),
    );

    await waitFor(() => {
      expect(toastMock.error).toHaveBeenCalledWith("Falha ao restaurar.");
    });
    expect(screen.getByText("João Arquivado")).toBeInTheDocument();
  });

  it("modal do paciente arquivado mostra o selo e o botão Restaurar no lugar de Agendar", async () => {
    pacientesMock = [paciente(), arquivado()];
    render(<PatientsPage />);
    await screen.findByText("Maria Silva");
    fireEvent.change(screen.getByLabelText("Filtrar por arquivamento"), {
      target: { value: "arquivados" },
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Ver detalhes de João Arquivado",
      }),
    );

    const dialog = await screen.findByRole("dialog");
    const conteudo = within(dialog);
    expect(conteudo.getByText("Arquivado")).toBeInTheDocument();
    expect(
      conteudo.getByRole("button", { name: "Restaurar" }),
    ).toBeInTheDocument();
    expect(
      conteudo.queryByRole("button", { name: "Agendar" }),
    ).not.toBeInTheDocument();
  });
});
