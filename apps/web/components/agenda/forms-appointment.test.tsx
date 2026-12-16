// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AppointmentCreateInput, AppointmentRecord, PatientListRecord, PatientRecord } from "@salgaapp/shared";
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
      if (path === "/appointments" && !config?.method) {
        return { agendamentos: [] };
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

describe("FormsNewAppointment — edição de consulta", () => {
  const patched: unknown[] = [];

  beforeEach(() => {
    patched.length = 0;
    apiMock.apiRequest.mockReset();
    apiMock.apiRequest.mockImplementation(async (path: string, config?: { method?: string; data?: unknown }) => {
      if (path === `/patients/${MARIANA_ID}`) {
        return { paciente: marianaRecord() };
      }
      if (path.startsWith("/patients")) {
        return { pacientes: { items: [marianaList()], total: 1, page: 1, pageSize: 10 } };
      }
      if (path === "/me/settings") {
        return { configuracoes: DEFAULT_SETTINGS };
      }
      if (path.startsWith("/appointments/") && config?.method === "PATCH") {
        patched.push(config.data);
        return {
          agendamento: {
            ...appointmentRecord(),
            tipoConsulta: "acompanhamento",
            note: "Trazer exames",
          },
        };
      }
      throw new Error(`rota não mockada: ${path}`);
    });
    useSettingsStore.getState().setSettings(DEFAULT_SETTINGS);
    useAppointmentContext.getState().clearPatient();
  });

  it("pré-preenche os campos da consulta e envia PATCH com os campos alterados", async () => {
    const onClose = vi.fn();
    const onUpdated = vi.fn();
    const { container } = render(
      <FormsNewAppointment
        appointment={appointmentRecord()}
        onClose={onClose}
        onUpdated={onUpdated}
      />,
    );

    // Nome pré-preenchido (e travado: o paciente vem do cadastro).
    expect(await screen.findByDisplayValue("Mariana Costa")).toBeInTheDocument();
    expect(
      (container.querySelector("#appointment-date-input") as HTMLInputElement).value,
    ).toBe("2026-12-10");
    expect(
      (container.querySelector("#appointment-time-input") as HTMLInputElement).value,
    ).toBe("14:00");

    const kindSelect = container.querySelector(
      "#appointment-kind-select",
    ) as HTMLSelectElement;
    fireEvent.change(kindSelect, { target: { value: "acompanhamento" } });
    const noteInput = container.querySelector(
      "#appointment-note-input",
    ) as HTMLTextAreaElement;
    fireEvent.change(noteInput, { target: { value: "Trazer exames" } });

    fireEvent.click(screen.getByRole("button", { name: /Salvar alterações/ }));

    await waitFor(() => expect(patched).toHaveLength(1));
    expect(patched[0]).toMatchObject({
      pacienteId: MARIANA_ID,
      data: "2026-12-10",
      horario: "14:00",
      duracao: 45,
      tipoConsulta: "acompanhamento",
      note: "Trazer exames",
    });
    expect(onUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ tipoConsulta: "acompanhamento" }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("edição sem vínculo permite trocar o nome livre", async () => {
    const onClose = vi.fn();
    const onUpdated = vi.fn();
    render(
      <FormsNewAppointment
        appointment={{
          ...appointmentRecord(),
          pacienteId: null,
          pacienteNome: "Avulso Nome",
        }}
        onClose={onClose}
        onUpdated={onUpdated}
      />,
    );

    const nameInput = await screen.findByDisplayValue("Avulso Nome");
    fireEvent.change(nameInput, { target: { value: "Outro Nome" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar alterações/ }));

    await waitFor(() => expect(patched).toHaveLength(1));
    const payload = patched[0] as Record<string, unknown>;
    expect(payload.pacienteNome).toBe("Outro Nome");
    expect(payload).not.toHaveProperty("pacienteId");
    expect(onUpdated).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

describe("FormsNewAppointment — aviso de consulta futura", () => {
  const posted: unknown[] = [];
  const patched: { path: string; data: unknown }[] = [];
  let proximo: AppointmentRecord | null = null;

  beforeEach(() => {
    posted.length = 0;
    patched.length = 0;
    proximo = {
      ...appointmentRecord(),
      data: "2026-12-20",
      horario: "10:00",
      status: "confirmada",
      tipoConsulta: "primeira_consulta",
    };
    apiMock.apiRequest.mockReset();
    apiMock.apiRequest.mockImplementation(async (path: string, config?: { method?: string; data?: unknown }) => {
      if (path === `/patients/${MARIANA_ID}`) {
        return { paciente: marianaRecord() };
      }
      if (path.startsWith("/patients")) {
        return { pacientes: { items: [marianaList()], total: 1, page: 1, pageSize: 10 } };
      }
      if (path === "/me/settings") {
        return { configuracoes: DEFAULT_SETTINGS };
      }
      if (path.startsWith("/appointments/paciente/")) {
        return { proximo };
      }
      if (path.startsWith("/appointments/") && config?.method === "PATCH") {
        patched.push({ path, data: config.data });
        return {
          agendamento: {
            ...appointmentRecord(),
            ...((config.data as Record<string, unknown>) ?? {}),
          },
        };
      }
      if (path === "/appointments" && !config?.method) {
        return { agendamentos: [] };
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

  async function selecionarMariana() {
    render(<FormsNewAppointment onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Ex.: Ana Carolina Souza"), {
      target: { value: "Mariana" },
    });
    const suggestion = await screen.findByRole("button", { name: "Mariana Costa" }, { timeout: 5000 });
    fireEvent.click(suggestion);
  }

  function preencherData(container: HTMLElement) {
    const dateInput = container.querySelector("#appointment-date-input") as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: proximoDiaUtil() } });
  }

  it("mostra o aviso com data, horário e status da consulta futura", async () => {
    await selecionarMariana();

    expect(
      await screen.findByText("Este paciente já tem uma consulta futura"),
    ).toBeInTheDocument();
    expect(screen.getByText(/20\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/10:00 · Confirmada/)).toBeInTheDocument();
    expect(screen.getByText(/Confirmada/)).toBeInTheDocument();
  });

  it("editar agendamento já existente carrega os dados do futuro no formulário e mostra o aviso", async () => {
    // Dia útil dentro do expediente: o próximo teste salva, e um domingo
    // (como o 2026-12-20 do padrão) cairia no aviso de fora do expediente.
    proximo = {
      ...appointmentRecord(),
      data: proximoDiaUtil(),
      horario: "10:00",
      status: "confirmada",
      tipoConsulta: "primeira_consulta",
    };
    const { container } = render(<FormsNewAppointment onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Ex.: Ana Carolina Souza"), {
      target: { value: "Mariana" },
    });
    const suggestion = await screen.findByRole("button", { name: "Mariana Costa" }, { timeout: 5000 });
    fireEvent.click(suggestion);

    await screen.findByText("Este paciente já tem uma consulta futura");
    fireEvent.click(screen.getByRole("button", { name: "Editar agendamento já existente" }));

    // O formulário vira a edição do agendamento futuro: dados dele
    // pré-preenchidos e aviso de que salvar atualiza esse agendamento.
    await waitFor(() =>
      expect(
        (container.querySelector("#appointment-date-input") as HTMLInputElement).value,
      ).toBe(proximo!.data),
    );
    expect(
      (container.querySelector("#appointment-time-input") as HTMLInputElement).value,
    ).toBe("10:00");
    expect(screen.getByText("Editando o agendamento já existente")).toBeInTheDocument();
    expect(screen.getByText(/nenhum novo agendamento será criado/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salvar alterações/ })).toBeInTheDocument();
    expect(
      screen.queryByText("Este paciente já tem uma consulta futura"),
    ).not.toBeInTheDocument();
  });

  it("salvar após editar o futuro envia PATCH no agendamento dele e não cria um novo", async () => {
    proximo = {
      ...appointmentRecord(),
      data: proximoDiaUtil(),
      horario: "10:00",
      status: "confirmada",
      tipoConsulta: "primeira_consulta",
    };
    const onClose = vi.fn();
    const onUpdated = vi.fn();
    render(
      <FormsNewAppointment onClose={onClose} onUpdated={onUpdated} />,
    );
    fireEvent.change(screen.getByPlaceholderText("Ex.: Ana Carolina Souza"), {
      target: { value: "Mariana" },
    });
    const suggestion = await screen.findByRole("button", { name: "Mariana Costa" }, { timeout: 5000 });
    fireEvent.click(suggestion);

    await screen.findByText("Este paciente já tem uma consulta futura");
    fireEvent.click(screen.getByRole("button", { name: "Editar agendamento já existente" }));
    await screen.findByText("Editando o agendamento já existente");
    fireEvent.click(screen.getByRole("button", { name: /Salvar alterações/ }));

    await waitFor(() => expect(patched).toHaveLength(1));
    const unicoPatch = patched[0]!;
    expect(unicoPatch.path).toBe(`/appointments/${proximo!.id}`);
    expect(unicoPatch.data).toMatchObject({
      pacienteId: MARIANA_ID,
      data: proximo!.data,
      horario: "10:00",
      duracao: 45,
    });
    expect(posted).toHaveLength(0);
    expect(onUpdated).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("manter os dois dispensa o aviso e permite agendar", async () => {
    const { container } = render(<FormsNewAppointment onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Ex.: Ana Carolina Souza"), {
      target: { value: "Mariana" },
    });
    const suggestion = await screen.findByRole("button", { name: "Mariana Costa" }, { timeout: 5000 });
    fireEvent.click(suggestion);

    await screen.findByText("Este paciente já tem uma consulta futura");
    fireEvent.click(screen.getByRole("button", { name: "Manter os dois" }));
    expect(
      screen.queryByText("Este paciente já tem uma consulta futura"),
    ).not.toBeInTheDocument();

    preencherData(container);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar à agenda/ }));

    // O aviso não bloqueia: o agendamento é criado mesmo com a consulta futura.
    await waitFor(() => expect(posted).toHaveLength(1));
  });

  it("sem consulta futura não mostra aviso", async () => {
    proximo = null;
    await selecionarMariana();

    await screen.findByDisplayValue("Mariana Costa");
    expect(
      screen.queryByText("Este paciente já tem uma consulta futura"),
    ).not.toBeInTheDocument();
  });

  it("agendar com observações envia note no payload", async () => {
    proximo = null;
    const { container } = render(<FormsNewAppointment onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Ex.: Ana Carolina Souza"), {
      target: { value: "Mariana" },
    });
    const suggestion = await screen.findByRole("button", { name: "Mariana Costa" }, { timeout: 5000 });
    fireEvent.click(suggestion);

    const noteInput = container.querySelector(
      "#appointment-note-input",
    ) as HTMLTextAreaElement;
    fireEvent.change(noteInput, { target: { value: "Trazer exames" } });
    preencherData(container);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar à agenda/ }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ note: "Trazer exames" });
  });
});

describe("FormsNewAppointment — horários livres sugeridos", () => {
  let existentes: AppointmentRecord[] = [];
  let falharLista = false;

  beforeEach(() => {
    existentes = [];
    falharLista = false;
    apiMock.apiRequest.mockReset();
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") {
        return { configuracoes: DEFAULT_SETTINGS };
      }
      if (path === "/appointments") {
        if (falharLista) throw new Error("falha de rede");
        return { agendamentos: existentes };
      }
      throw new Error(`rota não mockada: ${path}`);
    });
    useSettingsStore.getState().setSettings(DEFAULT_SETTINGS);
    useAppointmentContext.getState().clearPatient();
  });

  it("a partir da data escolhida, sugere 3 horários livres e clicar preenche data e horário", async () => {
    const data = proximoDiaUtil();
    // 08:00–08:45 já ocupado nesse dia: a primeira sugestão pula para
    // 09:00 (fim + intervalo de 10 min, na grade de 15).
    existentes = [
      {
        ...appointmentRecord(),
        data,
        horario: "08:00",
        duracao: 45,
        status: "confirmada",
      },
    ];
    const { container } = render(
      <FormsNewAppointment
        data={{ data } as AppointmentCreateInput}
        onClose={vi.fn()}
      />,
    );

    expect(
      await screen.findByText("Próximos horários livres"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/A partir da data escolhida/),
    ).toBeInTheDocument();
    const chips = await screen.findAllByRole("button", {
      name: /· \d{2}:\d{2}$/,
    });
    expect(chips.map((chip) => chip.textContent)).toEqual([
      expect.stringMatching(/· 09:00$/),
      expect.stringMatching(/· 10:00$/),
      expect.stringMatching(/· 11:00$/),
    ]);

    fireEvent.click(chips[1]!);
    expect(
      (container.querySelector("#appointment-date-input") as HTMLInputElement)
        .value,
    ).toBe(data);
    expect(
      (container.querySelector("#appointment-time-input") as HTMLInputElement)
        .value,
    ).toBe("10:00");
    expect(chips[1]).toHaveAttribute("aria-pressed", "true");
  });

  it("sem data escolhida, sugere 3 horários a partir de agora", async () => {
    render(<FormsNewAppointment onClose={vi.fn()} />);

    expect(
      await screen.findByText(/A partir de agora, dentro do seu expediente/),
    ).toBeInTheDocument();
    const chips = await screen.findAllByRole("button", {
      name: /· \d{2}:\d{2}$/,
    });
    expect(chips).toHaveLength(3);
  });

  it("sem horário livre no horizonte, avisa e mantém o preenchimento manual", async () => {
    const data = proximoDiaUtil();
    existentes = Array.from({ length: 40 }, (_, i) => {
      const dia = new Date(`${data}T12:00:00`);
      dia.setDate(dia.getDate() + i);
      return {
        ...appointmentRecord(),
        id: `70000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        data: dia.toLocaleDateString("en-CA"),
        horario: "08:00",
        duracao: 600,
        status: "confirmada" as const,
      };
    });
    render(
      <FormsNewAppointment data={{ data } as AppointmentCreateInput} onClose={vi.fn()} />,
    );

    expect(
      await screen.findByText(/Nenhum horário livre nos próximos 30 dias/),
    ).toBeInTheDocument();
    expect(
      screen.queryAllByRole("button", { name: /· \d{2}:\d{2}$/ }),
    ).toHaveLength(0);
  });

  it("falha ao carregar os agendamentos mostra o erro, sem travar o formulário", async () => {
    falharLista = true;
    render(<FormsNewAppointment onClose={vi.fn()} />);

    expect(
      await screen.findByText(/Não foi possível carregar os horários livres/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Adicionar à agenda/ }),
    ).toBeInTheDocument();
  });

  it("na edição não mostra sugestões nem busca a lista", async () => {
    render(
      <FormsNewAppointment appointment={appointmentRecord()} onClose={vi.fn()} />,
    );

    await screen.findByDisplayValue("Mariana Costa");
    expect(
      screen.queryByText("Próximos horários livres"),
    ).not.toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith("/appointments");
  });
});
