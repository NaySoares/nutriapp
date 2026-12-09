// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  AppointmentRecord,
  MeasurementRecord,
  PatientRecord,
  PlanoPacienteRecord,
} from "@salgaapp/shared";
import PatientDetailPage from "./page";
import { calculateAgeByDate } from "../../../utils/date";

const { apiMock, searchParamsState } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  // URL sem `id=` simula a navegação sem paciente (caso da Agenda antes
  // da correção): a ficha não pode pedir GET /patients/null.
  searchParamsState: { value: "" },
}));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

const PACIENTE_ID = "33333333-3333-4333-8333-333333333333";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamsState.value),
  useRouter: () => ({ push: vi.fn() }),
}));

function pacienteExemplo(): PatientRecord {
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
  };
}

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
    dobrasCutaneas: null,
    nivelAtividade: "moderado",
    tmbKcal: 1400.25,
    getKcal: 2170.39,
    imc: 25.71,
    classificacaoImc: "sobrepeso",
    rcq: 0.76,
    percentualGordura: null,
    massaMagraKg: null,
    massaGordaKg: null,
    formulaUsada: "mifflin",
    fatorUsado: 1.55,
    formulaGordura: "jackson_pollock_4",
    aguaCorporalPct: null,
    gorduraVisceral: null,
    massaMuscularKg: null,
    observacao: null,
    consultaId: null,
    registradoPorId: null,
    criadoEm: "2026-12-08T10:00:00.000Z",
    atualizadoEm: "2026-12-08T10:00:00.000Z",
    ...overrides,
  };
}

function planoExemplo(): PlanoPacienteRecord {
  return {
    id: "plan-1",
    pacienteId: PACIENTE_ID,
    nome: "Emagrecimento — semana 1",
    descricao: null,
    objetivo: "Emagrecimento",
    categoria: "Clínico",
    metaKcal: 1800,
    distribuicaoMacros: null,
    versaoDe: null,
    refeicoes: [],
    totais: {
      energiaKcal: 1750,
      proteinaG: 90,
      lipidiosG: 50,
      carboidratoG: 200,
      fibraG: 20,
      sodioMg: 1500,
    },
    criadoPor: "nutri-1",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
  };
}

function agendamentoExemplo(): AppointmentRecord {
  return {
    id: "55555555-5555-4555-8555-555555555555",
    nutricionistaId: "11111111-1111-4111-8111-111111111111",
    pacienteId: PACIENTE_ID,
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
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  searchParamsState.value = `id=${PACIENTE_ID}`;
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url === `/patients/${PACIENTE_ID}`) {
      return { paciente: pacienteExemplo() };
    }
    if (url === `/patients/${PACIENTE_ID}/measurements`) {
      return {
        medicoes: [
          medicaoExemplo(),
          medicaoExemplo({
            id: "77777777-7777-4777-8777-000000000002",
            data: "2026-12-01",
            pesoKg: 72,
            getKcal: 2200,
            tmbKcal: 1420,
            imc: 26.45,
          }),
        ],
      };
    }
    if (url === `/patients/${PACIENTE_ID}/plans`) {
      return {
        planos: { items: [planoExemplo()], total: 1, page: 1, pageSize: 50 },
      };
    }
    if (url === "/appointments") {
      return { agendamentos: [agendamentoExemplo()] };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
});

describe("PatientDetailPage — aba Resumo", () => {
  it("mostra peso, IMC, GET e evolução a partir das medições reais", async () => {
    render(<PatientDetailPage />);

    expect(await screen.findAllByText("Maria Silva")).toHaveLength(2);
    // Peso atual aparece no cartão de métrica e no bloco de evolução.
    expect(screen.getAllByText(/70,0/)).toHaveLength(2);
    expect(screen.getByText("25,7")).toBeInTheDocument();
    expect(screen.getByText("Sobrepeso")).toBeInTheDocument();
    expect(screen.getByText("2.170 kcal")).toBeInTheDocument();
    expect(
      screen.getByText(/GET da última medição, 08\/12\/2026/),
    ).toBeInTheDocument();
    expect(screen.getByText("0,47")).toBeInTheDocument();
    expect(
      screen.getByText(/-2,0 kg desde a última avaliação/),
    ).toBeInTheDocument();
    expect(screen.getByText(/72,0/)).toBeInTheDocument();
  });

  it("mostra o plano vigente, as metas de macros e a próxima consulta reais", async () => {
    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    expect(
      screen.getByText(/Próxima consulta: 15\/01\/2027, 09:00/),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Emagrecimento — semana 1").length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("Meta de proteína diária")).toBeInTheDocument();
    expect(screen.getByText("Meta de carboidratos")).toBeInTheDocument();
    expect(screen.getByText("Meta de lipídios")).toBeInTheDocument();
    expect(
      screen.getByText(/alvo de 1\.800 kcal com distribuição 50\/30\/20%/),
    ).toBeInTheDocument();
  });

  it("exibe os dados do paciente no card superior (nome, idade, telefone, e-mail)", async () => {
    // Regressão: a API devolve `{ paciente }` e a página lia
    // `response.patient` — o card ficava vazio (sem nome, idade,
    // telefone) embora as abas carregassem. O mock aqui usa a chave
    // real da API, com nascimento em ISO e telefone preenchido.
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return {
          paciente: {
            ...pacienteExemplo(),
            dataNascimento: "1990-03-15",
            telefone: "(91) 99999-0000",
          },
        };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [] };
      }
      if (url === `/patients/${PACIENTE_ID}/plans`) {
        return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
      }
      if (url === "/appointments") {
        return { agendamentos: [] };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PatientDetailPage />);

    const idade = calculateAgeByDate(new Date("1990-03-15"));
    expect(
      await screen.findByRole("heading", { name: "Maria Silva" }),
    ).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`${idade} anos`))).toBeInTheDocument();
    expect(screen.getByText("(91) 99999-0000")).toBeInTheDocument();
    expect(screen.getByText("maria@example.com")).toBeInTheDocument();
    expect(
      screen.queryByText("Paciente não identificado"),
    ).not.toBeInTheDocument();
  });

  it("mostra os estados vazios quando não há medições nem planos", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return { paciente: pacienteExemplo() };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [] };
      }
      if (url === `/patients/${PACIENTE_ID}/plans`) {
        return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
      }
      if (url === "/appointments") {
        return { agendamentos: [] };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    expect(
      screen.getAllByText("Sem medições registradas").length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(/Nenhum plano vigente para comparar as metas de macros/),
    ).toBeInTheDocument();
    expect(screen.getByText("Sem avaliação")).toBeInTheDocument();
  });

  it("não pede GET /patients/null quando a URL vem sem id (ex.: Agenda)", async () => {
    searchParamsState.value = "";

    render(<PatientDetailPage />);

    expect(
      await screen.findByText(/Nenhum paciente selecionado/),
    ).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/patients/null"),
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalled();
  });
});

describe("PatientDetailPage — aba Anamnese", () => {
  it("não tem botão de Histórico e não mostra Rotina de trabalho", async () => {
    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    // O botão morto foi removido: o histórico (medições, planos,
    // próxima consulta) já está visível na própria ficha.
    expect(
      screen.queryByRole("button", { name: "Histórico" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Anamnese" }));

    expect(
      screen.queryByText("Rotina de trabalho"),
    ).not.toBeInTheDocument();
  });

  it("exibe a data de nascimento em dd/mm/yyyy e o sexo como dropdown", async () => {
    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    fireEvent.click(screen.getByRole("button", { name: "Anamnese" }));

    const nascimento = screen.getByDisplayValue(
      "15/03/1990",
    ) as HTMLInputElement;
    expect(nascimento).toBeInTheDocument();

    const sexo = screen.getByLabelText(
      /Sexo biológico/,
    ) as HTMLSelectElement;
    expect(sexo.tagName).toBe("SELECT");
    expect(sexo.value).toBe("F");
    expect(
      screen.getByRole("option", { name: "Feminino" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Masculino" }),
    ).toBeInTheDocument();
  });

  it("formata a data de nascimento ISO como dd/mm/yyyy (e a idade não dá NaN)", async () => {
    // Regressão: a seed grava AAAA-MM-DD e a ficha exibia o valor cru;
    // com o formato brasileiro, `new Date()` era inválido e a idade
    // do cabeçalho virava NaN.
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return {
          paciente: {
            ...pacienteExemplo(),
            dataNascimento: "1990-03-15",
          },
        };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [] };
      }
      if (url === `/patients/${PACIENTE_ID}/plans`) {
        return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
      }
      if (url === "/appointments") {
        return { agendamentos: [] };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PatientDetailPage />);

    const idade = calculateAgeByDate(new Date("1990-03-15"));
    expect(
      await screen.findByText(new RegExp(`${idade} anos`)),
    ).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Anamnese" }));
    expect(screen.getByDisplayValue("15/03/1990")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("1990-03-15")).not.toBeInTheDocument();
  });
});

describe("PatientDetailPage — aba Plano alimentar antigo", () => {
  it("exibe a versão antiga com dados fictícios (Mariana Costa)", async () => {
    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    fireEvent.click(
      screen.getByRole("button", { name: "Plano alimentar antigo" }),
    );

    expect(
      screen.getByText("Plano alimentar individual"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Mariana Costa/)).toBeInTheDocument();
    expect(screen.getByText("Rascunho editável")).toBeInTheDocument();
    expect(
      screen.getByText("Versão antiga · dados fictícios"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Necessidade energética e macros"),
    ).toBeInTheDocument();
    expect(screen.getByText("Refeições do dia")).toBeInTheDocument();
    expect(screen.getByText("Café da manhã")).toBeInTheDocument();
    expect(screen.getByText("Almoço")).toBeInTheDocument();
    expect(screen.getByText("2.450")).toBeInTheDocument();
  });

  it("não chama a API ao abrir a aba antiga", async () => {
    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    const chamadasAntes = apiMock.apiRequest.mock.calls.length;
    fireEvent.click(
      screen.getByRole("button", { name: "Plano alimentar antigo" }),
    );

    expect(
      screen.getByText("Plano alimentar individual"),
    ).toBeInTheDocument();
    expect(apiMock.apiRequest.mock.calls.length).toBe(chamadasAntes);
  });

  it("a aba atual Plano alimentar continua intacta", async () => {
    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    fireEvent.click(screen.getByRole("button", { name: "Plano alimentar" }));

    expect(
      await screen.findByText("Emagrecimento — semana 1"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Versão antiga · dados fictícios"),
    ).not.toBeInTheDocument();
    // O botão do rodapé some quando já se está na aba atual.
    expect(
      screen.queryByRole("button", { name: /Montar plano alimentar/ }),
    ).not.toBeInTheDocument();
  });

  it("cria uma refeição nova na aba antiga (só estado local)", async () => {
    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    fireEvent.click(
      screen.getByRole("button", { name: "Plano alimentar antigo" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Nova refeição" }));

    expect(
      screen.getByText("Você poderá adicionar alimentos após criar."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Criar refeição/ }));

    expect(await screen.findByText("20:30 · 0 alimentos")).toBeInTheDocument();
  });
});
