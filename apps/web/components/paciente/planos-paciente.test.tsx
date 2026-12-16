// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// Ambiente lento (sandbox com CPU compartilhada): o carregamento do plano
// passa por três chamadas assíncronas e o `findBy*`/`waitFor` padrão
// (1000 ms) nem sempre alcança — 5000 ms estabiliza sem mudar asserções.
configure({ asyncUtilTimeout: 5000 });
import type {
  FoodRecord,
  MealListData,
  MeasurementRecord,
  PatientRecord,
  PlanoModeloRecord,
  PlanoPacienteRecord,
} from "@salgaapp/shared";
import {
  calculateAge,
  calculateGet,
  calculateTmb,
} from "@salgaapp/shared";
import { toast } from "sonner";
import { PlanosPacienteTab } from "./planos-paciente";

const { apiMock, pdfMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  pdfMock: {
    baixarPlanoAlimentarPdf: vi.fn(
      async (_dados: unknown, _tipo?: unknown, _opcoes?: unknown) =>
        undefined,
    ),
    gerarPlanoAlimentarPdfBlob: vi.fn(
      async (_dados: unknown, _tipo?: unknown, _opcoes?: unknown) => ({
        blob: new Blob(["%PDF-1.4"], { type: "application/pdf" }),
        filename: "plano-alimentar-mariana.pdf",
      }),
    ),
  },
}));

vi.mock("../../lib/baixar-plano-alimentar-pdf", () => pdfMock);

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: class ApiError extends Error {
    status?: number;
    constructor(message: string, status?: number) {
      super(message);
      this.status = status;
    }
  },
}));

// A confirmação dupla em persona é testada em lib/persona.test.ts; aqui
// ela resolve sempre (fora de persona, a função real já resolve).
vi.mock("../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const PACIENTE_ID = "123e4567-e89b-12d3-a456-426614174001";

function planoExemplo(
  overrides: Partial<PlanoPacienteRecord> = {},
): PlanoPacienteRecord {
  return {
    id: "plan-1",
    pacienteId: PACIENTE_ID,
    nome: "Emagrecimento — semana 1",
    descricao: "Plano para perda de peso.",
    objetivo: "Emagrecimento",
    categoria: "Clínico",
    metaKcal: 1800,
    distribuicaoMacros: null,
    versaoDe: null,
    criadoPor: "nutri-1",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    refeicoes: [
      {
        id: "ref-1",
        refeicaoId: null,
        nome: "Café da manhã",
        descricao: null,
        tipo: "composta",
        categoria: "cafe_da_manha",
        horario: "07:00",
        ordem: 0,
        porcaoGramas: 200,
        energiaKcal: 350,
        proteinaG: 15,
        lipidiosG: 8,
        carboidratoG: 45,
        fibraG: 4,
        sodioMg: 200,
        itens: [
          {
            id: "item-1",
            alimentoId: "food-1",
            alimentoNome: "Arroz branco",
            gramas: 200,
            medidaId: null,
            medidaDescricao: null,
            quantidadeMedida: null,
            ordem: 0,
            energiaKcal: 260,
            proteinaG: 5.4,
            lipidiosG: 0.6,
            carboidratoG: 56,
            fibraG: null,
            sodioMg: 2,
            substitutos: [],
            refeicaoEspecial: null,
          },
        ],
      },
      {
        id: "ref-2",
        refeicaoId: null,
        nome: "Almoço",
        descricao: null,
        tipo: "composta",
        categoria: "almoco",
        horario: "12:30",
        ordem: 1,
        porcaoGramas: 100,
        energiaKcal: 76,
        proteinaG: 4.8,
        lipidiosG: 0.5,
        carboidratoG: 13.6,
        fibraG: 2,
        sodioMg: 1,
        itens: [
          {
            id: "item-2",
            alimentoId: "food-2",
            alimentoNome: "Feijão cozido",
            gramas: 100,
            medidaId: null,
            medidaDescricao: null,
            quantidadeMedida: null,
            ordem: 0,
            energiaKcal: 76,
            proteinaG: 4.8,
            lipidiosG: 0.5,
            carboidratoG: 13.6,
            fibraG: 2,
            sodioMg: 1,
            substitutos: [],
            refeicaoEspecial: null,
          },
        ],
      },
    ],
    totais: {
      energiaKcal: 336,
      proteinaG: 10.2,
      lipidiosG: 1.1,
      carboidratoG: 69.6,
      fibraG: 2,
      sodioMg: 3,
    },
    ...overrides,
  };
}

function modeloExemplo(
  overrides: Partial<PlanoModeloRecord> = {},
): PlanoModeloRecord {
  return {
    id: "modelo-1",
    nome: "Emagrecimento — rotina prática",
    descricao: "Modelo para perda de peso.",
    objetivo: "Emagrecimento",
    categoria: "Rotina prática",
    metaKcal: 1800,
    publicado: true,
    restricoes: [],
    criadoPor: "nutri-1",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    refeicoes: [
      {
        id: "ref-m1",
        refeicaoId: null,
        nome: "Café da manhã",
        descricao: null,
        tipo: "composta",
        categoria: "cafe_da_manha",
        horario: "07:00",
        ordem: 0,
        porcaoGramas: 200,
        energiaKcal: 350,
        proteinaG: 15,
        lipidiosG: 8,
        carboidratoG: 45,
        fibraG: 4,
        sodioMg: 200,
        itens: [],
      },
      {
        id: "ref-m2",
        refeicaoId: null,
        nome: "Almoço",
        descricao: null,
        tipo: "composta",
        categoria: "almoco",
        horario: "12:30",
        ordem: 1,
        porcaoGramas: 100,
        energiaKcal: 76,
        proteinaG: 4.8,
        lipidiosG: 0.5,
        carboidratoG: 13.6,
        fibraG: 2,
        sodioMg: 1,
        itens: [],
      },
    ],
    totais: {
      energiaKcal: 426,
      proteinaG: 19.8,
      lipidiosG: 8.5,
      carboidratoG: 58.6,
      fibraG: 6,
      sodioMg: 201,
    },
    usos: 3,
    ...overrides,
  };
}

const resumoExemplo = {
  planoId: "plan-1",
  totais: {
    energiaKcal: 336,
    proteinaG: 10.2,
    lipidiosG: 1.1,
    carboidratoG: 69.6,
    fibraG: 2,
    sodioMg: 3,
  },
  metaKcal: 1800,
  getKcal: 2200,
  tmbKcal: 1600,
  ultimaMedicaoEm: new Date("2026-12-01T10:00:00.000Z"),
  alvoKcal: 1800,
  diferencaKcal: -1464,
  dadosAusentes: [{ alimento: "Arroz branco", nutriente: "Fibra" }],
};

function pacienteExemplo(): PatientRecord {
  return {
    id: PACIENTE_ID,
    nome: "Mariana Costa",
    dataNascimento: "15/03/1990",
    sexo: "F",
    contato: "91999999999",
    email: "mariana@example.com",
    telefone: "91999999999",
    objetivo: "Emagrecimento",
    profissao: null,
    rotinaTrabalho: null,
    duracaoMedia: null,
    tempoSentado: null,
    alergias: [],
    condicoes: [],
    medicamentos: [],
    observacoes: null,
    anamnese: null,
    arquivadoEm: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
  } as unknown as PatientRecord;
}

function medicaoExemplo(): MeasurementRecord {
  return {
    id: "77777777-7777-4777-8777-000000000001",
    pacienteId: PACIENTE_ID,
    data: "2026-12-08",
    pesoKg: 70,
    alturaCm: 165,
    circunferencias: { cintura: 78, quadril: 102 },
    dobrasCutaneas: null,
    nivelAtividade: "moderado",
    tmbKcal: 1600,
    getKcal: 2200,
    imc: 25.7,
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
  };
}

function alimentoExemplo(
  overrides: Partial<FoodRecord> = {},
): FoodRecord {
  return {
    id: "food-1",
    fonte: "taco",
    idExterno: "1",
    nome: "Arroz branco",
    nomeBusca: "arroz branco",
    grupo: "Cereais e derivados",
    porcaoReferencia: 100,
    energiaKcal: 130,
    proteinaG: 2.7,
    lipidiosG: 0.3,
    carboidratoG: 28,
    fibraG: 0,
    sodioMg: 1,
    outros: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function receitaExemplo(
  overrides: Partial<MealListData> = {},
): MealListData {
  return {
    id: "meal-1",
    nome: "Omelete com queijo",
    descricao: "Omelete simples com queijo minas.",
    tipo: "composta",
    porcaoGramas: 150,
    energiaKcal: 220,
    proteinaG: 16,
    lipidiosG: 15,
    carboidratoG: 2,
    fibraG: 0,
    sodioMg: 300,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    itens: [
      {
        id: "ritem-1",
        alimentoId: "food-2",
        nome: "Ovo",
        gramas: 100,
        medidaId: null,
        medidaDescricao: null,
        quantidadeMedida: null,
        ordem: 0,
        alimento: {
          porcaoReferencia: 100,
          energiaKcal: 150,
          proteinaG: 12,
          carboidratoG: 1,
          lipidiosG: 10,
          fibraG: 0,
          sodioMg: 140,
        },
      },
      {
        id: "ritem-2",
        alimentoId: "food-4",
        nome: "Queijo minas",
        gramas: 50,
        medidaId: null,
        medidaDescricao: null,
        quantidadeMedida: null,
        ordem: 1,
        alimento: {
          porcaoReferencia: 100,
          energiaKcal: 140,
          proteinaG: 8,
          carboidratoG: 1,
          lipidiosG: 11,
          fibraG: 0,
          sodioMg: 320,
        },
      },
    ],
    usos: 1,
    ...overrides,
  };
}

function planoComEspecial(): PlanoPacienteRecord {
  const plano = planoExemplo();
  const almoco = plano.refeicoes[1]!;
  return {
    ...plano,
    refeicoes: [
      plano.refeicoes[0]!,
      {
        ...almoco,
        itens: [
          ...almoco.itens,
          {
            id: "item-esp-1",
            alimentoId: null,
            alimentoNome: "Omelete com queijo",
            gramas: 150,
            medidaId: null,
            medidaDescricao: null,
            quantidadeMedida: null,
            ordem: 1,
            energiaKcal: 220,
            proteinaG: 16,
            lipidiosG: 15,
            carboidratoG: 2,
            fibraG: 0,
            sodioMg: 300,
            substitutos: [],
            refeicaoEspecial: {
              refeicaoId: "meal-1",
              nome: "Omelete com queijo",
              descricao: "Omelete simples com queijo minas.",
              tipo: "composta",
              itens: [
                {
                  alimentoId: "food-2",
                  alimentoNome: "Ovo",
                  gramas: 100,
                  energiaKcal: 150,
                  proteinaG: 12,
                  lipidiosG: 10,
                  carboidratoG: 1,
                  fibraG: 0,
                  sodioMg: 140,
                },
                {
                  alimentoId: "food-4",
                  alimentoNome: "Queijo minas",
                  gramas: 50,
                  energiaKcal: 70,
                  proteinaG: 4,
                  lipidiosG: 5.5,
                  carboidratoG: 0.5,
                  fibraG: 0,
                  sodioMg: 160,
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url === `/patients/${PACIENTE_ID}`) {
      return { paciente: pacienteExemplo() };
    }
    if (url === `/patients/${PACIENTE_ID}/measurements`) {
      return { medicoes: [medicaoExemplo()] };
    }
    if (url.startsWith("/patients/") && url.endsWith("/plans")) {
      return {
        planos: { items: [planoExemplo()], total: 1, page: 1, pageSize: 50 },
      };
    }
    if (url === "/plans/plan-1/summary") {
      return { resumo: resumoExemplo };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
});

describe("PlanosPacienteTab — aba antiga com dados reais", () => {
  it("carrega o plano real no layout antigo: nome, KPIs, refeições por categoria", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/patients/" + PACIENTE_ID + "/plans",
      );
    });

    const nomeInput = screen.getByLabelText("Nome do plano") as HTMLInputElement;
    await waitFor(() => {
      expect(nomeInput).toHaveValue("Emagrecimento — semana 1");
    });
    // Totais locais: 260 (arroz 200 g) + 76 (feijão 100 g) = 336 kcal
    // (KPI de energia distribuída + total diário).
    expect(screen.getAllByText(/336/)).toHaveLength(2);
    // Título da refeição + selo da categoria.
    expect(screen.getAllByText("Café da manhã")).toHaveLength(2);
    expect(screen.getAllByText("Almoço")).toHaveLength(2);
    expect(screen.getByText("Arroz branco")).toBeInTheDocument();
    expect(screen.getByText("Feijão cozido")).toBeInTheDocument();
    // O construtor não existe mais nesta aba.
    expect(screen.queryByText(/Começar de um modelo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Alvo × planejado/)).not.toBeInTheDocument();
  });

  it("mostra estado vazio quando o paciente não tem planos", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return { paciente: pacienteExemplo() };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [] };
      }
      if (url.startsWith("/patients/")) {
        return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);

    expect(
      await screen.findByText(/Nenhum plano alimentar ainda/),
    ).toBeInTheDocument();
  });

  it("estima TMB/GET da última medição e aplica a estimativa como meta", async () => {
    // Valores esperados calculados com as mesmas fórmulas do shared
    // (Mifflin, mulher, 70 kg, 165 cm, moderado 1,55).
    const idade = calculateAge("1990-03-15", new Date().toISOString().slice(0, 10));
    const base = { pesoKg: 70, alturaCm: 165, idade, sexo: "F" as const };
    const tmb = calculateTmb(base, "mifflin");
    const get = calculateGet({ ...base, fatorAtividade: 1.55, formula: "mifflin" });
    const fmt0 = (value: number) =>
      value.toLocaleString("pt-BR", { maximumFractionDigits: 0 });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    // O carregamento do plano passa por três chamadas assíncronas; em
    // ambiente lento o `findByText` padrão (1000 ms) não alcança.
    await screen.findByText("Arroz branco", {}, { timeout: 5000 });

    expect(
      await screen.findByText(`Metabolismo basal: ${fmt0(tmb)} kcal/dia`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Gasto diário estimado: ${fmt0(get)} kcal`),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Aplicar estimativa" }));

    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1",
          expect.objectContaining({
            method: "PATCH",
            data: expect.objectContaining({ metaKcal: Math.round(get) }),
          }),
        );
      },
      { timeout: 4000 },
    );
  }, 15000);

  it("salva a porção editada na API (PUT /plans/:id/meals)", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return { paciente: pacienteExemplo() };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [medicaoExemplo()] };
      }
      if (url.startsWith("/patients/") && url.endsWith("/plans")) {
        return {
          planos: { items: [planoExemplo()], total: 1, page: 1, pageSize: 50 },
        };
      }
      if (url === "/plans/plan-1/summary") {
        return { resumo: resumoExemplo };
      }
      if (url === "/plans/plan-1/meals") {
        return { plano: planoExemplo() };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.change(
      screen.getByLabelText("Porção de Arroz branco em gramas"),
      { target: { value: "100" } },
    );

    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Café da manhã",
                  categoria: "cafe_da_manha",
                  itens: expect.arrayContaining([
                    expect.objectContaining({
                      alimentoNome: "Arroz branco",
                      gramas: 100,
                    }),
                  ]),
                }),
              ]),
            }),
          }),
        );
      },
      { timeout: 4000 },
    );
  });

  it("cria refeição nova com categoria e salva com alimento", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return { paciente: pacienteExemplo() };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [medicaoExemplo()] };
      }
      if (url.startsWith("/patients/") && url.endsWith("/plans")) {
        return {
          planos: { items: [planoExemplo()], total: 1, page: 1, pageSize: 50 },
        };
      }
      if (url === "/plans/plan-1/summary") {
        return { resumo: resumoExemplo };
      }
      if (url.startsWith("/foods?")) {
        return {
          items: [alimentoExemplo()],
          total: 1,
          page: 1,
          pageSize: 20,
        };
      }
      if (url === "/plans/plan-1/meals") {
        return { plano: planoExemplo() };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getByRole("button", { name: "Nova refeição" }));
    fireEvent.change(screen.getByLabelText("Nome da refeição"), {
      target: { value: "Lanche da tarde" },
    });
    fireEvent.change(screen.getByLabelText("Categoria"), {
      target: { value: "lanche" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar refeição" }));

    expect(await screen.findByText("Lanche da tarde")).toBeInTheDocument();
    expect(screen.getByText("Lanche")).toBeInTheDocument();

    // A refeição nasce vazia e só é salva quando recebe um alimento.
    fireEvent.click(screen.getAllByText("Adicionar alimento")[2]!);
    fireEvent.change(screen.getByPlaceholderText("Buscar alimento..."), {
      target: { value: "arroz" },
    });
    // "Arroz branco" já existe na refeição de café da manhã; a opção do
    // modal é a segunda ocorrência — esperar o resultado da busca carregar.
    await waitFor(() => {
      expect(screen.getAllByText("Arroz branco")).toHaveLength(2);
    });
    const opcoes = screen.getAllByText("Arroz branco");
    fireEvent.click(opcoes[opcoes.length - 1]!);
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar à refeição" }),
    );

    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Lanche da tarde",
                  categoria: "lanche",
                  itens: expect.arrayContaining([
                    expect.objectContaining({
                      alimentoNome: "Arroz branco",
                      gramas: 100,
                    }),
                  ]),
                }),
              ]),
            }),
          }),
        );
      },
      { timeout: 4000 },
    );
  }, 20000);

  it("aplica um modelo e mostra o plano criado com as refeições por categoria", async () => {
    const aplicado = planoExemplo({
      id: "plan-3",
      nome: "Emagrecimento — rotina prática",
      versaoDe: "modelo-1",
    });
    let lista = [planoExemplo()];
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string }) => {
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url.startsWith("/plan-templates?")) {
          return {
            modelos: { items: [modeloExemplo()], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (
          url === "/plan-templates/modelo-1/aplicar" &&
          config?.method === "POST"
        ) {
          lista = [aplicado, planoExemplo()];
          return { plano: { planoId: "plan-3", nome: aplicado.nome } };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          return {
            planos: { items: lista, total: lista.length, page: 1, pageSize: 50 },
          };
        }
        if (url === "/plans/plan-3/summary") {
          return { resumo: { ...resumoExemplo, planoId: "plan-3" } };
        }
        if (url === "/plans/plan-1/summary") {
          return { resumo: resumoExemplo };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getByRole("button", { name: "Usar modelo" }));
    expect(
      await screen.findByText("Emagrecimento — rotina prática"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("Aplicar ao paciente"));

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/plan-templates/modelo-1/aplicar",
        expect.objectContaining({
          method: "POST",
          data: expect.objectContaining({ pacienteId: PACIENTE_ID }),
        }),
      );
    });
    // Após aplicar, o plano aplicado abre na aba, com as refeições nas
    // categorias correspondentes (café da manhã e almoço).
    await waitFor(() => {
      expect(screen.getByText("Aplicado de modelo")).toBeInTheDocument();
    });
    expect(screen.getAllByText("Café da manhã")).toHaveLength(2);
    expect(screen.getAllByText("Almoço")).toHaveLength(2);
  });

  it("duplica o plano pela API e abre a cópia", async () => {
    const copia = planoExemplo({
      id: "plan-2",
      nome: "Emagrecimento — semana 1 (cópia)",
      versaoDe: "plan-1",
    });
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string }) => {
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url === "/plans/plan-1/duplicate" && config?.method === "POST") {
          return { plano: copia };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          return {
            planos: { items: [planoExemplo()], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (url === "/plans/plan-1/summary") {
          return { resumo: resumoExemplo };
        }
        if (url === "/plans/plan-2/summary") {
          return { resumo: { ...resumoExemplo, planoId: "plan-2" } };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getByRole("button", { name: "Duplicar" }));

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/plans/plan-1/duplicate",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const nomeInput = screen.getByLabelText("Nome do plano") as HTMLInputElement;
    await waitFor(() => {
      expect(nomeInput).toHaveValue("Emagrecimento — semana 1 (cópia)");
    });
  });

  it("cria um plano novo a partir do rascunho ao adicionar o primeiro alimento", async () => {
    const posts: { url: string; data: unknown }[] = [];
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          if (config?.method === "POST") {
            posts.push({ url, data: config.data });
            return { plano: planoExemplo({ id: "plan-novo", nome: "Novo plano" }) };
          }
          return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
        }
        if (url.startsWith("/foods?")) {
          return {
            items: [alimentoExemplo()],
            total: 1,
            page: 1,
            pageSize: 20,
          };
        }
        if (url === "/plans/plan-novo/summary") {
          return { resumo: { ...resumoExemplo, planoId: "plan-novo" } };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    expect(
      await screen.findByText(/Nenhum plano alimentar ainda/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Novo plano" }));
    expect(
      await screen.findByText("Novo plano — não salvo"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Nova refeição" }));
    fireEvent.change(screen.getByLabelText("Nome da refeição"), {
      target: { value: "Jantar" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar refeição" }));
    // Título da refeição + selo da categoria.
    expect(await screen.findAllByText("Jantar")).toHaveLength(2);

    fireEvent.click(screen.getAllByText("Adicionar alimento")[0]!);
    fireEvent.change(screen.getByPlaceholderText("Buscar alimento..."), {
      target: { value: "arroz" },
    });
    expect(await screen.findByText("Arroz branco")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Arroz branco"));
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar à refeição" }),
    );

    await waitFor(
      () => {
        expect(posts).toHaveLength(1);
        const corpo = posts[0]?.data as Record<string, unknown>;
        const refeicoes = corpo.refeicoes as {
          nome: string;
          categoria: string;
          itens: { alimentoNome: string; gramas: number }[];
        }[];
        expect(refeicoes[0]?.nome).toBe("Jantar");
        expect(refeicoes[0]?.categoria).toBe("jantar");
        expect(refeicoes[0]?.itens[0]?.alimentoNome).toBe("Arroz branco");
        expect(refeicoes[0]?.itens[0]?.gramas).toBe(100);
      },
      { timeout: 4000 },
    );
  }, 10000);
});

describe("PlanosPacienteTab — rodada 2 (ficha/plano alimentar)", () => {
  function mockPlanoComSubstituto() {
    const plano = planoExemplo();
    plano.refeicoes[0]!.itens[0]!.substitutos = [
      {
        alimentoId: "food-3",
        alimentoNome: "Batata doce",
        gramas: 100,
        energiaKcal: 77,
        proteinaG: 1.3,
        lipidiosG: 0.1,
        carboidratoG: 18.4,
        fibraG: 2.1,
        sodioMg: 7,
      },
    ];
    return plano;
  }

  function mockPadraoComPlano(
    plano: PlanoPacienteRecord,
    extra?: (url: string, config?: { method?: string; data?: unknown }) => unknown,
  ) {
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (extra) {
          const resultado = extra(url, config);
          if (resultado !== undefined) return resultado as never;
        }
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          return {
            planos: { items: [plano], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (url === "/plans/plan-1/summary") {
          return { resumo: resumoExemplo };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );
  }

  it("item 1: nome do plano em linha própria e tag sem sobrepor o nome", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    const nomeInput = screen.getByLabelText("Nome do plano");
    const tag = screen.getByText("Rascunho editável");
    // A tag não está na mesma linha do input (não é irmã dele).
    expect(nomeInput.parentElement).not.toContainElement(tag);
    expect(tag.className).toContain("whitespace-nowrap");
    expect(nomeInput).toHaveValue("Emagrecimento — semana 1");
  });

  it("item 2: aumentar um slider diminui os outros dois, mantendo 100%", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    // Distribuição inicial do plano sem distribuição própria: 50/30/20.
    const carbs = screen.getByLabelText(
      "Distribuição de Carboidratos",
    ) as HTMLInputElement;
    const proteins = screen.getByLabelText(
      "Distribuição de Proteínas",
    ) as HTMLInputElement;
    const fats = screen.getByLabelText(
      "Distribuição de Lipídios",
    ) as HTMLInputElement;
    expect(carbs).toHaveValue("50");
    expect(proteins).toHaveValue("30");
    expect(fats).toHaveValue("20");

    // Carboidrato para 70: sobram 30 para 30/20 → proteínas 18, lipídios 12.
    fireEvent.change(carbs, { target: { value: "70" } });
    expect(carbs).toHaveValue("70");
    expect(proteins).toHaveValue("18");
    expect(fats).toHaveValue("12");
    expect(screen.getByText(/100% · equilibrado/)).toBeInTheDocument();
  });

  it("item 3: cards do total diário na ordem carboidratos, proteínas, lipídios", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    const total = screen
      .getByText("Total diário do plano")
      .closest("section")!;
    const labels = Array.from(total.querySelectorAll("div"))
      .map((el) => el.textContent)
      .filter((text) =>
        ["Carboidratos", "Proteínas", "Lipídios"].includes(text ?? ""),
      );
    expect(labels).toEqual(["Carboidratos", "Proteínas", "Lipídios"]);
  });

  it("item 4: ESC fecha o modal de adicionar alimento e a lupa não cobre o placeholder", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getAllByText("Adicionar alimento")[0]!);
    const titulo = await screen.findByRole("heading", {
      name: "Adicionar alimento",
    });
    expect(titulo).toBeInTheDocument();

    // A lupa fica centralizada à esquerda, fora do texto do campo: o input
    // usa padding próprio (pl-9), sem o `.form-control` que o anulava.
    const busca = screen.getByPlaceholderText(
      "Buscar alimento...",
    ) as HTMLInputElement;
    expect(busca.className).toContain("pl-9");
    expect(busca.className).not.toContain("form-control");
    const lupa = busca.parentElement?.querySelector("svg");
    expect(lupa?.getAttribute("class") ?? "").toContain("top-1/2");

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByRole("heading", { name: "Adicionar alimento" }),
      ).not.toBeInTheDocument();
    });
  });

  it("item 5: o botão de substituto usa o ícone de troca, não o de copiar", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    const botao = screen.getAllByTitle("Adicionar substituto")[0]!;
    const icone = botao.querySelector("svg");
    expect(icone?.getAttribute("class") ?? "").toContain(
      "lucide-arrow-left-right",
    );
    expect(icone?.getAttribute("class") ?? "").not.toContain("lucide-copy");
  });

  it("item 6: substituto mostra quantidade e macros, é salvo e não soma nos totais", async () => {
    const plano = mockPlanoComSubstituto();
    mockPadraoComPlano(plano, (url, config) => {
      if (url === "/plans/plan-1/meals") {
        return { plano: planoExemplo() };
      }
      return undefined;
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    // Substituto salvo no plano: nome, macros da porção e porção editável.
    expect(
      screen.getByText("↳ Substituto: Batata doce"),
    ).toBeInTheDocument();
    expect(screen.getByText(/77 kcal/)).toBeInTheDocument();
    const porcao = screen.getByLabelText(
      "Porção do substituto Batata doce em gramas",
    ) as HTMLInputElement;
    expect(porcao).toHaveValue(100);

    // Totais do plano: só os alimentos normais (260 + 76 = 336 kcal).
    expect(screen.getAllByText(/336/)).toHaveLength(2);

    // Mudar a porção do substituto salva o plano com o substituto novo.
    fireEvent.change(porcao, { target: { value: "200" } });
    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Café da manhã",
                  itens: expect.arrayContaining([
                    expect.objectContaining({
                      alimentoNome: "Arroz branco",
                      substitutos: expect.arrayContaining([
                        expect.objectContaining({
                          alimentoNome: "Batata doce",
                          gramas: 200,
                          energiaKcal: 154,
                        }),
                      ]),
                    }),
                  ]),
                }),
              ]),
            }),
          }),
        );
      },
      { timeout: 4000 },
    );
    // Mesmo após a edição, os totais continuam sem o substituto.
    expect(screen.getAllByText(/336/)).toHaveLength(2);
  });

  it("item 6: adicionar substituto pelo painel salva no plano com a porção informada", async () => {
    mockPadraoComPlano(planoExemplo(), (url, config) => {
      if (url.startsWith("/foods?")) {
        return {
          items: [
            alimentoExemplo({
              id: "food-3",
              nome: "Batata doce",
              energiaKcal: 77,
              proteinaG: 1.3,
              lipidiosG: 0.1,
              carboidratoG: 18.4,
              fibraG: 2.1,
              sodioMg: 7,
            }),
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        };
      }
      if (url === "/plans/plan-1/meals") {
        return { plano: planoExemplo() };
      }
      return undefined;
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getAllByTitle("Adicionar substituto")[0]!);
    fireEvent.change(
      screen.getByPlaceholderText("Buscar alimento substituto..."),
      { target: { value: "batata" } },
    );
    await waitFor(() => {
      expect(screen.getByText("Batata doce")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("Batata doce"));
    fireEvent.change(
      screen.getByLabelText("Porção do substituto em gramas"),
      { target: { value: "100" } },
    );
    fireEvent.click(screen.getByText("Adicionar substituto"));

    expect(
      await screen.findByText("↳ Substituto: Batata doce"),
    ).toBeInTheDocument();
    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Café da manhã",
                  itens: expect.arrayContaining([
                    expect.objectContaining({
                      alimentoNome: "Arroz branco",
                      substitutos: expect.arrayContaining([
                        expect.objectContaining({
                          alimentoNome: "Batata doce",
                          gramas: 100,
                        }),
                      ]),
                    }),
                  ]),
                }),
              ]),
            }),
          }),
        );
      },
      { timeout: 4000 },
    );
  }, 10000);

  it("comparar porções: clique abre macros lado a lado com diferença percentual", async () => {
    mockPadraoComPlano(mockPlanoComSubstituto());

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("↳ Substituto: Batata doce");

    // Substituto tem seletor de medida caseira, como o item normal.
    expect(
      screen.getByLabelText("Medida caseira de Batata doce"),
    ).toBeInTheDocument();
    // Fora da tolerância: nenhuma tag de compatível antes ou depois.
    expect(screen.queryByText("✓ Alimento compatível")).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByLabelText(
        "Comparar porções de Batata doce com Arroz branco",
      ),
    );

    // Nas porções prescritas (200 g × 100 g), diferença relativa ao
    // principal: 77 vs 260 kcal = -70,4%; 18,4 vs 56 g de carboidrato.
    expect(screen.getByText("Batata doce (100 g) × Arroz branco (200 g)")).toBeInTheDocument();
    expect(screen.getByText("-70,4%")).toBeInTheDocument();
    expect(screen.getByText("-67,1%")).toBeInTheDocument();
    expect(screen.queryByText("✓ Alimento compatível")).not.toBeInTheDocument();

    // Clicar de novo fecha a comparação.
    fireEvent.click(
      screen.getByLabelText(
        "Comparar porções de Batata doce com Arroz branco",
      ),
    );
    expect(
      screen.queryByText("Batata doce (100 g) × Arroz branco (200 g)"),
    ).not.toBeInTheDocument();
  }, 10000);

  it("comparar porções: dentro de 20% em todos os macros ganha a tag de compatível", async () => {
    const plano = mockPlanoComSubstituto();
    plano.refeicoes[0]!.itens[0]!.substitutos = [
      {
        alimentoId: "food-3",
        alimentoNome: "Batata doce",
        gramas: 300,
        medidaDescricao: "unidade média",
        quantidadeMedida: 2,
        // Principal (200 g): 260 kcal, P 5,4 g, C 56 g, L 0,6 g.
        energiaKcal: 234,
        proteinaG: 5.4,
        lipidiosG: 0.6,
        carboidratoG: 50,
        fibraG: 6,
        sodioMg: 20,
      },
    ];
    mockPadraoComPlano(plano);

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("↳ Substituto: Batata doce");

    expect(screen.getByText("✓ Alimento compatível")).toBeInTheDocument();
    fireEvent.click(
      screen.getByLabelText(
        "Comparar porções de Batata doce com Arroz branco",
      ),
    );
    expect(screen.getByText("-10,0%")).toBeInTheDocument();
    expect(screen.getAllByText("✓ Alimento compatível")).toHaveLength(2);
  }, 10000);

  it("comparar: principal e substituto iguais, com a mesma medida, dão 0% e tag de compatível", async () => {
    const plano = mockPlanoComSubstituto();
    // Mesmo alimento, mesma porção e mesmos nutrientes do principal
    // (Arroz branco, 200 g): o substituto é uma cópia do item.
    plano.refeicoes[0]!.itens[0]!.substitutos = [
      {
        alimentoId: "food-1",
        alimentoNome: "Arroz branco",
        gramas: 200,
        energiaKcal: 260,
        proteinaG: 5.4,
        lipidiosG: 0.6,
        carboidratoG: 56,
        fibraG: null,
        sodioMg: 2,
      },
    ];
    mockPadraoComPlano(plano, (url) => {
      if (url === "/foods/food-1/medidas") {
        return {
          medidas: [
            {
              id: "med-1",
              alimentoId: "food-1",
              alimentoNome: "Arroz branco",
              descricao: "colher de sopa",
              gramas: 30,
              padrao: true,
              criadoPor: null,
              criadoPorNome: null,
              arquivadoEm: null,
              criadoEm: new Date("2026-12-01T10:00:00.000Z"),
              atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
            },
          ],
        };
      }
      return undefined;
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("↳ Substituto: Arroz branco");

    // Seleciona a MESMA medida nos dois (principal e substituto):
    // 200 g com medida de 30 g arredonda para cima nos dois lados
    // (7 × 30 g = 210 g). Antes, o seletor do substituto não recebia
    // os gramas da tela e caía para 1 × 30 g, gerando percentual
    // diferente para alimentos iguais.
    const seletores = await screen.findAllByLabelText(
      "Medida caseira de Arroz branco",
    );
    expect(seletores).toHaveLength(2);
    for (const seletor of seletores) {
      await waitFor(() => {
        expect((seletor as HTMLSelectElement).options.length).toBeGreaterThan(
          1,
        );
      });
      fireEvent.change(seletor, { target: { value: "med-1" } });
    }

    const botao = screen.getByLabelText(
      "Comparar porções de Arroz branco com Arroz branco",
    );
    // Botão de verdade, no estilo de botão do site, texto "comparar".
    expect(botao).toHaveTextContent("comparar");
    expect(botao.className).toContain("btn-secondary");
    fireEvent.click(botao);

    expect(
      screen.getByText("Arroz branco (210 g) × Arroz branco (210 g)"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("0,0%")).toHaveLength(4);
    expect(screen.getAllByText("✓ Alimento compatível")).toHaveLength(2);
  }, 10000);

  it("alimento especial: cada alimento de dentro tem seletor de medida caseira", async () => {
    mockPadraoComPlano(planoComEspecial());

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Omelete com queijo");

    expect(screen.getByLabelText("Medida caseira de Ovo")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Medida caseira de Queijo minas"),
    ).toBeInTheDocument();
  }, 10000);

  it("item 7: aplicar modelo permite selecionar as refeições", async () => {
    const aplicado = planoExemplo({
      id: "plan-3",
      nome: "Emagrecimento — rotina prática",
      versaoDe: "modelo-1",
    });
    let lista = [planoExemplo()];
    let dadosAplicar: unknown;
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url.startsWith("/plan-templates?")) {
          return {
            modelos: { items: [modeloExemplo()], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (
          url === "/plan-templates/modelo-1/aplicar" &&
          config?.method === "POST"
        ) {
          dadosAplicar = config.data;
          lista = [aplicado, planoExemplo()];
          return { plano: { planoId: "plan-3", nome: aplicado.nome } };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          return {
            planos: { items: lista, total: lista.length, page: 1, pageSize: 50 },
          };
        }
        if (url === "/plans/plan-3/summary") {
          return { resumo: { ...resumoExemplo, planoId: "plan-3" } };
        }
        if (url === "/plans/plan-1/summary") {
          return { resumo: resumoExemplo };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getByRole("button", { name: "Usar modelo" }));
    expect(
      await screen.findByText("Emagrecimento — rotina prática"),
    ).toBeInTheDocument();

    // Todas começam selecionadas; desmarcar o almoço aplica só o café.
    fireEvent.click(
      screen.getByRole("button", {
        name: /Selecionar refeições \(2 de 2 selecionadas\)/,
      }),
    );
    const almoco = screen.getByRole("checkbox", { name: /Almoço/ });
    expect(almoco).toBeChecked();
    fireEvent.click(almoco);
    expect(
      screen.getByRole("button", {
        name: /Ocultar refeições \(1 de 2 selecionadas\)/,
      }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("Aplicar ao paciente"));
    await waitFor(() => {
      expect(dadosAplicar).toEqual({
        pacienteId: PACIENTE_ID,
        refeicaoIds: ["ref-m1"],
      });
    });
  });

  it("item 7: sem alterar a seleção, aplicar o modelo não envia refeicaoIds", async () => {
    const aplicado = planoExemplo({
      id: "plan-3",
      nome: "Emagrecimento — rotina prática",
      versaoDe: "modelo-1",
    });
    let dadosAplicar: unknown;
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url.startsWith("/plan-templates?")) {
          return {
            modelos: { items: [modeloExemplo()], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (
          url === "/plan-templates/modelo-1/aplicar" &&
          config?.method === "POST"
        ) {
          dadosAplicar = config.data;
          return { plano: { planoId: "plan-3", nome: aplicado.nome } };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          return {
            planos: { items: [planoExemplo()], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (url === "/plans/plan-1/summary") {
          return { resumo: resumoExemplo };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getByRole("button", { name: "Usar modelo" }));
    await screen.findByText("Emagrecimento — rotina prática");
    fireEvent.click(screen.getByText("Aplicar ao paciente"));

    await waitFor(() => {
      expect(dadosAplicar).toEqual({ pacienteId: PACIENTE_ID });
    });
  });
});

describe("PlanosPacienteTab — rodada 3 (ficha/plano alimentar)", () => {
  function mockPadraoComPlano(
    plano: PlanoPacienteRecord,
    extra?: (url: string, config?: { method?: string; data?: unknown }) => unknown,
  ) {
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (extra) {
          const resultado = extra(url, config);
          if (resultado !== undefined) return resultado as never;
        }
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          return {
            planos: { items: [plano], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (url === "/plans/plan-1/summary") {
          return { resumo: resumoExemplo };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );
  }

  function sliders() {
    return {
      carbs: screen.getByLabelText(
        "Distribuição de Carboidratos",
      ) as HTMLInputElement,
      proteins: screen.getByLabelText(
        "Distribuição de Proteínas",
      ) as HTMLInputElement,
      fats: screen.getByLabelText(
        "Distribuição de Lipídios",
      ) as HTMLInputElement,
    };
  }

  it("diminuir um slider não move os outros: 20/30/20 fica parcial", async () => {
    mockPadraoComPlano(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    const { carbs, proteins, fats } = sliders();
    expect(carbs).toHaveValue("50");
    fireEvent.change(carbs, { target: { value: "20" } });
    expect(carbs).toHaveValue("20");
    expect(proteins).toHaveValue("30");
    expect(fats).toHaveValue("20");
    expect(screen.getByText(/70% · parcial/)).toBeInTheDocument();
  });

  it("o preenchimento do slider acompanha o valor (--range-fill)", async () => {
    // Rodada 7, PR 1: o trilho é pintado pelo gradiente do globals.css,
    // que lê a posição do preenchimento no custom property --range-fill
    // definido inline pelo componente a partir do valor atual.
    mockPadraoComPlano(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    const { carbs, proteins, fats } = sliders();
    expect(carbs.style.getPropertyValue("--range-fill")).toBe("50%");
    expect(proteins.style.getPropertyValue("--range-fill")).toBe("30%");
    expect(fats.style.getPropertyValue("--range-fill")).toBe("20%");

    fireEvent.change(carbs, { target: { value: "20" } });
    expect(carbs.style.getPropertyValue("--range-fill")).toBe("20%");
    expect(proteins.style.getPropertyValue("--range-fill")).toBe("30%");
    expect(fats.style.getPropertyValue("--range-fill")).toBe("20%");
  });

  it("cada slider usa a cor do seu macro (--range-color)", async () => {
    // Rodada 8, PR 1: o trilho e o polegar usam a mesma cor do macro na
    // barra do Resumo e no MacroResult — verde = carboidratos, âmbar =
    // proteínas, azul = lipídios — via custom property --range-color.
    mockPadraoComPlano(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    const { carbs, proteins, fats } = sliders();
    expect(carbs.style.getPropertyValue("--range-color")).toBe("var(--green)");
    expect(proteins.style.getPropertyValue("--range-color")).toBe(
      "var(--amber)",
    );
    expect(fats.style.getPropertyValue("--range-color")).toBe("var(--blue)");
  });

  it("aumentar um slider sem estourar 100% também não move os outros", async () => {
    mockPadraoComPlano(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    const { carbs, proteins, fats } = sliders();
    fireEvent.change(carbs, { target: { value: "20" } });
    fireEvent.change(fats, { target: { value: "30" } });
    expect(carbs).toHaveValue("20");
    expect(proteins).toHaveValue("30");
    expect(fats).toHaveValue("30");
    expect(screen.getByText(/80% · parcial/)).toBeInTheDocument();
  });

  it("só quando a soma estouraria 100% os outros encolhem: 20/20/70 vira 15/15/70", async () => {
    mockPadraoComPlano(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    const { carbs, proteins, fats } = sliders();
    fireEvent.change(carbs, { target: { value: "20" } });
    fireEvent.change(proteins, { target: { value: "20" } });
    // 20/20/20: gordura para 70 somaria 110 — os outros encolhem
    // proporcionalmente (20/20 → 15/15) e a soma volta a 100.
    fireEvent.change(fats, { target: { value: "70" } });
    expect(carbs).toHaveValue("15");
    expect(proteins).toHaveValue("15");
    expect(fats).toHaveValue("70");
    expect(screen.getByText(/100% · equilibrado/)).toBeInTheDocument();
  });

  it("adicionar refeição cadastrada: entra como alimento especial dentro da refeição do dia, sem criar sessão nova", async () => {
    mockPadraoComPlano(planoExemplo(), (url) => {
      if (url.startsWith("/meals?")) {
        return {
          refeicoes: { items: [receitaExemplo()], total: 1, page: 1, pageSize: 20 },
        };
      }
      if (url === "/plans/plan-1/meals") {
        return { plano: planoExemplo() };
      }
      return undefined;
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar refeição em Almoço" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Adicionar refeição" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Buscar refeição..."), {
      target: { value: "omelete" },
    });
    expect(await screen.findByText("Omelete com queijo")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Omelete com queijo"));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar ao plano" }));

    // A refeição entra como UM item dentro do Almoço, com o selo de
    // refeição e os alimentos dela dentro (totais locais: 336 + 220).
    expect(await screen.findByText("Refeição")).toBeInTheDocument();
    expect(screen.getByText("Ovo")).toBeInTheDocument();
    expect(screen.getByText("Queijo minas")).toBeInTheDocument();
    expect(screen.getAllByText(/556/)).toHaveLength(2);

    // O autosave envia as mesmas 2 refeições do dia: o Almoço ganha o
    // item especial com a receita dentro, e nenhuma refeição nova com
    // refeicaoId é criada.
    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Almoço",
                  itens: expect.arrayContaining([
                    expect.objectContaining({
                      alimentoNome: "Omelete com queijo",
                      refeicaoEspecial: expect.objectContaining({
                        refeicaoId: "meal-1",
                        nome: "Omelete com queijo",
                        itens: expect.arrayContaining([
                          expect.objectContaining({
                            alimentoNome: "Ovo",
                            gramas: 100,
                          }),
                          expect.objectContaining({
                            alimentoNome: "Queijo minas",
                            gramas: 50,
                          }),
                        ]),
                      }),
                    }),
                  ]),
                }),
              ]),
            }),
          }),
        );
        const chamada = apiMock.apiRequest.mock.calls.find(
          (call) => call[0] === "/plans/plan-1/meals",
        );
        const refeicoes = (
          chamada?.[1]?.data as { refeicoes: unknown[] }
        ).refeicoes;
        expect(refeicoes).toHaveLength(2);
        expect(
          refeicoes.some(
            (refeicao) =>
              (refeicao as { refeicaoId?: string }).refeicaoId === "meal-1",
          ),
        ).toBe(false);
      },
      { timeout: 4000 },
    );
  }, 10000);

  it("ESC fecha o modal de adicionar refeição", async () => {
    mockPadraoComPlano(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar refeição em Almoço" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Adicionar refeição" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByRole("heading", { name: "Adicionar refeição" }),
      ).not.toBeInTheDocument();
    });
  });
});

describe("PlanosPacienteTab — rodada 4 (ficha/plano alimentar)", () => {
  function mockPadrao(
    plano: PlanoPacienteRecord,
    extra?: (url: string, config?: { method?: string; data?: unknown }) => unknown,
  ) {
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (extra) {
          const resultado = extra(url, config);
          if (resultado !== undefined) return resultado as never;
        }
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          return {
            planos: { items: [plano], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (url === "/plans/plan-1/summary") {
          return { resumo: resumoExemplo };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );
  }

  function sliders() {
    return {
      carbs: screen.getByLabelText(
        "Distribuição de Carboidratos",
      ) as HTMLInputElement,
      proteins: screen.getByLabelText(
        "Distribuição de Proteínas",
      ) as HTMLInputElement,
      fats: screen.getByLabelText(
        "Distribuição de Lipídios",
      ) as HTMLInputElement,
    };
  }

  function digitarPorcentagem(label: string, valor: string) {
    const input = screen.getByLabelText(label) as HTMLInputElement;
    fireEvent.change(input, { target: { value: valor } });
    fireEvent.blur(input);
  }

  it("ponto 3: digitar a porcentagem no slider fixa o valor e os outros compensam quando passa de 100", async () => {
    mockPadrao(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    // 50/30/20: carboidrato digitado para 70 — os outros encolhem
    // proporcionalmente (30/20 → 18/12) e a soma volta a 100.
    digitarPorcentagem("Distribuição de Carboidratos em %", "70");
    const { carbs, proteins, fats } = sliders();
    expect(carbs).toHaveValue("70");
    expect(proteins).toHaveValue("18");
    expect(fats).toHaveValue("12");
    expect(screen.getByText(/100% · equilibrado/)).toBeInTheDocument();
  });

  it("ponto 3: digitar acima de 100 limita o slider em 100", async () => {
    mockPadrao(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    digitarPorcentagem("Distribuição de Carboidratos em %", "150");
    const { carbs, proteins, fats } = sliders();
    expect(carbs).toHaveValue("100");
    expect(proteins).toHaveValue("0");
    expect(fats).toHaveValue("0");
  });

  it("ponto 3: digitar abaixo do limite não move os outros sliders", async () => {
    mockPadrao(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    digitarPorcentagem("Distribuição de Proteínas em %", "10");
    const { carbs, proteins, fats } = sliders();
    expect(carbs).toHaveValue("50");
    expect(proteins).toHaveValue("10");
    expect(fats).toHaveValue("20");
    expect(screen.getByText(/80% · parcial/)).toBeInTheDocument();
  });

  it("ponto 4: o autosave mostra o indicador discreto com a hora do salvamento", async () => {
    mockPadrao(planoExemplo(), (url) => {
      if (url === "/plans/plan-1/meals") {
        return { plano: planoExemplo() };
      }
      return undefined;
    });
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.change(
      screen.getByLabelText("Porção de Arroz branco em gramas"),
      { target: { value: "250" } },
    );
    const indicador = await screen.findByRole("status");
    expect(indicador).toHaveTextContent(/Salvo às \d{2}:\d{2}/);
  }, 10000);

  it("ponto 6: cada refeição tem os dois botões e o cabeçalho não tem mais Adicionar refeição", async () => {
    mockPadrao(planoExemplo());
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    expect(
      screen.queryByRole("button", { name: "Adicionar refeição" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Adicionar refeição em Café da manhã",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Adicionar refeição em Almoço" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Adicionar alimento" }),
    ).toHaveLength(2);
  });

  it("ponto 5: alimento especial salvo volta do servidor com os alimentos dentro e a quantidade ajustável", async () => {
    mockPadrao(planoComEspecial(), (url) => {
      if (url === "/plans/plan-1/meals") {
        return { plano: planoComEspecial() };
      }
      return undefined;
    });
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Omelete com queijo");

    expect(screen.getByText("Refeição")).toBeInTheDocument();
    expect(screen.getByText("Ovo")).toBeInTheDocument();
    expect(screen.getByText("Queijo minas")).toBeInTheDocument();
    // Totais locais com o especial: 336 + 220 = 556 kcal.
    expect(screen.getAllByText(/556/)).toHaveLength(2);

    // Ovo de 100 g para 200 g (+150 kcal): o especial soma 250 g e o
    // total do plano vai para 706 kcal, sem criar refeição nova.
    fireEvent.change(screen.getByLabelText("Porção de Ovo em gramas"), {
      target: { value: "200" },
    });
    expect(screen.getAllByText(/706/)).toHaveLength(2);

    await waitFor(
      () => {
        const chamada = apiMock.apiRequest.mock.calls.find(
          (call) => call[0] === "/plans/plan-1/meals",
        );
        expect(chamada).toBeDefined();
        const refeicoes = (
          chamada?.[1]?.data as { refeicoes: unknown[] }
        ).refeicoes;
        expect(refeicoes).toHaveLength(2);
        expect(refeicoes).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              nome: "Almoço",
              itens: expect.arrayContaining([
                expect.objectContaining({
                  alimentoNome: "Omelete com queijo",
                  refeicaoEspecial: expect.objectContaining({
                    refeicaoId: "meal-1",
                    itens: expect.arrayContaining([
                      expect.objectContaining({
                        alimentoNome: "Ovo",
                        gramas: 200,
                      }),
                    ]),
                  }),
                }),
              ]),
            }),
          ]),
        );
      },
      { timeout: 4000 },
    );
  }, 10000);

  it("rodada 5 ponto 5: remover todos os alimentos do especial remove o especial junto", async () => {
    mockPadrao(planoComEspecial(), (url) => {
      if (url === "/plans/plan-1/meals") {
        return { plano: planoComEspecial() };
      }
      return undefined;
    });
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Omelete com queijo");

    // Sai o primeiro alimento: o especial continua, com 1 alimento dentro.
    fireEvent.click(
      screen.getByRole("button", { name: "Remover Ovo da refeição" }),
    );
    expect(screen.queryByText("Ovo")).not.toBeInTheDocument();
    expect(screen.getByText("Omelete com queijo")).toBeInTheDocument();

    // Sai o último: o especial sai junto, em vez de ficar com a porção
    // em 0 g (que o servidor recusaria: gramas precisa ser positivo).
    fireEvent.click(
      screen.getByRole("button", {
        name: "Remover Queijo minas da refeição",
      }),
    );
    expect(screen.queryByText("Omelete com queijo")).not.toBeInTheDocument();

    // O autosave (mesmo debounce de 800 ms) envia o Almoço sem o
    // especial: só o Feijão cozido continua nele.
    await waitFor(
      () => {
        const chamada = apiMock.apiRequest.mock.calls.find(
          (call) => call[0] === "/plans/plan-1/meals",
        );
        expect(chamada).toBeDefined();
        const refeicoes = (
          chamada?.[1]?.data as { refeicoes: unknown[] }
        ).refeicoes;
        const almoco = refeicoes.find(
          (refeicao) =>
            (refeicao as { nome?: string }).nome === "Almoço",
        ) as { itens: { alimentoNome: string }[] };
        expect(almoco.itens).toHaveLength(1);
        expect(almoco.itens[0]?.alimentoNome).toBe("Feijão cozido");
      },
      { timeout: 4000 },
    );
  }, 10000);
});

describe("PlanosPacienteTab — rodada 5 (ficha/Resumo)", () => {
  function mockComPlanos(
    planos: PlanoPacienteRecord[],
    extra?: (url: string, config?: { method?: string; data?: unknown }) => unknown,
  ) {
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (extra) {
          const resultado = extra(url, config);
          if (resultado !== undefined) return resultado as never;
        }
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          return {
            planos: { items: planos, total: planos.length, page: 1, pageSize: 50 },
          };
        }
        if (url === "/plans/plan-1/summary") {
          return { resumo: resumoExemplo };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );
  }

  it("o autosave avisa a ficha: onPlanosChange recebe a lista com o plano salvo", async () => {
    const aoMudar = vi.fn();
    // Arroz de 200 g para 100 g: 260 → 130 kcal, total 336 → 206 kcal.
    const atualizado = planoExemplo({
      totais: {
        energiaKcal: 206,
        proteinaG: 7.5,
        lipidiosG: 0.8,
        carboidratoG: 41.6,
        fibraG: 2,
        sodioMg: 2,
      },
    });
    mockComPlanos([planoExemplo()], (url) => {
      if (url === "/plans/plan-1/meals") return { plano: atualizado };
      return undefined;
    });

    render(
      <PlanosPacienteTab pacienteId={PACIENTE_ID} onPlanosChange={aoMudar} />,
    );
    await screen.findByText("Arroz branco");

    fireEvent.change(
      screen.getByLabelText("Porção de Arroz branco em gramas"),
      { target: { value: "100" } },
    );

    await waitFor(
      () => {
        expect(aoMudar).toHaveBeenLastCalledWith([atualizado]);
      },
      { timeout: 4000 },
    );
  });

  it("o plano editado vai para o começo da lista: é ele o vigente do Resumo", async () => {
    const aoMudar = vi.fn();
    const plano2 = planoExemplo({ id: "plan-2", nome: "Manutenção" });
    const plano2Atualizado = planoExemplo({
      id: "plan-2",
      nome: "Manutenção",
      totais: {
        energiaKcal: 206,
        proteinaG: 7.5,
        lipidiosG: 0.8,
        carboidratoG: 41.6,
        fibraG: 2,
        sodioMg: 2,
      },
    });
    mockComPlanos([planoExemplo(), plano2], (url) => {
      if (url === "/plans/plan-2/meals") return { plano: plano2Atualizado };
      return undefined;
    });

    render(
      <PlanosPacienteTab pacienteId={PACIENTE_ID} onPlanosChange={aoMudar} />,
    );
    await screen.findByText("Arroz branco");

    fireEvent.change(screen.getByLabelText("Plano alimentar"), {
      target: { value: "plan-2" },
    });
    await waitFor(() => {
      expect(
        screen.getByLabelText("Nome do plano") as HTMLInputElement,
      ).toHaveValue("Manutenção");
    });

    fireEvent.change(
      screen.getByLabelText("Porção de Arroz branco em gramas"),
      { target: { value: "100" } },
    );

    await waitFor(
      () => {
        // A lista que a ficha recebe já vem ordenada como a API ordena
        // (atualização desc): o plano salvo — o vigente — é o primeiro.
        expect(aoMudar).toHaveBeenLastCalledWith([
          plano2Atualizado,
          planoExemplo(),
        ]);
      },
      { timeout: 4000 },
    );
  });

  it("excluir avisa a ficha com a lista sem o plano", async () => {
    const aoMudar = vi.fn();
    mockComPlanos([planoExemplo()], (url, config) => {
      if (url === "/plans/plan-1" && config?.method === "DELETE") {
        return { status: "ok" };
      }
      return undefined;
    });

    render(
      <PlanosPacienteTab pacienteId={PACIENTE_ID} onPlanosChange={aoMudar} />,
    );
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar exclusão" }),
    );

    await waitFor(
      () => {
        expect(aoMudar).toHaveBeenLastCalledWith([]);
      },
      { timeout: 4000 },
    );
  });
});

describe("PlanosPacienteTab — PDF do plano alimentar (layout P2)", () => {
  it("PDF do nutricionista gera o documento completo em vez de imprimir a tela", async () => {
    const imprimir = vi
      .spyOn(window, "print")
      .mockImplementation(() => undefined);
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(
      screen.getByRole("button", { name: "PDF do nutricionista" }),
    );

    // Gerar pergunta se inclui medidas caseiras, avisando a leve
    // alteração de valores.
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
      expect(pdfMock.baixarPlanoAlimentarPdf).toHaveBeenCalledTimes(1);
    });
    expect(imprimir).not.toHaveBeenCalled();
    const dados = pdfMock.baixarPlanoAlimentarPdf.mock.calls[0]?.[0] as unknown as {
      nome: string;
      pacienteNome: string;
      metaKcal: number | null;
      refeicoes: {
        nome: string;
        horario: string | null;
        itens: { nome: string; gramas: number }[];
      }[];
    };
    expect(dados.nome).toBe("Emagrecimento — semana 1");
    expect(dados.pacienteNome).toBe("Mariana Costa");
    expect(dados.metaKcal).toBe(1800);
    expect(dados.refeicoes.map((refeicao) => refeicao.nome)).toEqual([
      "Café da manhã",
      "Almoço",
    ]);
    expect(dados.refeicoes[0]?.itens[0]).toEqual(
      expect.objectContaining({ nome: "Arroz branco", gramas: 200 }),
    );
    expect(pdfMock.baixarPlanoAlimentarPdf.mock.calls[0]?.[1]).toBe(
      "nutricionista",
    );
    expect(pdfMock.baixarPlanoAlimentarPdf.mock.calls[0]?.[2]).toEqual({
      incluirMedidasCaseiras: true,
    });
    imprimir.mockRestore();
  });

  it("PDF do paciente gera o documento simplificado", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getByRole("button", { name: "PDF do paciente" }));

    expect(
      await screen.findByRole("dialog", {
        name: "Incluir medidas caseiras no PDF?",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Só gramas" }));

    await waitFor(() => {
      expect(pdfMock.baixarPlanoAlimentarPdf).toHaveBeenCalledTimes(1);
    });
    expect(pdfMock.baixarPlanoAlimentarPdf.mock.calls[0]?.[1]).toBe(
      "paciente",
    );
    expect(pdfMock.baixarPlanoAlimentarPdf.mock.calls[0]?.[2]).toEqual({
      incluirMedidasCaseiras: false,
    });
  });

  it("Enviar por e-mail confirma destinatário e envia o PDF em anexo", async () => {
    const chamadas: { url: string; config?: { method?: string; data?: unknown } }[] = [];
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        chamadas.push({ url, config });
        if (url === "/plans/plan-1/enviar-email") {
          return { status: "ok", destinatario: "mariana@example.com" };
        }
        if (url === `/patients/${PACIENTE_ID}`) {
          return { paciente: pacienteExemplo() };
        }
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoExemplo()] };
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          return {
            planos: {
              items: [planoExemplo()],
              total: 1,
              page: 1,
              pageSize: 50,
            },
          };
        }
        if (url === "/plans/plan-1/summary") {
          return { resumo: resumoExemplo };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.click(screen.getByRole("button", { name: "Enviar por e-mail" }));

    // Modal de confirmação com destinatário, plano e aviso de saúde.
    expect(
      await screen.findByRole("dialog", { name: "Enviar plano por e-mail" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Mariana Costa \(mariana@example.com\)/)).toBeInTheDocument();
    expect(screen.getByText(/informações de saúde/)).toBeInTheDocument();
    // A pergunta de medidas caseiras fica no modal do e-mail (marcada).
    expect(
      screen.getByLabelText(/Incluir medidas caseiras no PDF/),
    ).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Enviar agora" }));

    expect(
      await screen.findByText("Plano enviado para mariana@example.com."),
    ).toBeInTheDocument();
    expect(pdfMock.gerarPlanoAlimentarPdfBlob).toHaveBeenCalledTimes(1);
    // O anexo do e-mail é o PDF do paciente (simplificado, sem macros).
    expect(pdfMock.gerarPlanoAlimentarPdfBlob.mock.calls[0]?.[1]).toBe(
      "paciente",
    );
    expect(pdfMock.gerarPlanoAlimentarPdfBlob.mock.calls[0]?.[2]).toEqual({
      incluirMedidasCaseiras: true,
    });
    const envio = chamadas.find((c) => c.url === "/plans/plan-1/enviar-email");
    expect(envio?.config?.method).toBe("POST");
    expect(envio?.config?.data).toBeInstanceOf(FormData);
  });

  it("sem e-mail cadastrado o clique avisa com toast e não envia", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return { paciente: { ...pacienteExemplo(), email: null } };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [medicaoExemplo()] };
      }
      if (url.startsWith("/patients/") && url.endsWith("/plans")) {
        return {
          planos: { items: [planoExemplo()], total: 1, page: 1, pageSize: 50 },
        };
      }
      if (url === "/plans/plan-1/summary") {
        return { resumo: resumoExemplo };
      }
      throw new Error(`URL não mockada: ${url}`);
    });
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    const botao = screen.getByRole("button", { name: "Enviar por e-mail" });
    // Clicável mesmo sem e-mail: o clique precisa avisar (antes o
    // botão desabilitado parecia não fazer nada).
    expect(botao).toBeEnabled();
    expect(
      screen.getByText(/não tem e-mail cadastrado/),
    ).toBeInTheDocument();

    fireEvent.click(botao);

    expect(toast.warning).toHaveBeenCalledWith(
      "Este paciente não tem e-mail cadastrado. Cadastre um e-mail na ficha do paciente para enviar o plano.",
    );
    expect(
      screen.queryByRole("dialog", { name: "Enviar plano por e-mail" }),
    ).not.toBeInTheDocument();
    expect(pdfMock.gerarPlanoAlimentarPdfBlob).not.toHaveBeenCalled();
  });

  it("ESC fecha o modal de confirmação sem enviar", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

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
    expect(pdfMock.gerarPlanoAlimentarPdfBlob).not.toHaveBeenCalled();
  });
});

describe("PlanosPacienteTab — observação da refeição", () => {
  function mockComObservacao() {
    const plano = planoExemplo();
    plano.refeicoes = plano.refeicoes.map((refeicao, index) =>
      index === 0
        ? {
            ...refeicao,
            // Vinculada a receita: editar a anotação não pode desvincular.
            refeicaoId: "meal-1",
            descricao: "Montar o prato com metade de salada.",
          }
        : refeicao,
    );
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return { paciente: pacienteExemplo() };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [medicaoExemplo()] };
      }
      if (url.startsWith("/patients/") && url.endsWith("/plans")) {
        return { planos: { items: [plano], total: 1, page: 1, pageSize: 50 } };
      }
      if (url === "/plans/plan-1/summary") {
        return { resumo: resumoExemplo };
      }
      if (url === "/plans/plan-1/meals") {
        return { plano };
      }
      throw new Error(`URL não mockada: ${url}`);
    });
  }

  it("mostra a anotação gravada no campo editável da refeição", async () => {
    mockComObservacao();
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    expect(screen.getByLabelText("Observação de Café da manhã")).toHaveValue(
      "Montar o prato com metade de salada.",
    );
    // Refeição sem anotação nasce com o campo vazio, também editável.
    expect(screen.getByLabelText("Observação de Almoço")).toHaveValue("");
  });

  it("editar a observação salva no autosave sem desvincular da receita", async () => {
    mockComObservacao();
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.change(screen.getByLabelText("Observação de Café da manhã"), {
      target: { value: "Beber um copo de água antes." },
    });

    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Café da manhã",
                  refeicaoId: "meal-1",
                  descricao: "Beber um copo de água antes.",
                }),
              ]),
            }),
          }),
        );
      },
      { timeout: 4000 },
    );
  });

  it("limpar a observação envia descricao null (apaga a anotação)", async () => {
    mockComObservacao();
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Arroz branco");

    fireEvent.change(screen.getByLabelText("Observação de Café da manhã"), {
      target: { value: "" },
    });

    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Café da manhã",
                  descricao: null,
                }),
              ]),
            }),
          }),
        );
      },
      { timeout: 4000 },
    );
  });
});

describe("PlanosPacienteTab — anotação do alimento especial", () => {
  function mockComEspecial(descricao: string | null) {
    const plano = planoComEspecial();
    plano.refeicoes = plano.refeicoes.map((refeicao) => ({
      ...refeicao,
      itens: refeicao.itens.map((item) =>
        item.refeicaoEspecial
          ? {
              ...item,
              refeicaoEspecial: { ...item.refeicaoEspecial, descricao },
            }
          : item,
      ),
    }));
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === `/patients/${PACIENTE_ID}`) {
        return { paciente: pacienteExemplo() };
      }
      if (url === `/patients/${PACIENTE_ID}/measurements`) {
        return { medicoes: [medicaoExemplo()] };
      }
      if (url.startsWith("/patients/") && url.endsWith("/plans")) {
        return { planos: { items: [plano], total: 1, page: 1, pageSize: 50 } };
      }
      if (url === "/plans/plan-1/summary") {
        return { resumo: resumoExemplo };
      }
      if (url === "/plans/plan-1/meals") {
        return { plano };
      }
      throw new Error(`URL não mockada: ${url}`);
    });
  }

  function chamadasPut() {
    return apiMock.apiRequest.mock.calls.filter(
      ([url]) => url === "/plans/plan-1/meals",
    );
  }

  it("com anotação: ícone indica, modal mostra o texto, editar salva e reflete no PDF", async () => {
    mockComEspecial("Omelete simples com queijo minas.");
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Omelete com queijo");

    // Ícone de edição só no item especial — alimento normal não tem.
    const icone = screen.getByRole("button", {
      name: "Editar anotação de Omelete com queijo",
    });
    expect(icone).toHaveAttribute(
      "title",
      "Anotação (sai no PDF): Omelete simples com queijo minas.",
    );
    expect(
      screen.queryByRole("button", { name: /anotação de Arroz branco/ }),
    ).not.toBeInTheDocument();

    fireEvent.click(icone);
    const campo = await screen.findByLabelText("Anotação (sai no PDF)");
    expect(campo).toHaveValue("Omelete simples com queijo minas.");

    fireEvent.change(campo, {
      target: { value: "Preparar sem sal e servir morno." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar anotação" }));

    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Almoço",
                  itens: expect.arrayContaining([
                    expect.objectContaining({
                      refeicaoEspecial: expect.objectContaining({
                        nome: "Omelete com queijo",
                        descricao: "Preparar sem sal e servir morno.",
                      }),
                    }),
                  ]),
                }),
              ]),
            }),
          }),
        );
      },
      { timeout: 4000 },
    );

    // O PDF gerado da tela já leva a anotação nova.
    fireEvent.click(screen.getByRole("button", { name: "PDF do paciente" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Só gramas" }),
    );
    await waitFor(() => {
      expect(pdfMock.baixarPlanoAlimentarPdf).toHaveBeenCalledTimes(1);
    });
    const dados = pdfMock.baixarPlanoAlimentarPdf.mock.calls[0]?.[0] as {
      refeicoes: { itens: { descricaoEspecial: string | null }[] }[];
    };
    expect(dados.refeicoes[1]?.itens[1]?.descricaoEspecial).toBe(
      "Preparar sem sal e servir morno.",
    );
  });

  it("remover a anotação envia descricao null e o ícone volta a ser de adicionar", async () => {
    mockComEspecial("Omelete simples com queijo minas.");
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Omelete com queijo");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Editar anotação de Omelete com queijo",
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Remover anotação" }),
    );

    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Almoço",
                  itens: expect.arrayContaining([
                    expect.objectContaining({
                      refeicaoEspecial: expect.objectContaining({
                        nome: "Omelete com queijo",
                        descricao: null,
                      }),
                    }),
                  ]),
                }),
              ]),
            }),
          }),
        );
      },
      { timeout: 4000 },
    );
    expect(
      screen.getByRole("button", {
        name: "Adicionar anotação em Omelete com queijo",
      }),
    ).toBeInTheDocument();
  });

  it("sem anotação: ícone discreto de adicionar abre o modal e salva o texto novo", async () => {
    mockComEspecial(null);
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Omelete com queijo");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Adicionar anotação em Omelete com queijo",
      }),
    );
    const campo = await screen.findByLabelText("Anotação (sai no PDF)");
    expect(campo).toHaveValue("");
    // Sem anotação não há o que remover.
    expect(
      screen.queryByRole("button", { name: "Remover anotação" }),
    ).not.toBeInTheDocument();

    fireEvent.change(campo, {
      target: { value: "Trocar o queijo por ricota." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar anotação" }));

    await waitFor(
      () => {
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/plans/plan-1/meals",
          expect.objectContaining({
            method: "PUT",
            data: expect.objectContaining({
              refeicoes: expect.arrayContaining([
                expect.objectContaining({
                  nome: "Almoço",
                  itens: expect.arrayContaining([
                    expect.objectContaining({
                      refeicaoEspecial: expect.objectContaining({
                        descricao: "Trocar o queijo por ricota.",
                      }),
                    }),
                  ]),
                }),
              ]),
            }),
          }),
        );
      },
      { timeout: 4000 },
    );
    expect(
      screen.getByRole("button", {
        name: "Editar anotação de Omelete com queijo",
      }),
    ).toBeInTheDocument();
  });

  it("ESC fecha o modal sem salvar o rascunho", async () => {
    mockComEspecial("Omelete simples com queijo minas.");
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Omelete com queijo");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Editar anotação de Omelete com queijo",
      }),
    );
    const campo = await screen.findByLabelText("Anotação (sai no PDF)");
    fireEvent.change(campo, { target: { value: "Rascunho descartado." } });

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", {
          name: "Anotação de Omelete com queijo",
        }),
      ).not.toBeInTheDocument();
    });
    // Passado o debounce do autosave (800 ms), nenhum PUT saiu.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(chamadasPut()).toHaveLength(0);
  });
});
