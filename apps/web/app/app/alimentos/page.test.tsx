// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { FoodPage, FoodRecord, User } from "@salgaapp/shared";
import { useAuthStore } from "../../../stores/auth-store";
import { useHeaderStore } from "../../../stores/header-store";
import { usePersonaStore } from "../../../stores/persona-store";
import FoodsPage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

const GRUPOS = ["Cereais e derivados", "Frutas e derivados", "Leguminosas e derivados"];

function foodRecord(overrides: Partial<FoodRecord> = {}): FoodRecord {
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
    fibraG: 0.4,
    sodioMg: 1,
    outros: null,
    criadoPor: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

/** Catálogo completo (simula o banco): a busca e a categoria são aplicadas aqui, como faria a API. */
const catalogo: FoodRecord[] = [
  foodRecord({ id: "food-1", nome: "Arroz branco", nomeBusca: "arroz branco", grupo: "Cereais e derivados" }),
  foodRecord({ id: "food-2", nome: "Arroz integral", nomeBusca: "arroz integral", grupo: "Cereais e derivados" }),
  foodRecord({ id: "food-3", nome: "Açaí", nomeBusca: "acai", grupo: "Frutas e derivados" }),
  foodRecord({ id: "food-4", nome: "Banana prata", nomeBusca: "banana prata", grupo: "Frutas e derivados" }),
  foodRecord({ id: "food-5", nome: "Feijão carioca", nomeBusca: "feijao carioca", grupo: "Leguminosas e derivados" }),
];

function semAcento(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function setupApi() {
  apiMock.apiRequest.mockImplementation(async (url: string) => {
    if (url === "/foods/grupos") return { grupos: GRUPOS };
    if (url.startsWith("/foods?")) {
      const params = new URLSearchParams(url.slice("/foods?".length));
      const q = params.get("q");
      const grupo = params.get("grupo");
      const items = catalogo.filter((food) => {
        if (q && !semAcento(food.nomeBusca).includes(semAcento(q))) return false;
        if (grupo && food.grupo !== grupo) return false;
        return true;
      });
      const page: FoodPage = { items, total: items.length, page: 1, pageSize: 50 };
      return page;
    }
    throw new Error(`URL não mockada: ${url}`);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  useHeaderStore.getState().reset();
  setupApi();
});

async function renderPage() {
  render(<FoodsPage />);
  await waitFor(
    () => {
      expect(screen.getByText("Arroz branco")).toBeInTheDocument();
      // Opções de categoria vindas de /foods/grupos (não da lista fixa).
      expect(screen.getByRole("combobox")).toHaveTextContent("Frutas e derivados");
    },
    { timeout: 5000 },
  );
}

function chamadasFoods(): string[] {
  return apiMock.apiRequest.mock.calls
    .map((call) => call[0] as string)
    .filter((url) => url.startsWith("/foods?"));
}

describe("FoodsPage — filtros", () => {
  it("carrega a primeira página sem filtros e mostra o total do catálogo", async () => {
    await renderPage();

    expect(chamadasFoods()).toEqual(["/foods?page=1&pageSize=50"]);
    expect(screen.getByText("Valores de referência por porção indicada · 5 resultados listados")).toBeInTheDocument();
    expect(screen.getByText("5 alimentos cadastrados")).toBeInTheDocument();
    expect(screen.getByText("Feijão carioca")).toBeInTheDocument();
  });

  it("envia a busca para a API e lista só o que o servidor devolve", async () => {
    await renderPage();

    fireEvent.change(screen.getByLabelText("Buscar alimento"), {
      target: { value: "açaí" },
    });

    await waitFor(
      () => {
        expect(chamadasFoods()).toContain("/foods?page=1&pageSize=50&q=a%C3%A7a%C3%AD");
      },
      { timeout: 3000 },
    );
    expect(screen.getByText("Açaí")).toBeInTheDocument();
    expect(screen.queryByText("Arroz branco")).not.toBeInTheDocument();
    expect(screen.getByText("Valores de referência por porção indicada · 1 resultados listados")).toBeInTheDocument();
    expect(screen.getByText("1 resultado")).toBeInTheDocument();
  });

  it("envia a categoria para a API com o valor real do catálogo", async () => {
    await renderPage();

    // As opções vêm de /foods/grupos, não da lista fixa (que nem casa com a TACO).
    const select = screen.getByRole("combobox");
    expect(select).toHaveTextContent("Frutas e derivados");
    expect(select).not.toHaveTextContent("Verduras e legumes");

    fireEvent.change(select, { target: { value: "Frutas e derivados" } });

    await waitFor(() => {
      expect(chamadasFoods()).toContain(
        "/foods?page=1&pageSize=50&grupo=Frutas+e+derivados",
      );
    });
    expect(screen.getByText("Açaí")).toBeInTheDocument();
    expect(screen.getByText("Banana prata")).toBeInTheDocument();
    expect(screen.queryByText("Arroz branco")).not.toBeInTheDocument();
    expect(screen.getByText("Valores de referência por porção indicada · 2 resultados listados")).toBeInTheDocument();
  });

  it("mostra 'Nenhum alimento encontrado' quando o servidor não devolve nada", async () => {
    await renderPage();

    fireEvent.change(screen.getByLabelText("Buscar alimento"), {
      target: { value: "xyz" },
    });

    await waitFor(
      () => {
        expect(screen.getByText("Nenhum alimento encontrado")).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
    expect(screen.getByText("Valores de referência por porção indicada · 0 resultados listados")).toBeInTheDocument();
  });

  it("limpar os filtros volta a listar o catálogo sem parâmetros", async () => {
    await renderPage();

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "Frutas e derivados" },
    });
    await waitFor(
      () => {
        expect(screen.queryByText("Arroz branco")).not.toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    fireEvent.click(screen.getByText("Limpar filtros"));

    await waitFor(
      () => {
        expect(screen.getByText("Arroz branco")).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    expect(chamadasFoods().at(-1)).toBe("/foods?page=1&pageSize=50");
  }, 20000);
});

describe("FoodsPage — modo persona", () => {
  it("admin em persona como Y não vê editar/apagar em alimento TACO nem em alimento de X", async () => {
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
        nutricionistaId: "nutri-y",
        nome: "Nutri Y",
        email: "y@example.com",
      },
    });
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === "/foods/grupos") return { grupos: GRUPOS };
      if (url.startsWith("/foods?")) {
        const items = [
          foodRecord({ id: "food-taco", nome: "Arroz branco", criadoPor: null }),
          foodRecord({ id: "food-x", nome: "Pão de X", criadoPor: "nutri-x" }),
          foodRecord({ id: "food-y", nome: "Salada de Y", criadoPor: "nutri-y" }),
        ];
        const page: FoodPage = { items, total: items.length, page: 1, pageSize: 50 };
        return page;
      }
      throw new Error(`URL não mockada: ${url}`);
    });

    render(<FoodsPage />);
    await screen.findByText("Arroz branco");
    await screen.findByText("Pão de X");
    await screen.findByText("Salada de Y");

    // Em persona o usuário atuante é o alvo Y (não-admin): TACO (sem
    // criador) e alimento de outro nutricionista não mostram as ações.
    expect(screen.queryByLabelText("Editar Arroz branco")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Remover Arroz branco")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Editar Pão de X")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Remover Pão de X")).not.toBeInTheDocument();
    // O alimento do próprio alvo continua gerenciável.
    expect(screen.getByLabelText("Editar Salada de Y")).toBeInTheDocument();
    expect(screen.getByLabelText("Remover Salada de Y")).toBeInTheDocument();

    usePersonaStore.setState({ persona: null });
  });
});
