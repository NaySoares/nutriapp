// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { PlanoModeloRecord, User } from "@salgaapp/shared";
import { useAuthStore } from "../../../stores/auth-store";
import { useHeaderStore } from "../../../stores/header-store";
import { usePersonaStore } from "../../../stores/persona-store";
import PlansPage from "./page";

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

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const user: User = {
  id: "nutri-1",
  nome: "Ana Souza",
  prefixoNome: null,
  email: "ana@example.com",
  role: "NUTRICIONISTA",
  crn: "CRN-1 12345",
  avatarUrl: null,
  logoPath: null,
};

function modeloExemplo(
  overrides: Partial<PlanoModeloRecord> = {}
): PlanoModeloRecord {
  return {
    id: "plan-1",
    nome: "Emagrecimento — rotina prática",
    descricao: "Modelo para perda de peso com refeições simples.",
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

const modelos = [
  modeloExemplo(),
  modeloExemplo({
    id: "plan-2",
    nome: "Hipertrofia — alto carboidrato",
    descricao: "Modelo para ganho de massa.",
    objetivo: "Ganho de massa",
    categoria: "Hipertrofia",
    metaKcal: 2800,
    publicado: false,
    criadoPor: "nutri-2",
    totais: {
      energiaKcal: 2600,
      proteinaG: 150,
      lipidiosG: 75,
      carboidratoG: 320,
      fibraG: 25,
      sodioMg: 2000,
    },
    usos: 1,
  }),
];

beforeEach(() => {
  vi.clearAllMocks();
  useHeaderStore.getState().reset();
  useAuthStore.getState().setUser(user);
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url.startsWith("/plan-templates")) {
      return {
        modelos: { items: modelos, total: 2, page: 1, pageSize: 10 },
      };
    }
    throw new Error(`URL não mockada: ${url}`);
  });
});

describe("PlansPage", () => {
  it("carrega os modelos reais da API e mostra nome, energia, usos e status", async () => {
    render(<PlansPage />);

    await waitFor(() => {
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        expect.stringMatching(/^\/plan-templates\?/)
      );
    });

    // O nome aparece no KPI "Mais usado" e na tabela.
    const nomes = await screen.findAllByText("Emagrecimento — rotina prática");
    expect(nomes.length).toBe(2);
    expect(screen.getByText("Hipertrofia — alto carboidrato")).toBeInTheDocument();
    // Energia dos totais e status de cada modelo.
    expect(screen.getByText("1750")).toBeInTheDocument();
    // "Publicado" e "Rascunho" aparecem no filtro e na linha da tabela.
    expect(screen.getAllByText("Publicado").length).toBe(2);
    expect(screen.getAllByText("Rascunho").length).toBe(2);
  });

  it("mostra os KPIs com os dados reais (total, publicados e usos)", async () => {
    render(<PlansPage />);

    await screen.findAllByText("Emagrecimento — rotina prática");

    // "Modelos cadastrados" aparece no KPI e no título da seção.
    expect(screen.getAllByText("Modelos cadastrados").length).toBe(2);
    expect(screen.getByText("Planos aplicados")).toBeInTheDocument();
    // 4 usos no total (3 + 1) e 1 publicado.
    expect(screen.getAllByText("4").length).toBeGreaterThanOrEqual(1);
  });

  it("mostra editar/excluir só no modelo criado pelo nutricionista logado", async () => {
    render(<PlansPage />);

    await screen.findAllByText("Emagrecimento — rotina prática");

    expect(
      screen.getByLabelText("Editar Emagrecimento — rotina prática")
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Editar Hipertrofia — alto carboidrato")
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Remover Hipertrofia — alto carboidrato")
    ).not.toBeInTheDocument();
  });

  it("não deixa o nome longo do modelo mais usado sair do card (trunca com reticências)", async () => {
    const nomeLongo = "Reeducação alimentar — primeiros passos";
    const maisUsado = modeloExemplo({
      id: "plan-9",
      nome: nomeLongo,
      usos: 9,
    });
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/plan-templates")) {
        return {
          modelos: { items: [maisUsado, ...modelos], total: 3, page: 1, pageSize: 10 },
        };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PlansPage />);
    const kpiNome = await screen.findByTitle(nomeLongo);

    // O nome trunca com reticências em vez de estourar o card...
    expect(kpiNome).toHaveClass("truncate");
    // ...e o contêiner flex pode encolher (sem `min-w-0` o `truncate`
    // não funciona dentro de um flex e o texto sai do card).
    expect(kpiNome.parentElement).toHaveClass("min-w-0");
  });

  it("duplica o modelo pela API e adiciona a cópia na lista", async () => {
    const copia = modeloExemplo({
      id: "plan-3",
      nome: "Emagrecimento — rotina prática (cópia)",
      publicado: false,
      usos: 0,
    });
    apiMock.apiRequest.mockImplementation(async (url: string, config?: { method?: string }) => {
      if (url === "/plan-templates/plan-1/duplicate" && config?.method === "POST") {
        return { modelo: copia };
      }
      if (url.startsWith("/plan-templates")) {
        return {
          modelos: { items: modelos, total: 2, page: 1, pageSize: 10 },
        };
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<PlansPage />);
    await screen.findAllByText("Emagrecimento — rotina prática");

    fireEvent.click(
      screen.getByLabelText("Duplicar Emagrecimento — rotina prática")
    );

    await waitFor(() => {
      expect(
        screen.getByText("Emagrecimento — rotina prática (cópia)")
      ).toBeInTheDocument();
    });
  });
});

describe("PlansPage — modo persona", () => {
  it("admin em persona como Y só vê editar/excluir no modelo criado por Y", async () => {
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
    useAuthStore.getState().setUser(admin);
    usePersonaStore.setState({
      persona: {
        nutricionistaId: "nutri-1",
        nome: "Ana Souza",
        email: "ana@example.com",
      },
    });

    render(<PlansPage />);
    await screen.findAllByText("Emagrecimento — rotina prática");

    // Em persona o usuário atuante é o alvo (nutri-1): o privilégio de
    // admin não vale — o modelo do alvo mostra as ações, o de outro
    // nutricionista (nutri-2) não.
    expect(
      screen.getByLabelText("Editar Emagrecimento — rotina prática")
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Editar Hipertrofia — alto carboidrato")
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Remover Hipertrofia — alto carboidrato")
    ).not.toBeInTheDocument();

    usePersonaStore.setState({ persona: null });
  });
});
