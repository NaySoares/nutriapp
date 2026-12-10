// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { MeasurementRecord } from "@salgaapp/shared";
import MedicoesTab from "./medicoes";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

// A confirmação dupla em persona é testada em lib/persona.test.ts; aqui
// ela resolve sempre (fora de persona, a função real já resolve).
vi.mock("../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

const PACIENTE_ID = "33333333-3333-4333-8333-333333333333";

function medicaoExemplo(
  overrides: Partial<MeasurementRecord> = {},
): MeasurementRecord {
  return {
    id: "77777777-7777-4777-8777-000000000001",
    pacienteId: PACIENTE_ID,
    data: "2026-12-08",
    pesoKg: 70,
    alturaCm: 165,
    circunferencias: { cintura: 78, quadril: 102 },
    dobrasCutaneas: { tricipital: 20, subescapular: 18, supraIliaca: 22, abdominal: 25 },
    nivelAtividade: "moderado",
    tmbKcal: 1400.25,
    getKcal: 2170.39,
    imc: 25.71,
    classificacaoImc: "sobrepeso",
    rcq: 0.76,
    percentualGordura: 18.41,
    massaMagraKg: 57.11,
    massaGordaKg: 12.89,
    formulaUsada: "mifflin",
    fatorUsado: 1.55,
    formulaGordura: "jackson_pollock_4",
    aguaCorporalPct: null,
    gorduraVisceral: null,
    massaMuscularKg: null,
    observacao: null,
    consultaId: null,
    registradoPorId: "11111111-1111-4111-8111-111111111111",
    criadoEm: "2026-12-08T10:00:00.000Z",
    atualizadoEm: "2026-12-08T10:00:00.000Z",
    ...overrides,
  };
}

function pacienteExemplo(overrides: Record<string, unknown> = {}) {
  return {
    id: PACIENTE_ID,
    cpf: null,
    nutricionistaId: "11111111-1111-4111-8111-111111111111",
    nome: "Maria Silva",
    dataNascimento: "15/03/1990",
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

function agendamentoExemplo() {
  return {
    id: "55555555-5555-4555-8555-555555555555",
    nutricionistaId: "11111111-1111-4111-8111-111111111111",
    pacienteId: PACIENTE_ID,
    pacienteNome: "Maria Silva",
    data: "2026-12-08",
    horario: "09:00",
    duracao: 60,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "concluida",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
  };
}

describe("MedicoesTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function mockApi(
    medicoes: MeasurementRecord[],
    pacienteOverrides: Record<string, unknown> = {},
  ) {
    const lista = [...medicoes];
    let paciente = pacienteExemplo(pacienteOverrides);
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (url === `/patients/${PACIENTE_ID}`) {
          if (config?.method === "PATCH") {
            paciente = { ...paciente, ...(config.data as Record<string, unknown>) };
          }
          return { paciente };
        }
        if (url === "/appointments") {
          return { agendamentos: [agendamentoExemplo()] };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          if (config?.method === "POST") {
            const criada = medicaoExemplo({
              id: "77777777-7777-4777-8777-000000000099",
              ...(config.data as Record<string, unknown>),
            });
            lista.unshift(criada as MeasurementRecord);
            return { medicao: criada };
          }
          return { medicoes: lista };
        }
        if (url.startsWith("/measurements/") && config?.method === "PATCH") {
          const id = url.split("/").pop();
          const atualizada = medicaoExemplo({
            id,
            ...(config.data as Record<string, unknown>),
          });
          const indice = lista.findIndex((item) => item.id === id);
          if (indice >= 0) lista[indice] = atualizada as MeasurementRecord;
          return { medicao: atualizada };
        }
        if (url.startsWith("/measurements/") && config?.method === "DELETE") {
          const id = url.split("/").pop();
          const indice = lista.findIndex((item) => item.id === id);
          if (indice >= 0) lista.splice(indice, 1);
          return { status: "ok" };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );
    return lista;
  }

  it("mostra a última medição, o histórico e a evolução", async () => {
    const medicoes = [
      medicaoExemplo(),
      medicaoExemplo({
        id: "77777777-7777-4777-8777-000000000002",
        data: "2026-11-08",
        pesoKg: 72,
        imc: 26.45,
        classificacaoImc: "sobrepeso",
        percentualGordura: null,
        rcq: null,
      }),
    ];
    mockApi(medicoes);
    render(<MedicoesTab pacienteId={PACIENTE_ID} />);

    expect((await screen.findAllByText("70,0 kg")).length).toBeGreaterThan(0);
    expect(screen.getByText("25,7")).toBeInTheDocument();
    expect(screen.getByText("Sobrepeso")).toBeInTheDocument();
    expect(screen.getByText("0,76")).toBeInTheDocument();
    expect(screen.getByText("2.170 kcal")).toBeInTheDocument();
    expect(screen.getAllByText("08/12/2026").length).toBeGreaterThan(0);
    expect(screen.getByText("08/11/2026")).toBeInTheDocument();
    expect(
      screen.getByText("Variação desde a primeira medição: -2,0 kg"),
    ).toBeInTheDocument();
  });

  it("mostra o estado vazio sem medições", async () => {
    mockApi([]);
    render(<MedicoesTab pacienteId={PACIENTE_ID} />);

    expect(
      await screen.findByText("Nenhuma medição registrada"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nenhuma medição registrada para este paciente."),
    ).toBeInTheDocument();
  });

  it("registra uma nova medição com os valores do formulário", async () => {
    mockApi([medicaoExemplo()]);
    render(<MedicoesTab pacienteId={PACIENTE_ID} />);
    await screen.findAllByText("70,0 kg");

    fireEvent.click(screen.getByRole("button", { name: "Nova medição" }));
    fireEvent.change(screen.getByLabelText(/Peso/), {
      target: { value: "71" },
    });
    fireEvent.change(screen.getByLabelText(/Altura/), {
      target: { value: "165" },
    });
    fireEvent.change(screen.getByLabelText(/Cintura/), {
      target: { value: "79" },
    });
    fireEvent.change(screen.getByLabelText(/Tricipital/), {
      target: { value: "21" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar medição" }));

    await waitFor(() => {
      const chamada = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === `/patients/${PACIENTE_ID}/measurements` &&
          call[1]?.method === "POST",
      );
      expect(chamada).toBeDefined();
      const corpo = chamada?.[1]?.data as Record<string, unknown>;
      expect(corpo.pesoKg).toBe(71);
      expect(corpo.alturaCm).toBe(165);
      expect(corpo.circunferencias).toEqual({ cintura: 79 });
      expect(corpo.dobrasCutaneas).toEqual({ tricipital: 21 });
    });
  });

  it("edita a medição e recalcula ao salvar", async () => {
    mockApi([medicaoExemplo()]);
    render(<MedicoesTab pacienteId={PACIENTE_ID} />);
    await screen.findAllByText("70,0 kg");

    fireEvent.click(screen.getByTitle("Editar medição"));
    const peso = screen.getByLabelText(/Peso/) as HTMLInputElement;
    expect(peso.value).toBe("70");
    fireEvent.change(peso, { target: { value: "69" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar medição" }));

    await waitFor(() => {
      const chamada = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === "/measurements/77777777-7777-4777-8777-000000000001" &&
          call[1]?.method === "PATCH",
      );
      expect(chamada).toBeDefined();
      expect(
        (chamada?.[1]?.data as Record<string, unknown>).pesoKg,
      ).toBe(69);
    });
  });

  it("mostra a meta de peso com o progresso", async () => {
    const medicoes = [
      medicaoExemplo(),
      medicaoExemplo({
        id: "77777777-7777-4777-8777-000000000002",
        data: "2026-11-08",
        pesoKg: 80,
        imc: 29.39,
        percentualGordura: null,
        rcq: null,
      }),
    ];
    mockApi(medicoes, { metaPesoKg: 65, metaPesoData: "2027-03-08" });
    render(<MedicoesTab pacienteId={PACIENTE_ID} />);

    await screen.findByText("Meta de peso");
    expect(screen.getByText("Meta:", { exact: false })).toBeInTheDocument();
    // De 80 kg para a meta de 65 kg; com 70 kg, 67% do caminho, faltam 5 kg.
    expect(screen.getByText(/67% da meta/)).toBeInTheDocument();
    expect(screen.getByText(/Faltam:/)).toBeInTheDocument();
  });

  it("mostra os campos de 7 dobras ao escolher a fórmula", async () => {
    mockApi([medicaoExemplo()]);
    render(<MedicoesTab pacienteId={PACIENTE_ID} />);
    await screen.findAllByText("70,0 kg");

    fireEvent.click(screen.getByRole("button", { name: "Nova medição" }));
    expect(screen.queryByLabelText(/Peitoral/)).not.toBeInTheDocument();
    // O rótulo inclui a unidade ("Coxacm"); por isso a busca é por regex.
    expect(screen.getAllByLabelText(/Coxa/)).toHaveLength(1);
    fireEvent.change(screen.getByLabelText(/Fórmula de gordura/), {
      target: { value: "jackson_pollock_7" },
    });
    expect(screen.getByLabelText(/Peitoral/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Axilar média/)).toBeInTheDocument();
    // A dobra da coxa soma-se à circunferência da coxa.
    expect(screen.getAllByLabelText(/Coxa/)).toHaveLength(2);
  });

  it("registra a bioimpedância junto com a medição", async () => {
    mockApi([medicaoExemplo()]);
    render(<MedicoesTab pacienteId={PACIENTE_ID} />);
    await screen.findAllByText("70,0 kg");

    fireEvent.click(screen.getByRole("button", { name: "Nova medição" }));
    fireEvent.change(screen.getByLabelText(/Peso/), {
      target: { value: "71" },
    });
    fireEvent.change(screen.getByLabelText(/Água corporal/), {
      target: { value: "52.5" },
    });
    fireEvent.change(screen.getByLabelText(/Gordura visceral/), {
      target: { value: "8" },
    });
    fireEvent.change(screen.getByLabelText(/Massa muscular/), {
      target: { value: "48.2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar medição" }));

    await waitFor(() => {
      const chamada = apiMock.apiRequest.mock.calls.find(
        (call) =>
          call[0] === `/patients/${PACIENTE_ID}/measurements` &&
          call[1]?.method === "POST",
      );
      expect(chamada).toBeDefined();
      const corpo = chamada?.[1]?.data as Record<string, unknown>;
      expect(corpo.aguaCorporalPct).toBe(52.5);
      expect(corpo.gorduraVisceral).toBe(8);
      expect(corpo.massaMuscularKg).toBe(48.2);
      expect(corpo.formulaGordura).toBe("jackson_pollock_4");
    });
  });

  it("compara duas medições lado a lado", async () => {
    const medicoes = [
      medicaoExemplo(),
      medicaoExemplo({
        id: "77777777-7777-4777-8777-000000000002",
        data: "2026-11-08",
        pesoKg: 72,
        imc: 26.45,
        classificacaoImc: "sobrepeso",
        percentualGordura: null,
        rcq: null,
      }),
    ];
    mockApi(medicoes);
    render(<MedicoesTab pacienteId={PACIENTE_ID} />);
    await screen.findAllByText("70,0 kg");

    fireEvent.click(
      screen.getByLabelText("Comparar medição de 08/12/2026"),
    );
    expect(
      screen.getByText("Selecione mais uma medição no histórico para comparar lado a lado."),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByLabelText("Comparar medição de 08/11/2026"),
    );

    expect(await screen.findByText("Comparação de medições")).toBeInTheDocument();
    expect(screen.getByText("Variação")).toBeInTheDocument();
    expect(screen.getAllByText("-2,0 kg").length).toBeGreaterThan(0);
  });

  it("exclui só no segundo clique de confirmação", async () => {
    mockApi([medicaoExemplo()]);
    render(<MedicoesTab pacienteId={PACIENTE_ID} />);
    await screen.findAllByText("70,0 kg");

    const botaoExcluir = screen.getByTitle("Excluir medição");
    fireEvent.click(botaoExcluir);
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/measurements/77777777-7777-4777-8777-000000000001",
      { method: "DELETE" },
    );
    fireEvent.click(botaoExcluir);

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/measurements/77777777-7777-4777-8777-000000000001",
        { method: "DELETE" },
      );
    });
  });
});
