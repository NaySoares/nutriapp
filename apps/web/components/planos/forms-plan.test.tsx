// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { MealListData, PlanoModeloRecord } from "@salgaapp/shared";
import { FormsNewPlan } from "./forms-plan";

configure({ asyncUtilTimeout: 5000 });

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

vi.mock("../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

function modeloExemplo(
  refeicoes: PlanoModeloRecord["refeicoes"],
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
    refeicoes,
    totais: {
      energiaKcal: 426,
      proteinaG: 19.8,
      lipidiosG: 8.5,
      carboidratoG: 58.6,
      fibraG: 6,
      sodioMg: 201,
    },
    usos: 3,
  };
}

function refeicaoModelo(
  overrides: Partial<PlanoModeloRecord["refeicoes"][number]> = {},
): PlanoModeloRecord["refeicoes"][number] {
  return {
    id: "ref-m1",
    refeicaoId: null,
    nome: "Almoço",
    descricao: null,
    tipo: "composta",
    categoria: "almoco",
    horario: "12:30",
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
        substitutos: [],
        refeicaoEspecial: null,
      },
    ],
    ...overrides,
  };
}

function receitaExemplo(
  overrides: Partial<MealListData> = {},
): MealListData {
  return {
    id: "meal-9",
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
    itens: [],
    usos: 0,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url.startsWith("/foods?ids=")) return [];
    if (url.startsWith("/meals?q=")) {
      return {
        refeicoes: { items: [receitaExemplo()], total: 1, page: 1, pageSize: 5 },
      };
    }
    if (url === "/plan-templates/modelo-1") {
      return { modelo: modeloExemplo([refeicaoModelo()]) };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
});

describe("FormsNewPlan — observação da refeição", () => {
  it("mostra a anotação gravada, salva a edição e limpa com null", async () => {
    const modelo = modeloExemplo([
      refeicaoModelo({ descricao: "Montar o prato com metade de salada." }),
      refeicaoModelo({
        id: "ref-m2",
        nome: "Jantar",
        categoria: "jantar",
        horario: "19:00",
        ordem: 1,
        descricao: "Jantar leve, sem fritura.",
      }),
    ]);
    render(<FormsNewPlan data={modelo} onClose={vi.fn()} />);

    const campoAlmoco = await screen.findByLabelText("Observação de Almoço");
    expect(campoAlmoco).toHaveValue("Montar o prato com metade de salada.");

    fireEvent.change(campoAlmoco, {
      target: { value: "Beber um copo de água antes." },
    });
    fireEvent.change(screen.getByLabelText("Observação de Jantar"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar alterações/ }));

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/plan-templates/modelo-1",
        expect.objectContaining({
          method: "PATCH",
          data: expect.objectContaining({
            refeicoes: expect.arrayContaining([
              expect.objectContaining({
                nome: "Almoço",
                descricao: "Beber um copo de água antes.",
              }),
              expect.objectContaining({ nome: "Jantar", descricao: null }),
            ]),
          }),
        }),
      );
    });
  });

  it("trocar a receita mantém a observação digitada no campo editável", async () => {
    const modelo = modeloExemplo([
      refeicaoModelo({
        refeicaoId: "meal-1",
        nome: "Almoço da receita",
        descricao: "Anotação digitada para este modelo.",
        itens: [],
      }),
    ]);
    render(<FormsNewPlan data={modelo} onClose={vi.fn()} />);

    const campo = await screen.findByLabelText(
      "Observação de Almoço da receita",
    );
    expect(campo).toHaveValue("Anotação digitada para este modelo.");

    // Troca a receita pela busca: a anotação digitada não some.
    fireEvent.change(screen.getByLabelText("Buscar receita"), {
      target: { value: "omelete" },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: /Omelete com queijo/ }),
    );

    expect(
      screen.getByLabelText("Observação de Omelete com queijo"),
    ).toHaveValue("Anotação digitada para este modelo.");
  });

  it("com o campo vazio, a descrição da receita escolhida vira a anotação", async () => {
    const modelo = modeloExemplo([
      refeicaoModelo({
        refeicaoId: "meal-1",
        nome: "Almoço da receita",
        descricao: null,
        itens: [],
      }),
    ]);
    render(<FormsNewPlan data={modelo} onClose={vi.fn()} />);

    expect(
      await screen.findByLabelText("Observação de Almoço da receita"),
    ).toHaveValue("");

    fireEvent.change(screen.getByLabelText("Buscar receita"), {
      target: { value: "omelete" },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: /Omelete com queijo/ }),
    );

    expect(
      screen.getByLabelText("Observação de Omelete com queijo"),
    ).toHaveValue("Omelete simples com queijo minas.");
  });
});
