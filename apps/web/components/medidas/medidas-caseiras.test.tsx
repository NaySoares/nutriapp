// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MedidaCaseiraRecord } from "@salgaapp/shared";
import { toast } from "sonner";
import { MedidasDoAlimento, SeletorMedidaCaseira } from "./medidas-caseiras";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({ apiRequest: apiMock.apiRequest }));
vi.mock("../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const padrao: MedidaCaseiraRecord = {
  id: "padrao-1",
  alimentoId: "alimento-1",
  alimentoNome: "Aveia em flocos",
  descricao: "colher de sopa",
  gramas: 10,
  padrao: true,
  criadoPor: null,
  criadoPorNome: null,
  arquivadoEm: null,
  criadoEm: new Date(),
  atualizadoEm: new Date(),
};

const pessoal: MedidaCaseiraRecord = {
  ...padrao,
  id: "pessoal-1",
  descricao: "colher de sopa cheia",
  gramas: 15,
  padrao: false,
  criadoPor: "ana-id",
  criadoPorNome: "Ana",
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.apiRequest.mockResolvedValue({ medidas: [padrao, pessoal] });
});

describe("SeletorMedidaCaseira", () => {
  it("mostra padrão e pessoal lado a lado, com as tags, e converte quantidade para gramas", async () => {
    const onChange = vi.fn();
    render(
      <SeletorMedidaCaseira
        alimentoId="alimento-1"
        alimentoNome="Aveia em flocos"
        medidaId={null}
        medidaDescricao={null}
        quantidadeMedida={null}
        onChange={onChange}
      />,
    );

    const seletor = await screen.findByLabelText(
      "Medida caseira de Aveia em flocos",
    );
    expect(
      screen.getByRole("option", {
        name: "colher de sopa = 10 g · Padrão do sistema",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", {
        name: "colher de sopa cheia = 15 g · Criada por você",
      }),
    ).toBeInTheDocument();

    fireEvent.change(seletor, { target: { value: "pessoal-1" } });
    expect(onChange).toHaveBeenCalledWith({
      medidaId: "pessoal-1",
      medidaDescricao: "colher de sopa cheia",
      quantidadeMedida: 1,
      gramas: 15,
    });
  });

  it("com gramas na tela, selecionar preenche o multiplicador para cima (80 g → 2 × 40 g; 70 g → 2 × = 80 g)", async () => {
    const concha: MedidaCaseiraRecord = {
      ...padrao,
      id: "concha-1",
      descricao: "concha",
      gramas: 40,
    };
    apiMock.apiRequest.mockResolvedValue({ medidas: [concha] });

    for (const [gramasAtuais, esperado] of [
      [80, { quantidadeMedida: 2, gramas: 80 }],
      [70, { quantidadeMedida: 2, gramas: 80 }],
    ] as const) {
      const onChange = vi.fn();
      const { unmount } = render(
        <SeletorMedidaCaseira
          alimentoId="alimento-1"
          alimentoNome="Aveia em flocos"
          medidaId={null}
          medidaDescricao={null}
          quantidadeMedida={null}
          gramasAtuais={gramasAtuais}
          onChange={onChange}
        />,
      );
      const seletor = await screen.findByLabelText(
        "Medida caseira de Aveia em flocos",
      );
      fireEvent.change(seletor, { target: { value: "concha-1" } });
      expect(onChange).toHaveBeenCalledWith({
        medidaId: "concha-1",
        medidaDescricao: "concha",
        ...esperado,
      });
      unmount();
    }
    // 70 g → 80 g é +14%: sem aviso.
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("ajuste acima de +20% avisa por toast", async () => {
    const concha: MedidaCaseiraRecord = {
      ...padrao,
      id: "concha-1",
      descricao: "concha",
      gramas: 40,
    };
    apiMock.apiRequest.mockResolvedValue({ medidas: [concha] });
    const onChange = vi.fn();
    render(
      <SeletorMedidaCaseira
        alimentoId="alimento-1"
        alimentoNome="Aveia em flocos"
        medidaId={null}
        medidaDescricao={null}
        quantidadeMedida={null}
        gramasAtuais={30}
        onChange={onChange}
      />,
    );
    const seletor = await screen.findByLabelText(
      "Medida caseira de Aveia em flocos",
    );
    fireEvent.change(seletor, { target: { value: "concha-1" } });
    // 30 g → 1 × 40 g = +33%: corrige para cima e avisa.
    expect(onChange).toHaveBeenCalledWith({
      medidaId: "concha-1",
      medidaDescricao: "concha",
      quantidadeMedida: 1,
      gramas: 40,
    });
    expect(toast.warning).toHaveBeenCalledWith(
      expect.stringContaining("33% a mais"),
    );
  });

  it("mudar a quantidade recalcula os gramas (2 × 15 g = 30 g)", async () => {
    const onChange = vi.fn();
    render(
      <SeletorMedidaCaseira
        alimentoId="alimento-1"
        alimentoNome="Aveia em flocos"
        medidaId="pessoal-1"
        medidaDescricao="colher de sopa cheia"
        quantidadeMedida={1}
        onChange={onChange}
      />,
    );

    const quantidade = await screen.findByLabelText(
      "Quantidade de colher de sopa cheia de Aveia em flocos",
    );
    fireEvent.change(quantidade, { target: { value: "2" } });
    expect(onChange).toHaveBeenCalledWith({
      medidaId: "pessoal-1",
      medidaDescricao: "colher de sopa cheia",
      quantidadeMedida: 2,
      gramas: 30,
    });
    expect(screen.getByText("Criada por você")).toBeInTheDocument();
  });

  it("sem medida volta ao uso direto em gramas, sem apagar o valor", async () => {
    const onChange = vi.fn();
    render(
      <SeletorMedidaCaseira
        alimentoId="alimento-1"
        alimentoNome="Aveia em flocos"
        medidaId="pessoal-1"
        medidaDescricao="colher de sopa cheia"
        quantidadeMedida={2}
        onChange={onChange}
      />,
    );
    const seletor = await screen.findByLabelText(
      "Medida caseira de Aveia em flocos",
    );
    fireEvent.change(seletor, { target: { value: "" } });
    expect(onChange).toHaveBeenCalledWith({
      medidaId: null,
      medidaDescricao: null,
      quantidadeMedida: null,
      gramas: null,
    });
  });

  it("medida arquivada já prescrita aparece pelo snapshot", async () => {
    apiMock.apiRequest.mockResolvedValue({ medidas: [padrao] });
    render(
      <SeletorMedidaCaseira
        alimentoId="alimento-1"
        alimentoNome="Aveia em flocos"
        medidaId="arquivada-1"
        medidaDescricao="concha média"
        quantidadeMedida={1}
        onChange={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole("option", {
        name: "concha média (arquivada)",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/os gramas do item continuam valendo/)).toBeInTheDocument();
  });
});

describe("MedidasDoAlimento", () => {
  it("lista com tags e cadastra medida estruturada (utensílio + qualificador)", async () => {
    apiMock.apiRequest.mockImplementation(
      async (url: string, options?: { method?: string }) => {
        if (options?.method === "POST") {
          return {
            medida: {
              ...pessoal,
              id: "nova-1",
              descricao: "xícara cheia",
              gramas: 120,
            },
          };
        }
        return { medidas: [padrao, pessoal] };
      },
    );

    render(
      <MedidasDoAlimento
        alimentoId="alimento-1"
        alimentoNome="Aveia em flocos"
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByText("Padrão do sistema")).toBeInTheDocument();
    expect(screen.getByText("Criada por você")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Nova medida/ }));
    fireEvent.change(screen.getByLabelText("Utensílio da medida"), {
      target: { value: "xícara" },
    });
    fireEvent.change(screen.getByLabelText("Qualificador da medida"), {
      target: { value: "cheia" },
    });
    fireEvent.change(screen.getByLabelText("Gramas da medida"), {
      target: { value: "120" },
    });
    expect(screen.getByText(/xícara cheia/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Criar medida/ }));
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/foods/alimento-1/medidas",
        {
          method: "POST",
          data: {
            utensilio: "xícara",
            qualificador: "cheia",
            descricaoLivre: null,
            gramas: 120,
          },
        },
      ),
    );
    expect(await screen.findByText("xícara cheia")).toBeInTheDocument();
  });
});
