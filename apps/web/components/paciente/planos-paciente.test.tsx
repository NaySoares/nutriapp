// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  MeasurementRecord,
  PlanoModeloRecord,
  PlanoPacienteRecord,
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

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const PACIENTE_ID = "123e4567-e89b-12d3-a456-426614174001";

function planoExemplo(
  overrides: Partial<PlanoPacienteRecord> = {}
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
    ],
    totais: {
      energiaKcal: 1750,
      proteinaG: 90,
      lipidiosG: 50,
      carboidratoG: 200,
      fibraG: 20,
      sodioMg: 1500,
    },
    ...overrides,
  };
}

function modeloExemplo(
  overrides: Partial<PlanoModeloRecord> = {}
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
    ],
    totais: {
      energiaKcal: 1750,
      proteinaG: 90,
      lipidiosG: 50,
      carboidratoG: 200,
      fibraG: 20,
      sodioMg: 1500,
    },
    usos: 3,
    ...overrides,
  };
}

const resumoExemplo = {
  planoId: "plan-1",
  totais: {
    energiaKcal: 1750,
    proteinaG: 90,
    lipidiosG: 50,
    carboidratoG: 200,
    fibraG: 20,
    sodioMg: 1500,
  },
  metaKcal: 1800,
  getKcal: 2200,
  tmbKcal: 1600,
  ultimaMedicaoEm: new Date("2026-12-01T10:00:00.000Z"),
  alvoKcal: 1800,
  diferencaKcal: -50,
  dadosAusentes: [{ alimento: "Arroz branco", nutriente: "Fibra" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.apiRequest.mockImplementation(async (url: string) => {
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

describe("PlanosPacienteTab", () => {
  it("carrega os planos do paciente e mostra nome, energia e meta", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/patients/" + PACIENTE_ID + "/plans");
    });

    expect(await screen.findByText("Emagrecimento — semana 1")).toBeInTheDocument();
    expect(screen.getByText(/1\.750 kcal\/dia/)).toBeInTheDocument();
    expect(screen.getByText(/meta 1\.800 kcal/)).toBeInTheDocument();
  });

  it("mostra estado vazio quando o paciente não tem planos", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/patients/")) {
        return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);

    expect(
      await screen.findByText(/Nenhum plano alimentar ainda/)
    ).toBeInTheDocument();
  });

  it("abre o detalhe com refeições, itens e resumo com alvo e dados ausentes", async () => {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Emagrecimento — semana 1");

    fireEvent.click(screen.getByLabelText("Ver detalhes de Emagrecimento — semana 1"));

    expect(await screen.findByText("Café da manhã")).toBeInTheDocument();
    expect(screen.getByText("Arroz branco")).toBeInTheDocument();
    expect(screen.getByText("200 g")).toBeInTheDocument();
    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/plans/plan-1/summary");
    });
    // Alvo = meta do plano (1800); diferença -50; fibra ausente no item.
    expect(screen.getByText(/Alvo energético: 1\.800 kcal\/dia/)).toBeInTheDocument();
    expect(screen.getByText(/Arroz branco — Fibra/)).toBeInTheDocument();
  });

  it("duplica o plano pela API e adiciona a cópia na lista", async () => {
    const copia = planoExemplo({
      id: "plan-2",
      nome: "Emagrecimento — semana 1 (cópia)",
      versaoDe: "plan-1",
    });
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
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
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Emagrecimento — semana 1");

    fireEvent.click(screen.getByLabelText("Duplicar Emagrecimento — semana 1"));

    await waitFor(() => {
      expect(
        screen.getByText("Emagrecimento — semana 1 (cópia)")
      ).toBeInTheDocument();
    });
  });

  it("exclui o plano em dois cliques pela API", async () => {
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
      if (url === "/plans/plan-1" && config?.method === "DELETE") {
        return { status: "ok" };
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
    await screen.findByText("Emagrecimento — semana 1");

    // O primeiro clique só arma a confirmação; o plano continua na lista.
    fireEvent.click(screen.getByLabelText("Excluir Emagrecimento — semana 1"));
    expect(screen.getByText("Emagrecimento — semana 1")).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/plans/plan-1",
      expect.objectContaining({ method: "DELETE" })
    );

    fireEvent.click(screen.getByText("Confirmar exclusão"));
    await waitFor(() => {
      expect(screen.queryByText("Emagrecimento — semana 1")).not.toBeInTheDocument();
    });
  });

  it("aplica um modelo ao paciente e mostra o plano criado", async () => {
    const aplicado = planoExemplo({
      id: "plan-3",
      nome: "Emagrecimento — rotina prática",
      versaoDe: "modelo-1",
    });
    let lista = [planoExemplo()];
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
      if (url.startsWith("/plan-templates?")) {
        return {
          modelos: { items: [modeloExemplo()], total: 1, page: 1, pageSize: 50 },
        };
      }
      if (url === "/plan-templates/modelo-1/aplicar" && config?.method === "POST") {
        lista = [aplicado, planoExemplo()];
        return { plano: { planoId: "plan-3", nome: aplicado.nome } };
      }
      if (url.startsWith("/patients/") && url.endsWith("/plans")) {
        return { planos: { items: lista, total: lista.length, page: 1, pageSize: 50 } };
      }
      if (url === "/plans/plan-3/summary") {
        return { resumo: { ...resumoExemplo, planoId: "plan-3" } };
      }
      if (url === "/plans/plan-1/summary") {
        return { resumo: resumoExemplo };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Emagrecimento — semana 1");

    fireEvent.click(screen.getByText("Usar modelo"));
    expect(
      await screen.findByText("Emagrecimento — rotina prática")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("Aplicar ao paciente"));

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/plan-templates/modelo-1/aplicar",
        expect.objectContaining({ method: "POST" })
      );
    });
    // Após aplicar, a lista recarrega e o plano aplicado abre no detalhe.
    await waitFor(() => {
      expect(screen.getByText("Aplicado de modelo")).toBeInTheDocument();
    });
  });
});

describe("FormsPlanoPaciente — construtor", () => {
  function medicaoConstrutor(): MeasurementRecord {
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

  /** Modelo com uma refeição livre válida (1 item), para montar e salvar. */
  function modeloComItem(): PlanoModeloRecord {
    return modeloExemplo({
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
          itens: [
            {
              id: "item-m1",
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
      ],
    });
  }

  const posts: { url: string; data: unknown }[] = [];

  beforeEach(() => {
    posts.length = 0;
    apiMock.apiRequest.mockImplementation(
      async (url: string, config?: { method?: string; data?: unknown }) => {
        if (url === `/patients/${PACIENTE_ID}/measurements`) {
          return { medicoes: [medicaoConstrutor()] };
        }
        if (url.startsWith("/plan-templates?")) {
          return {
            modelos: { items: [modeloComItem()], total: 1, page: 1, pageSize: 50 },
          };
        }
        if (url === "/plan-templates/modelo-1") {
          return { modelo: modeloComItem() };
        }
        if (url.startsWith("/foods?ids=")) {
          return [];
        }
        if (url.startsWith("/patients/") && url.endsWith("/plans")) {
          if (config?.method === "POST") {
            posts.push({ url, data: config.data });
            return { plano: planoExemplo({ nome: "Plano do modelo" }) };
          }
          return { planos: { items: [], total: 0, page: 1, pageSize: 50 } };
        }
        throw new Error(`URL não mockada: ${url}`);
      },
    );
  });

  async function abrirFormulario() {
    render(<PlanosPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText(/Nenhum plano alimentar ainda/);
    fireEvent.click(screen.getByRole("button", { name: "Novo plano" }));
    await screen.findByText("Novo plano alimentar");
  }

  async function carregarModelo() {
    fireEvent.change(screen.getByLabelText(/Começar de um modelo/), {
      target: { value: "modelo-1" },
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Nome da refeição")).toHaveValue(
        "Café da manhã",
      ),
    );
  }

  it("mostra o alvo da última medição e o planejado contra o alvo ao montar", async () => {
    await abrirFormulario();

    expect(await screen.findByText(/Alvo: 2\.200 kcal/)).toBeInTheDocument();
    expect(screen.getByText(/GET da última medição, 08\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/TMB 1\.600 kcal/)).toBeInTheDocument();
    expect(screen.getByText(/Planejado: 0 kcal/)).toBeInTheDocument();
    expect(screen.getByText(/Diferença: -2\.200 kcal \(0% do alvo\)/)).toBeInTheDocument();
  });

  it("usa o GET como meta do plano", async () => {
    await abrirFormulario();
    await screen.findByText(/Alvo: 2\.200 kcal/);

    fireEvent.click(
      screen.getByRole("button", { name: /Usar GET \(2\.200 kcal\) como meta/ }),
    );

    expect(
      screen.getByLabelText(/Meta de calorias/) as HTMLInputElement,
    ).toHaveValue(2200);
    expect(screen.getByText(/meta do plano/)).toBeInTheDocument();
  });

  it("carrega as refeições do modelo para personalizar e salva com a distribuição", async () => {
    await abrirFormulario();
    await carregarModelo();

    expect(
      screen.getByLabelText(/Nome do plano/) as HTMLInputElement,
    ).toHaveValue("Emagrecimento — rotina prática");

    fireEvent.click(screen.getByRole("button", { name: "Criar plano" }));

    await waitFor(() => expect(posts).toHaveLength(1));
    const corpo = posts[0]?.data as Record<string, unknown>;
    expect(corpo.distribuicaoMacros).toEqual({
      carboidratoPct: 50,
      proteinaPct: 30,
      gorduraPct: 20,
    });
    const refeicoes = corpo.refeicoes as { nome: string }[];
    expect(refeicoes[0]?.nome).toBe("Café da manhã");
  });

  it("bloqueia o salvamento quando a distribuição não soma 100%", async () => {
    await abrirFormulario();
    await carregarModelo();

    fireEvent.change(screen.getByLabelText(/Carboidrato/), {
      target: { value: "40" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar plano" }));

    await waitFor(() => {
      expect(vi.mocked(toast.error)).toHaveBeenCalledWith(
        "A distribuição de macros deve somar 100%.",
      );
    });
    expect(posts).toHaveLength(0);
  });
});
