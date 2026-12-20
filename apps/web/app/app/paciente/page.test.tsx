// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { ReactElement } from "react";
import type {
  AppointmentRecord,
  LembreteRecord,
  MeasurementRecord,
  PatientRecord,
  PlanoPacienteRecord,
  ProntuarioRecord,
} from "@salgaapp/shared";
import { toast } from "sonner";
import PatientDetailPage from "./page";
import { useHeaderStore } from "../../../stores/header-store";
import { InputSex } from "../../../components/ui/input";
import { calculateAgeByDate } from "../../../utils/date";

const { apiMock, pdfMock, searchParamsState, routerPush } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  pdfMock: {
    baixarPlanoAlimentarPdf: vi.fn(async () => undefined),
    baixarPlanoAlimentarDoRegistroPdf: vi.fn(async () => undefined),
    gerarPlanoAlimentarDoRegistroPdfBlob: vi.fn(async () => ({
      blob: new Blob(["%PDF"], { type: "application/pdf" }),
      filename: "plano-alimentar-maria-silva.pdf",
    })),
  },
  // URL sem `id=` simula a navegação sem paciente (caso da Agenda antes
  // da correção): a ficha não pode pedir GET /patients/null.
  searchParamsState: { value: "" },
  routerPush: vi.fn(),
}));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("../../../lib/baixar-plano-alimentar-pdf", () => pdfMock);

// A confirmação dupla em persona é testada em lib/persona.test.ts; aqui
// ela resolve sempre (fora de persona, a função real já resolve).
vi.mock("../../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const PACIENTE_ID = "33333333-3333-4333-8333-333333333333";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamsState.value),
  useRouter: () => ({ push: routerPush }),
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

function prontuarioExemplo(
  overrides: Partial<ProntuarioRecord> = {},
): ProntuarioRecord {
  return {
    id: "99999999-9999-4999-8999-999999999999",
    pacienteId: PACIENTE_ID,
    nivelAtividade: "Moderadamente ativo",
    esporte: "Musculação",
    frequenciaSemanal: "4 vezes por semana",
    duracaoMediaMin: 60,
    tempoSentado: "8 horas",
    sonoHoras: 7,
    aguaLitros: 2,
    alergias: ["Leite e derivados"],
    medicamentos: "Nenhum medicamento informado.",
    precaucoes: "Investigar desconforto gastrointestinal.",
    anamnese: null,
    criadoEm: "2026-12-01T10:00:00.000Z",
    atualizadoEm: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function lembreteExemplo(
  overrides: Partial<LembreteRecord> = {},
): LembreteRecord {
  return {
    id: "88888888-8888-4888-8888-888888888888",
    pacienteId: PACIENTE_ID,
    nutricionistaId: "11111111-1111-4111-8111-111111111111",
    titulo: "Revisar tolerância ao plano",
    descricao: null,
    data: "2026-12-20",
    concluido: false,
    criadoEm: "2026-12-01T10:00:00.000Z",
    atualizadoEm: "2026-12-01T10:00:00.000Z",
    ...overrides,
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
    if (url === `/patients/${PACIENTE_ID}/prontuario`) {
      return { prontuario: null };
    }
    if (url === `/patients/${PACIENTE_ID}/lembretes`) {
      return { lembretes: [] };
    }
    if (url === "/appointments") {
      return { agendamentos: [agendamentoExemplo()] };
    }
    if (url === "/plans/plan-1/enviar-email") {
      return { status: "ok", destinatario: "maria@example.com" };
    }
    if (url === `/patients/${PACIENTE_ID}/acesso-app`) {
      return {
        acesso: {
          status: "nao_liberado",
          emailLogin: null,
          emailFicha: "maria@example.com",
          deveTrocarSenha: false,
          consentimentoPendente: false,
          liberadoEm: null,
          revogadoEm: null,
          ultimoLoginEm: null,
          senhaPadraoConfigurada: true,
        },
      };
    }
    if (url === `/patients/${PACIENTE_ID}/archive`) {
      return { status: "ok", consultasCanceladas: 1 };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
});

describe("PatientDetailPage — abas e botão do aplicativo", () => {
  it("abas da web à esquerda, do aplicativo à direita com rótulo, ícones em todas e sem a antiga seção", async () => {
    render(<PatientDetailPage />);
    await screen.findByRole("heading", { name: "Maria Silva" });

    // Rótulo do grupo e ordem: web na ponta esquerda, aplicativo na
    // ponta direita (correção de 2026-12-20).
    const rotulo = screen.getByText("Aplicativo");
    const nomes = [
      "Resumo",
      "Anamnese",
      "Antropometria",
      "Plano alimentar",
      "Diário",
      "Metas",
      "Saúde",
      "Mensagens",
    ];
    const botoes = nomes.map((nome) =>
      screen.getByRole("button", { name: nome }),
    );
    for (let i = 1; i < botoes.length; i += 1) {
      expect(
        botoes[i - 1]!.compareDocumentPosition(botoes[i]!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    // Toda aba tem ícone (svg do lucide dentro do botão).
    for (const botao of botoes) {
      expect(botao.querySelector("svg")).not.toBeNull();
    }
    // Rótulo "Aplicativo" antes do grupo do aplicativo, depois do
    // grupo da web.
    expect(
      botoes[3]!.compareDocumentPosition(rotulo) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      rotulo.compareDocumentPosition(botoes[4]!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Abas do aplicativo com fundo diferente das da web.
    expect(botoes[4]!.className).toContain("bg-[var(--panel-soft)]");
    expect(botoes[0]!.className).not.toContain("bg-[var(--panel-soft)]");

    // Botão no cabeçalho, ao lado do enviar e-mail; seção antiga fora.
    expect(
      await screen.findByRole("button", { name: "Liberar aplicativo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enviar por e-mail" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Acesso ao aplicativo")).not.toBeInTheDocument();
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
      screen.getByText(/TMB 1\.400 kcal · Moderado/),
    ).toBeInTheDocument();
    // Os KPIs do Resumo seguem a ordem da Antropometria: Peso atual, IMC,
    // relação cintura/quadril e gasto energético — com os mesmos valores,
    // rótulos e detalhes, da última medição.
    expect(screen.getByText("Relação cintura/quadril")).toBeInTheDocument();
    expect(screen.getByText("0,76")).toBeInTheDocument();
    expect(
      screen.queryByText("Relação cintura/altura"),
    ).not.toBeInTheDocument();
    expect(
      screen
        .getByText("Relação cintura/quadril")
        .compareDocumentPosition(
          screen.getByText("Gasto energético estimado"),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByText(/Última medição em 08\/12\/2026 · -2,0 kg desde a anterior/),
    ).toBeInTheDocument();
    expect(screen.getByText(/72,0/)).toBeInTheDocument();
  });

  it("o Resumo reflete a medição salva na Antropometria sem recarregar a página", async () => {
    // A lista é a mesma fonte das duas abas: o POST da Antropometria
    // entra na lista que o Resumo lê.
    const medicoes: MeasurementRecord[] = [
      medicaoExemplo(),
      medicaoExemplo({
        id: "77777777-7777-4777-8777-000000000002",
        data: "2026-12-01",
        pesoKg: 72,
        getKcal: 2200,
        tmbKcal: 1420,
        imc: 26.45,
      }),
    ];
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          if (config?.method === "POST") {
            const criada = medicaoExemplo({
              id: "77777777-7777-4777-8777-000000000099",
              ...(config.data as Record<string, unknown>),
              imc: 25.34,
              getKcal: 2150,
              tmbKcal: 1390,
            });
            medicoes.unshift(criada);
            return { medicao: criada };
          }
          return { medicoes: [...medicoes] };
        }
        if (url === `/patients/${PACIENTE_ID}/plans`) {
          return {
            planos: { items: [planoExemplo()], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (url === `/patients/${PACIENTE_ID}/prontuario`) {
          return { prontuario: null };
        }
        if (url === `/patients/${PACIENTE_ID}/lembretes`) {
          return { lembretes: [] };
        }
        if (url === "/appointments") {
          return { agendamentos: [agendamentoExemplo()] };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    expect(screen.getAllByText(/70,0/)).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Antropometria" }));
    await screen.findByRole("button", { name: "Nova medição" });
    fireEvent.click(screen.getByRole("button", { name: "Nova medição" }));
    fireEvent.change(screen.getByLabelText("Data"), {
      target: { value: "2026-12-15" },
    });
    fireEvent.change(screen.getByLabelText(/Peso/), {
      target: { value: "69" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar medição" }));
    await screen.findByText("Último: 69,0 kg");

    fireEvent.click(screen.getByRole("button", { name: "Resumo" }));
    await waitFor(() => {
      expect(screen.getAllByText(/69,0/)).toHaveLength(2);
    });
    expect(screen.queryByText(/70,0/)).not.toBeInTheDocument();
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
    expect(screen.getByText("Meta de proteína")).toBeInTheDocument();
    expect(screen.getByText("Meta de carboidratos")).toBeInTheDocument();
    expect(screen.getByText("Meta de lipídios")).toBeInTheDocument();
    expect(
      screen.getByText(/alvo de 1\.800 kcal com distribuição 50\/30\/20%/),
    ).toBeInTheDocument();
  });

  it("o Resumo e o header refletem o plano salvo no Plano alimentar sem recarregar a página", async () => {
    // A lista de planos é a mesma fonte das duas abas: o autosave da aba
    // Plano alimentar entra na lista que o Resumo e o header leem.
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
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
        if (url === `/patients/${PACIENTE_ID}/prontuario`) {
          return { prontuario: null };
        }
        if (url === `/patients/${PACIENTE_ID}/lembretes`) {
          return { lembretes: [] };
        }
        if (url === "/appointments") {
          return { agendamentos: [agendamentoExemplo()] };
        }
        // O autosave devolve o eco do servidor com a meta nova.
        if (url === "/plans/plan-1" && config?.method === "PATCH") {
          const data = config.data as { metaKcal: number | null };
          return {
            plano: { ...planoExemplo(), metaKcal: data.metaKcal },
          };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    expect(screen.getByText("1.800 kcal/dia")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Plano alimentar" }));
    await screen.findByText("Aplicar estimativa", {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar estimativa" }));

    // Autosave (debounce de 800 ms) → PATCH → a lista da ficha atualiza.
    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1",
          expect.objectContaining({ method: "PATCH" }),
        );
      },
      { timeout: 5000 },
    );
    const chamadaPatch = apiMock.apiRequest.mock.calls.find(
      (call) => call[0] === "/plans/plan-1" && call[1]?.method === "PATCH",
    );
    const metaSalva = (
      chamadaPatch?.[1]?.data as { metaKcal: number }
    ).metaKcal;
    const metaFmt = metaSalva.toLocaleString("pt-BR");

    fireEvent.click(screen.getByRole("button", { name: "Resumo" }));
    // Espera a meta nova E o sumiço da antiga: a meta nova pode aparecer
    // no header antes de o card do Resumo atualizar (sob carga, a
    // asserção imediata abaixo falhava de forma intermitente no CI).
    await waitFor(
      () => {
        expect(screen.getByText(`${metaFmt} kcal/dia`)).toBeInTheDocument();
        expect(screen.queryByText("1.800 kcal/dia")).not.toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    expect(
      screen.getByText(
        new RegExp(`alvo de ${metaFmt.replace(".", "\\.")} kcal com distribuição 50/30/20%`),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("1.800 kcal/dia")).not.toBeInTheDocument();
    // Metas na ordem C / P / L.
    expect(
      screen.getByText("Meta de carboidratos").compareDocumentPosition(
        screen.getByText("Meta de proteína"),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByText("Meta de proteína").compareDocumentPosition(
        screen.getByText("Meta de lipídios"),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  }, 20000);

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

  it("exibe a data de nascimento num datepicker e o sexo como dropdown", async () => {
    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    fireEvent.click(screen.getByRole("button", { name: "Anamnese" }));

    // Datepicker nativo (mesmo padrão dos demais campos de data): o valor
    // do input é AAAA-MM-DD; o DD/MM/AAAA só aparece no PATCH.
    const nascimento = screen.getByDisplayValue(
      "1990-03-15",
    ) as HTMLInputElement;
    expect(nascimento).toBeInTheDocument();
    expect(nascimento.type).toBe("date");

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

  it("aceita a data de nascimento ISO no datepicker (e a idade não dá NaN)", async () => {
    // Regressão: a seed grava AAAA-MM-DD e a ficha exibia o valor cru;
    // com o formato brasileiro, `new Date()` era inválido e a idade
    // do cabeçalho virava NaN. O datepicker recebe o ISO direto e a
    // idade continua calculada do valor parseado.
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
    const nascimento = screen.getByDisplayValue(
      "1990-03-15",
    ) as HTMLInputElement;
    expect(nascimento.type).toBe("date");
  });

  it("inputs da Anamnese usam a classe form-control", async () => {
    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    fireEvent.click(screen.getByRole("button", { name: "Anamnese" }));

    const nome = screen.getByDisplayValue("Maria Silva") as HTMLInputElement;
    expect(nome).toHaveClass("form-control");
  });

  it("InputSex habilitado tem fundo de token (não depende do padrão do navegador)", () => {
    // O botão "Editar cadastro" vive no header da área logada (via
    // useHeaderStore), fora do DOM desta página no teste — por isso o
    // InputSex é testado isolado aqui.
    render(<InputSex value="F" onChange={() => {}} />);
    const sexo = screen.getByLabelText(/Sexo/) as HTMLSelectElement;
    expect(sexo.className).toContain("bg-[var(--panel)]");
    expect(sexo.className).toContain("text-[var(--ink)]");
  });

  it("o bloco .form-control usa tokens do tema (sem fundo branco literal)", () => {
    // Regressão: o `.form-control` do <style jsx> da ficha tinha
    // `background: white`, `color: #324438` e `border: 1px solid #e2e9e3`
    // literais — todos os inputs da aba Anamnese (Field, NumberField,
    // selects, alergia) ficavam brancos no dark mode. Ver
    // docs/decisoes.md, "Ficha — inputs da Anamnese no dark".
    const source = readFileSync(
      "app/app/paciente/page.tsx",
      "utf-8",
    );
    const start = source.indexOf(".form-control {");
    expect(start).toBeGreaterThan(-1);
    const open = source.indexOf("{", start);
    const close = source.indexOf("}", open);
    const block = source.slice(open + 1, close);
    expect(block).toContain("background: var(--panel)");
    expect(block).toContain("color: var(--ink)");
    expect(block).toContain("border: 1px solid var(--line)");
    expect(block).not.toMatch(/background:\s*white/);
    expect(block).not.toMatch(/#e2e9e3|#324438|#72a883/);
    const focusStart = source.indexOf(".form-control:focus {", close);
    expect(focusStart).toBeGreaterThan(-1);
    const focusOpen = source.indexOf("{", focusStart);
    const focusClose = source.indexOf("}", focusOpen);
    const focusBlock = source.slice(focusOpen + 1, focusClose);
    expect(focusBlock).toContain("border-color: var(--line-strong)");
    expect(focusBlock).not.toMatch(/#72a883/);
  });
});

describe("PatientDetailPage — cabeçalho com dados reais (H2)", () => {
  function mockComPaciente(
    paciente: PatientRecord,
    prontuario: ProntuarioRecord | null = null,
  ) {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return { paciente };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [] };
      }
      if (url === `/patients/${PACIENTE_ID}/plans`) {
        return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
      }
      if (url === `/patients/${PACIENTE_ID}/prontuario`) {
        return { prontuario };
      }
      if (url === `/patients/${PACIENTE_ID}/lembretes`) {
        return { lembretes: [] };
      }
      if (url === "/appointments") {
        return { agendamentos: [] };
      }
      throw new Error(`URL não mockada: ${url}`);
    });
  }

  it("mostra o status real do paciente e não mostra 'Paciente ativo' nem 'Particular'", async () => {
    mockComPaciente({ ...pacienteExemplo(), status: "retorno_pendente" });

    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    expect(screen.getByText("Retorno Pendente")).toBeInTheDocument();
    expect(screen.queryByText("Paciente ativo")).not.toBeInTheDocument();
    expect(screen.queryByText("Particular")).not.toBeInTheDocument();
  });

  it("mostra 'Ativo' (não 'Paciente ativo') quando o paciente está ativo", async () => {
    mockComPaciente(pacienteExemplo());

    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    expect(screen.getByText("Ativo")).toBeInTheDocument();
    expect(screen.queryByText("Paciente ativo")).not.toBeInTheDocument();
  });

  it("mostra a primeira alergia do prontuário no cartão de alertas clínicos", async () => {
    mockComPaciente(
      pacienteExemplo(),
      prontuarioExemplo({ alergias: ["Amendoim", "Glúten", "Soja"] }),
    );

    render(<PatientDetailPage />);

    await screen.findAllByText("Maria Silva");
    expect(screen.getByText("Amendoim +2")).toBeInTheDocument();
    expect(screen.queryByText("Alergia a leite")).not.toBeInTheDocument();
  });

  it("mostra 'Sem alergias registradas' quando não há prontuário", async () => {
    mockComPaciente(pacienteExemplo(), null);

    render(<PatientDetailPage />);

    expect(
      await screen.findByText("Sem alergias registradas"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nenhuma alergia informada na anamnese"),
    ).toBeInTheDocument();
  });
});

describe("PatientDetailPage — salvar ficha (B2+H1)", () => {
  it("editar nome e anamnese e salvar chama PATCH e PUT com os novos valores", async () => {
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (url === `/patients/${PACIENTE_ID}` && config?.method === "PATCH") {
          return {
            paciente: { ...pacienteExemplo(), ...(config.data as object) },
          };
        }
        if (
          url === `/patients/${PACIENTE_ID}/prontuario` &&
          config?.method === "PUT"
        ) {
          return {
            prontuario: { ...prontuarioExemplo(), ...(config.data as object) },
          };
        }
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [] };
        }
        if (url === `/patients/${PACIENTE_ID}/plans`) {
          return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
        }
        if (url === `/patients/${PACIENTE_ID}/prontuario`) {
          return { prontuario: prontuarioExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/lembretes`) {
          return { lembretes: [] };
        }
        if (url === "/appointments") {
          return { agendamentos: [] };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    // O prontuário carrega numa requisição à parte: esperar as alergias
    // dele antes de editar garante que o formulário já foi preenchido.
    await screen.findAllByText("Leite e derivados");

    // O botão "Editar cadastro" vive no header (useHeaderStore), fora do
    // DOM da página: renderiza as ações do header e clica nele.
    const actions = useHeaderStore.getState().config.actions as ReactElement;
    const header = render(actions);
    fireEvent.click(header.getByRole("button", { name: "Editar cadastro" }));

    fireEvent.click(screen.getByRole("button", { name: "Anamnese" }));
    fireEvent.change(screen.getByDisplayValue("Maria Silva"), {
      target: { value: "Maria Silva Santos" },
    });
    fireEvent.change(screen.getByDisplayValue("Moderadamente ativo"), {
      target: { value: "Muito ativo" },
    });
    fireEvent.change(screen.getByDisplayValue("Nenhum medicamento informado."), {
      target: { value: "Vitamina D" },
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Salvar alterações" }),
    );

    expect(await screen.findByText("Alterações salvas.")).toBeInTheDocument();
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      `/patients/${PACIENTE_ID}`,
      {
        method: "PATCH",
        data: expect.objectContaining({ nome: "Maria Silva Santos" }),
      },
    );
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      `/patients/${PACIENTE_ID}/prontuario`,
      {
        method: "PUT",
        data: expect.objectContaining({
          nivelAtividade: "Muito ativo",
          medicamentos: "Vitamina D",
        }),
      },
    );
  });

  it("alterar a data de nascimento no datepicker salva em DD/MM/AAAA no PATCH", async () => {
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (url === `/patients/${PACIENTE_ID}` && config?.method === "PATCH") {
          return {
            paciente: { ...pacienteExemplo(), ...(config.data as object) },
          };
        }
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [] };
        }
        if (url === `/patients/${PACIENTE_ID}/plans`) {
          return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
        }
        if (url === `/patients/${PACIENTE_ID}/prontuario`) {
          return { prontuario: prontuarioExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/lembretes`) {
          return { lembretes: [] };
        }
        if (url === "/appointments") {
          return { agendamentos: [] };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    await screen.findAllByText("Leite e derivados");

    const actions = useHeaderStore.getState().config.actions as ReactElement;
    const header = render(actions);
    fireEvent.click(header.getByRole("button", { name: "Editar cadastro" }));

    fireEvent.click(screen.getByRole("button", { name: "Anamnese" }));
    const nascimento = screen.getByDisplayValue(
      "1990-03-15",
    ) as HTMLInputElement;
    expect(nascimento.type).toBe("date");
    fireEvent.change(nascimento, { target: { value: "1992-05-20" } });

    fireEvent.click(
      screen.getByRole("button", { name: "Salvar alterações" }),
    );

    expect(await screen.findByText("Alterações salvas.")).toBeInTheDocument();
    // O datepicker entrega AAAA-MM-DD; o PATCH continua em DD/MM/AAAA,
    // que é o formato que a API valida.
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      `/patients/${PACIENTE_ID}`,
      {
        method: "PATCH",
        data: expect.objectContaining({ dataNascimento: "20/05/1992" }),
      },
    );
  });

  it("salvar sem mudanças não chama PATCH nem PUT", async () => {
    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");

    fireEvent.click(
      screen.getByRole("button", { name: "Salvar alterações" }),
    );

    expect(await screen.findByText("Alterações salvas.")).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      `/patients/${PACIENTE_ID}`,
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      `/patients/${PACIENTE_ID}/prontuario`,
      expect.objectContaining({ method: "PUT" }),
    );
  });
});

describe("PatientDetailPage — lembretes (B1)", () => {
  it("cria, conclui e exclui um lembrete pela ficha", async () => {
    const criado = lembreteExemplo({
      titulo: "Ligar para a paciente",
      data: "2026-12-20",
    });
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (
          url === `/patients/${PACIENTE_ID}/lembretes` &&
          config?.method === "POST"
        ) {
          return { lembrete: criado };
        }
        if (
          url === `/lembretes/${criado.id}` &&
          config?.method === "PATCH"
        ) {
          return { lembrete: { ...criado, concluido: true } };
        }
        if (
          url === `/lembretes/${criado.id}` &&
          config?.method === "DELETE"
        ) {
          return { status: "ok" };
        }
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [] };
        }
        if (url === `/patients/${PACIENTE_ID}/plans`) {
          return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
        }
        if (url === `/patients/${PACIENTE_ID}/prontuario`) {
          return { prontuario: null };
        }
        if (url === `/patients/${PACIENTE_ID}/lembretes`) {
          return { lembretes: [] };
        }
        if (url === "/appointments") {
          return { agendamentos: [] };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    expect(
      screen.getByText("Nenhum lembrete. Adicione o primeiro abaixo."),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar lembrete" }),
    );
    fireEvent.change(screen.getByLabelText("Título do lembrete"), {
      target: { value: "Ligar para a paciente" },
    });
    fireEvent.change(screen.getByLabelText("Data do lembrete"), {
      target: { value: "2026-12-20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(
      await screen.findByText("Ligar para a paciente"),
    ).toBeInTheDocument();
    expect(screen.getByText("20/12/2026")).toBeInTheDocument();
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      `/patients/${PACIENTE_ID}/lembretes`,
      {
        method: "POST",
        data: { titulo: "Ligar para a paciente", data: "2026-12-20" },
      },
    );

    fireEvent.click(
      screen.getByLabelText('Marcar "Ligar para a paciente" como concluído'),
    );
    // A conclusão pede a confirmação dupla (assíncrona, mockada aqui)
    // antes do PATCH.
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        `/lembretes/${criado.id}`,
        { method: "PATCH", data: { concluido: true } },
      ),
    );

    fireEvent.click(
      screen.getByLabelText("Excluir lembrete Ligar para a paciente"),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        `/lembretes/${criado.id}`,
        { method: "DELETE" },
      ),
    );
    await waitFor(() =>
      expect(
        screen.queryByText("Ligar para a paciente"),
      ).not.toBeInTheDocument(),
    );
  });
});

describe("PatientDetailPage — arquivamento", () => {
  it("o botão do header abre o diálogo com as consultas futuras e confirma o arquivamento", async () => {
    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");

    // O botão "Arquivar paciente" vive no header (useHeaderStore), fora do
    // DOM da página: renderiza as ações do header e clica nele.
    const actions = useHeaderStore.getState().config.actions as ReactElement;
    const header = render(actions);
    fireEvent.click(
      header.getByRole("button", { name: "Arquivar paciente" }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Arquivar Maria Silva?",
      }),
    ).toBeInTheDocument();
    // A consulta futura mockada (15/01/2027, confirmada) aparece no aviso.
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("1 consulta futura será cancelada:"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/09:00/)).toBeInTheDocument();

    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Arquivar paciente",
      }),
    );

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        `/patients/${PACIENTE_ID}/archive`,
        { method: "POST" },
      );
    });
    expect(routerPush).toHaveBeenCalledWith("/app/pacientes");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("PatientDetailPage — alérgicos (busca + criação)", () => {
  function mockComAlergicos(
    catalogo: { q: string; items: { id: string; nome: string }[] }[],
  ) {
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (url.startsWith("/alergicos?q=")) {
          const query = new URLSearchParams(url.split("?")[1]).get("q") ?? "";
          const achado = catalogo.find((item) => item.q === query);
          return {
            items: (achado?.items ?? []).map((item) => ({
              ...item,
              nomeBusca: item.nome.toLowerCase(),
              criadoPor: null,
              arquivadoEm: null,
              criadoEm: new Date("2026-12-01T10:00:00.000Z"),
              atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
            })),
            total: achado?.items.length ?? 0,
            page: 1,
            pageSize: 20,
          };
        }
        if (url === "/alergicos" && config?.method === "POST") {
          const nome = (config.data as { nome: string }).nome;
          return {
            alergico: {
              id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
              nome,
              nomeBusca: nome.toLowerCase(),
              criadoPor: null,
              arquivadoEm: null,
              criadoEm: new Date("2026-12-01T10:00:00.000Z"),
              atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
            },
          };
        }
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [] };
        }
        if (url === `/patients/${PACIENTE_ID}/plans`) {
          return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
        }
        if (url === `/patients/${PACIENTE_ID}/prontuario`) {
          return { prontuario: prontuarioExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/lembretes`) {
          return { lembretes: [] };
        }
        if (url === "/appointments") {
          return { agendamentos: [] };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );
  }

  async function abrirAnamneseEditando() {
    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    await screen.findAllByText("Leite e derivados");

    const actions = useHeaderStore.getState().config.actions as ReactElement;
    const header = render(actions);
    fireEvent.click(header.getByRole("button", { name: "Editar cadastro" }));
    fireEvent.click(screen.getByRole("button", { name: "Anamnese" }));
  }

  it("pesquisa ao digitar e adiciona um resultado sem criar no catálogo", async () => {
    mockComAlergicos([
      {
        q: "amen",
        items: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", nome: "Amendoim" }],
      },
    ]);
    await abrirAnamneseEditando();

    fireEvent.change(
      screen.getByLabelText("Buscar ou adicionar alergia"),
      { target: { value: "amen" } },
    );

    // O resultado vem do catálogo (debounce de 300 ms).
    const resultado = await screen.findByRole("button", { name: "Amendoim" });
    fireEvent.click(resultado);

    // Entrou na lista do paciente (chip) e o catálogo não foi chamado
    // para criar: o nome já existia.
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Amendoim" }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Amendoim")).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/alergicos",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("cria no catálogo o digitado que não existe e o adiciona à lista", async () => {
    mockComAlergicos([]);
    await abrirAnamneseEditando();

    fireEvent.change(
      screen.getByLabelText("Buscar ou adicionar alergia"),
      { target: { value: "Castanha-do-pará" } },
    );

    expect(
      await screen.findByText(/Nenhum alérgico encontrado/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));

    expect(apiMock.apiRequest).toHaveBeenCalledWith("/alergicos", {
      method: "POST",
      data: { nome: "Castanha-do-pará" },
    });
    await waitFor(() =>
      expect(screen.getByText("Castanha-do-pará")).toBeInTheDocument(),
    );
  });

  it("não duplica um alérgico que já está na lista do paciente", async () => {
    mockComAlergicos([
      {
        q: "Leite",
        items: [
          { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", nome: "Leite e derivados" },
        ],
      },
    ]);
    await abrirAnamneseEditando();
    // "Leite e derivados" já vem do prontuário mockado (um chip na
    // Anamnese; o cabeçalho mostra a primeira alergia à parte).
    expect(
      screen.getAllByLabelText("Remover Leite e derivados"),
    ).toHaveLength(1);

    fireEvent.change(
      screen.getByLabelText("Buscar ou adicionar alergia"),
      { target: { value: "Leite" } },
    );
    const resultado = await screen.findByRole("button", {
      name: "Leite e derivados",
    });
    fireEvent.click(resultado);

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Leite e derivados" }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getAllByLabelText("Remover Leite e derivados"),
    ).toHaveLength(1);
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/alergicos",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

describe("PatientDetailPage — PDF do plano alimentar (layout P2)", () => {
  it("PDF do nutricionista no header gera o documento completo do plano vigente, sem imprimir a tela", async () => {
    const imprimir = vi
      .spyOn(window, "print")
      .mockImplementation(() => undefined);
    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    // Espera a lista de planos chegar (o plano vigente aparece no Resumo).
    await screen.findByText("Emagrecimento — semana 1");

    const actions = useHeaderStore.getState().config.actions as ReactElement;
    const header = render(actions);
    fireEvent.click(header.getByRole("button", { name: "PDF do nutricionista" }));

    // Gerar pergunta se inclui medidas caseiras, com o aviso.
    expect(
      await screen.findByRole("dialog", {
        name: "Incluir medidas caseiras no PDF?",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/alterar levemente os valores/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Incluir medidas caseiras" }),
    );

    await waitFor(() => {
      expect(pdfMock.baixarPlanoAlimentarDoRegistroPdf).toHaveBeenCalledWith(
        expect.objectContaining({ id: "plan-1" }),
        "Maria Silva",
        "nutricionista",
        { incluirMedidasCaseiras: true },
      );
    });
    expect(imprimir).not.toHaveBeenCalled();
    imprimir.mockRestore();
  });
});

describe("PatientDetailPage — Enviar por e-mail do resumo/cabeçalho", () => {
  it("confirma destinatário e plano e envia o PDF do plano vigente em anexo", async () => {
    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    // Espera a lista de planos chegar (plano vigente do Resumo).
    await screen.findByText("Emagrecimento — semana 1");

    fireEvent.click(screen.getByRole("button", { name: "Enviar por e-mail" }));

    expect(
      await screen.findByRole("dialog", { name: "Enviar plano por e-mail" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Maria Silva \(maria@example.com\)/),
    ).toBeInTheDocument();
    expect(screen.getByText(/informações de saúde/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Enviar agora" }));

    expect(
      await screen.findByText("Plano enviado para maria@example.com."),
    ).toBeInTheDocument();
    // O anexo do e-mail é o PDF do paciente (simplificado, sem macros).
    expect(pdfMock.gerarPlanoAlimentarDoRegistroPdfBlob).toHaveBeenCalledWith(
      expect.objectContaining({ id: "plan-1" }),
      "Maria Silva",
      "paciente",
      { incluirMedidasCaseiras: true },
    );
    const envio = apiMock.apiRequest.mock.calls.find(
      ([url]) => url === "/plans/plan-1/enviar-email",
    );
    expect(envio?.[1]?.method).toBe("POST");
    expect(envio?.[1]?.data).toBeInstanceOf(FormData);
  });

  it("sem e-mail cadastrado o clique avisa com toast e não envia", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return { paciente: { ...pacienteExemplo(), email: null } };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [] };
      }
      if (url === `/patients/${PACIENTE_ID}/plans`) {
        return {
          planos: { items: [planoExemplo()], total: 1, page: 1, pageSize: 50 },
        };
      }
      if (url === `/patients/${PACIENTE_ID}/prontuario`) {
        return { prontuario: null };
      }
      if (url === `/patients/${PACIENTE_ID}/lembretes`) {
        return { lembretes: [] };
      }
      if (url === "/appointments") {
        return { agendamentos: [] };
      }
      throw new Error(`URL não mockada: ${url}`);
    });
    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    await screen.findByText("Emagrecimento — semana 1");

    const botao = screen.getByRole("button", { name: "Enviar por e-mail" });
    // Clicável mesmo sem e-mail: o clique precisa avisar (antes o
    // botão desabilitado parecia não fazer nada).
    expect(botao).toBeEnabled();
    // Sem aviso inline abaixo do botão no cabeçalho/resumo: quem avisa
    // é o toast do clique (abaixo).
    expect(
      screen.queryByText(/não tem e-mail cadastrado/),
    ).not.toBeInTheDocument();

    fireEvent.click(botao);

    expect(toast.warning).toHaveBeenCalledWith(
      "Este paciente não tem e-mail cadastrado. Cadastre um e-mail na ficha do paciente para enviar o plano.",
    );
    expect(
      screen.queryByRole("dialog", { name: "Enviar plano por e-mail" }),
    ).not.toBeInTheDocument();
    expect(pdfMock.gerarPlanoAlimentarDoRegistroPdfBlob).not.toHaveBeenCalled();
  });

  it("ESC fecha o modal de confirmação sem enviar", async () => {
    render(<PatientDetailPage />);
    await screen.findAllByText("Maria Silva");
    await screen.findByText("Emagrecimento — semana 1");

    fireEvent.click(screen.getByRole("button", { name: "Enviar por e-mail" }));
    expect(
      await screen.findByRole("dialog", { name: "Enviar plano por e-mail" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Enviar plano por e-mail" }),
      ).not.toBeInTheDocument();
    });
    expect(pdfMock.gerarPlanoAlimentarDoRegistroPdfBlob).not.toHaveBeenCalled();
  });
});
