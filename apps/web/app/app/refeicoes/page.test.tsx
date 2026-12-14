// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { MealListData, MealListPage, User } from "@salgaapp/shared";
import { useAuthStore } from "../../../stores/auth-store";
import { useHeaderStore } from "../../../stores/header-store";
import { usePersonaStore } from "../../../stores/persona-store";
import MealsPage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../../lib/api", () => ({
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

const admin: User = {
  id: "admin-1",
  nome: "Admin",
  prefixoNome: null,
  email: "admin@example.com",
  role: "ADMINISTRADOR",
  crn: null,
  avatarUrl: null,
  logoPath: null,
};

function mealExemplo(overrides: Partial<MealListData> = {}): MealListData {
  return {
    id: "meal-1",
    nome: "Salada de Y",
    descricao: "Receita do alvo",
    tipo: "composta",
    porcaoGramas: 200,
    energiaKcal: 150,
    proteinaG: 5,
    lipidiosG: 3,
    carboidratoG: 20,
    fibraG: 4,
    sodioMg: 100,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    itens: [],
    usos: 0,
    criadoPor: "nutri-y",
    arquivadoEm: null,
    ...overrides,
  };
}

const refeicoes = [
  mealExemplo(),
  mealExemplo({
    id: "meal-2",
    nome: "Bolo de X",
    descricao: "Receita de outro nutricionista",
    criadoPor: "nutri-x",
  }),
  mealExemplo({
    id: "meal-3",
    nome: "Sopa base",
    descricao: "Receita sem criador",
    criadoPor: null,
  }),
];

beforeEach(() => {
  vi.clearAllMocks();
  useHeaderStore.getState().reset();
  useAuthStore.getState().setUser(admin);
  usePersonaStore.setState({ persona: null });
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url.startsWith("/meals?")) {
      const page: MealListPage = {
        items: refeicoes,
        total: refeicoes.length,
        page: 1,
        pageSize: 10,
      };
      return { refeicoes: page };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
});

describe("MealsPage — modo persona", () => {
  it("admin em persona como Y não vê editar/apagar em receita de X nem em receita sem criador", async () => {
    usePersonaStore.setState({
      persona: {
        nutricionistaId: "nutri-y",
        nome: "Nutri Y",
        email: "y@example.com",
      },
    });

    render(<MealsPage />);
    await screen.findByText("Salada de Y");
    await screen.findByText("Bolo de X");
    await screen.findByText("Sopa base");

    // Em persona o usuário atuante é o alvo Y (não-admin): receita de
    // outro nutricionista e receita sem criador (base) não mostram as ações.
    expect(screen.queryByLabelText("Editar Bolo de X")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Remover Bolo de X")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Editar Sopa base")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Remover Sopa base")).not.toBeInTheDocument();
    // A receita do próprio alvo continua gerenciável.
    expect(screen.getByLabelText("Editar Salada de Y")).toBeInTheDocument();
    expect(screen.getByLabelText("Remover Salada de Y")).toBeInTheDocument();

    usePersonaStore.setState({ persona: null });
  });

  it("fora de persona o admin vê editar/apagar em todas as receitas", async () => {
    render(<MealsPage />);
    await screen.findByText("Salada de Y");

    expect(screen.getByLabelText("Editar Bolo de X")).toBeInTheDocument();
    expect(screen.getByLabelText("Remover Sopa base")).toBeInTheDocument();
  });
});
