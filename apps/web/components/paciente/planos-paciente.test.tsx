// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  FoodRecord,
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

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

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
    await screen.findByText("Arroz branco");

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
  });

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
  }, 10000);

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
  });
});
