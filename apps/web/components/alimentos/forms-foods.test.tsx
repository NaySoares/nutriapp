// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodRecord } from "@salgaapp/shared";
import { FormsNewFood } from "./forms-foods";

const { apiMock, toastMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  toastMock: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

vi.mock("../../lib/api", () => ({ apiRequest: apiMock.apiRequest }));
vi.mock("../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));
vi.mock("sonner", () => ({ toast: toastMock }));

const alimentoNovo: FoodRecord = {
  id: "alimento-novo",
  fonte: "manual",
  idExterno: null,
  nome: "Bolo de cenoura",
  nomeBusca: "bolo de cenoura",
  grupo: "Doces",
  porcaoReferencia: 100,
  energiaKcal: 320,
  proteinaG: 4,
  lipidiosG: 12,
  carboidratoG: 48,
  fibraG: 2,
  sodioMg: 200,
  outros: {},
  criadoEm: new Date(),
  atualizadoEm: new Date(),
  criadoPor: "ana-id",
};

beforeEach(() => {
  vi.clearAllMocks();
});

async function preencherNomeEAdicionarMedida() {
  fireEvent.change(screen.getByLabelText(/Nome do alimento/), {
    target: { value: "Bolo de cenoura" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Nova medida/ }));
  fireEvent.change(screen.getByLabelText("Utensílio da medida"), {
    target: { value: "fatia" },
  });
  fireEvent.change(screen.getByLabelText("Qualificador da medida"), {
    target: { value: "média" },
  });
  fireEvent.change(screen.getByLabelText("Gramas da medida"), {
    target: { value: "60" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Adicionar medida/ }));
  expect(await screen.findByText("fatia média")).toBeInTheDocument();
  expect(screen.getByText("Criada por você")).toBeInTheDocument();
}

describe("FormsNewFood — medidas caseiras", () => {
  it("criando: salva o alimento e depois as medidas pendentes, com o id novo", async () => {
    const onClose = vi.fn();
    const onCreated = vi.fn();
    apiMock.apiRequest.mockImplementation(
      async (url: string, options?: { method?: string }) => {
        if (url === "/foods" && options?.method === "POST") {
          return { alimento: alimentoNovo };
        }
        if (url === "/foods/alimento-novo/medidas") {
          return { medida: { id: "medida-1" } };
        }
        return { items: [], total: 0, page: 1, pageSize: 10 };
      },
    );

    render(<FormsNewFood onClose={onClose} onCreated={onCreated} />);
    await preencherNomeEAdicionarMedida();
    // Pendente ainda não foi para a API: o alimento não tinha id.
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/medidas"),
      expect.anything(),
    );

    fireEvent.click(screen.getByRole("button", { name: /Salvar alimento/ }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onCreated).toHaveBeenCalledWith(alimentoNovo);
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/foods/alimento-novo/medidas",
      {
        method: "POST",
        data: {
          utensilio: "fatia",
          qualificador: "média",
          descricaoLivre: null,
          gramas: 60,
        },
      },
    );
    expect(toastMock.success).toHaveBeenCalledWith(
      "Alimento cadastrado com 1 medida caseira.",
    );
  });

  it("criando: medida que falha não desfaz o alimento e é nomeada no aviso", async () => {
    const onClose = vi.fn();
    apiMock.apiRequest.mockImplementation(
      async (url: string, options?: { method?: string }) => {
        if (url === "/foods" && options?.method === "POST") {
          return { alimento: alimentoNovo };
        }
        if (url === "/foods/alimento-novo/medidas") {
          throw new Error("Já existe uma medida igual.");
        }
        return { items: [], total: 0, page: 1, pageSize: 10 };
      },
    );

    render(<FormsNewFood onClose={onClose} />);
    await preencherNomeEAdicionarMedida();
    fireEvent.click(screen.getByRole("button", { name: /Salvar alimento/ }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toastMock.warning).toHaveBeenCalledWith(
      expect.stringContaining("fatia média"),
    );
    expect(toastMock.warning).toHaveBeenCalledWith(
      expect.stringContaining("botão de medidas na listagem"),
    );
  });

  it("editando: mostra as medidas existentes do alimento", async () => {
    apiMock.apiRequest.mockResolvedValue({
      medidas: [
        {
          id: "padrao-1",
          alimentoId: "alimento-novo",
          alimentoNome: "Bolo de cenoura",
          descricao: "fatia",
          gramas: 50,
          padrao: true,
          criadoPor: null,
          criadoPorNome: null,
          arquivadoEm: null,
          criadoEm: new Date(),
          atualizadoEm: new Date(),
        },
      ],
    });

    render(<FormsNewFood data={alimentoNovo} onClose={vi.fn()} />);

    expect(await screen.findByText("Padrão do sistema")).toBeInTheDocument();
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/foods/alimento-novo/medidas",
    );
    expect(
      screen.getByRole("button", { name: /Salvar alterações/ }),
    ).toBeInTheDocument();
  });
});
