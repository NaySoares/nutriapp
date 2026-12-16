// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MedidaCaseiraRecord } from "@salgaapp/shared";
import { toast } from "sonner";
import {
  CampoMedidasCaseiras,
  CuradoriaMedidasAdmin,
  MedidasDoAlimento,
  SeletorMedidaCaseira,
} from "./medidas-caseiras";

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
      />,
    );

    // Sem "X" próprio: quem fecha é o ModalHost (um "X" só + ESC).
    // Antes este conteúdo desenhava outro "X" sobreposto ao dele.
    expect(
      screen.queryByRole("button", { name: /Fechar/ }),
    ).not.toBeInTheDocument();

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

describe("CampoMedidasCaseiras (formulário de alimento)", () => {
  it("criando (sem id): medida fica pendente com tag pessoal, sem chamar a API", async () => {
    const onPendentesChange = vi.fn();
    render(
      <CampoMedidasCaseiras
        alimentoId={null}
        pendentes={[]}
        onPendentesChange={onPendentesChange}
      />,
    );

    expect(
      screen.queryByText(/salvas junto, logo depois de criar/),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Nova medida/ }));
    fireEvent.change(screen.getByLabelText("Utensílio da medida"), {
      target: { value: "concha" },
    });
    fireEvent.change(screen.getByLabelText("Qualificador da medida"), {
      target: { value: "média" },
    });
    fireEvent.change(screen.getByLabelText("Gramas da medida"), {
      target: { value: "80" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Adicionar medida/ }));

    await waitFor(() =>
      expect(onPendentesChange).toHaveBeenCalledWith([
        {
          utensilio: "concha",
          qualificador: "média",
          descricaoLivre: null,
          gramas: 80,
        },
      ]),
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalled();
  });

  it("criando: pendente aparece com tag e pode ser removida; duplicada é recusada", async () => {
    const pendente = {
      utensilio: "concha",
      qualificador: "média",
      descricaoLivre: null,
      gramas: 80,
    };
    const onPendentesChange = vi.fn();
    render(
      <CampoMedidasCaseiras
        alimentoId={null}
        pendentes={[pendente]}
        onPendentesChange={onPendentesChange}
      />,
    );

    expect(screen.getByText("concha média")).toBeInTheDocument();
    expect(screen.getByText("Criada por você")).toBeInTheDocument();

    // Mesma descrição + gramas de novo: não entra duas vezes.
    fireEvent.click(screen.getByRole("button", { name: /Nova medida/ }));
    fireEvent.change(screen.getByLabelText("Utensílio da medida"), {
      target: { value: "concha" },
    });
    fireEvent.change(screen.getByLabelText("Qualificador da medida"), {
      target: { value: "média" },
    });
    fireEvent.change(screen.getByLabelText("Gramas da medida"), {
      target: { value: "80" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Adicionar medida/ }));
    await waitFor(() => expect(onPendentesChange).not.toHaveBeenCalled());

    fireEvent.click(
      screen.getByRole("button", { name: "Remover medida concha média da lista" }),
    );
    expect(onPendentesChange).toHaveBeenCalledWith([]);
  });

  it("editando (com id): lista as medidas do alimento e salva na hora", async () => {
    apiMock.apiRequest.mockImplementation(
      async (url: string, options?: { method?: string }) => {
        if (options?.method === "POST") {
          return {
            medida: { ...pessoal, id: "nova-2", descricao: "fatia média", gramas: 25 },
          };
        }
        return { medidas: [padrao, pessoal] };
      },
    );
    render(
      <CampoMedidasCaseiras
        alimentoId="alimento-1"
        pendentes={[]}
        onPendentesChange={vi.fn()}
      />,
    );

    expect(await screen.findByText("Padrão do sistema")).toBeInTheDocument();
    expect(screen.getByText(/salva na hora/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Nova medida/ }));
    fireEvent.change(screen.getByLabelText("Utensílio da medida"), {
      target: { value: "fatia" },
    });
    fireEvent.change(screen.getByLabelText("Qualificador da medida"), {
      target: { value: "média" },
    });
    fireEvent.change(screen.getByLabelText("Gramas da medida"), {
      target: { value: "25" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Criar medida/ }));

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/foods/alimento-1/medidas",
        {
          method: "POST",
          data: {
            utensilio: "fatia",
            qualificador: "média",
            descricaoLivre: null,
            gramas: 25,
          },
        },
      ),
    );
    expect(await screen.findByText("fatia média")).toBeInTheDocument();
  });
});

describe("CuradoriaMedidasAdmin", () => {
  // Aveia tem padrão; Arroz só tem pessoal da Bia; Feijão só tem pessoal
  // da Ana e uma padrão arquivada (só vem com "Mostrar arquivadas").
  const arrozPessoal: MedidaCaseiraRecord = {
    ...pessoal,
    id: "arroz-1",
    alimentoId: "alimento-2",
    alimentoNome: "Arroz branco",
    descricao: "concha média",
    gramas: 80,
    criadoPor: "bia-id",
    criadoPorNome: "Bia",
  };
  const feijaoPessoal: MedidaCaseiraRecord = {
    ...pessoal,
    id: "feijao-1",
    alimentoId: "alimento-3",
    alimentoNome: "Feijão carioca",
    descricao: "xícara cheia",
    gramas: 170,
  };
  const feijaoPadraoArquivada: MedidaCaseiraRecord = {
    ...padrao,
    id: "feijao-padrao-1",
    alimentoId: "alimento-3",
    alimentoNome: "Feijão carioca",
    descricao: "concha",
    gramas: 100,
    arquivadoEm: new Date(),
  };

  beforeEach(() => {
    apiMock.apiRequest.mockImplementation(async (url: string) => ({
      medidas: url.includes("incluirArquivadas=true")
        ? [padrao, pessoal, arrozPessoal, feijaoPessoal, feijaoPadraoArquivada]
        : [padrao, pessoal, arrozPessoal, feijaoPessoal],
    }));
  });

  it("tag pessoal do admin é 'Criada por nutricionista', nunca 'Criada por você'", async () => {
    render(<CuradoriaMedidasAdmin />);

    expect(await screen.findByText("Aveia em flocos")).toBeInTheDocument();
    // Tags das 3 pessoais + a opção do filtro de tipo.
    expect(screen.getAllByText("Criada por nutricionista")).toHaveLength(4);
    expect(screen.queryByText("Criada por você")).not.toBeInTheDocument();
    // Tag da padrão da Aveia + a opção do filtro de tipo.
    expect(screen.getAllByText("Padrão do sistema")).toHaveLength(2);
    // Arroz e Feijão ainda não têm padrão: selo no grupo e contagem no filtro.
    expect(screen.getAllByText("Sem medida padrão")).toHaveLength(2);
    expect(screen.getByText("(2)")).toBeInTheDocument();
  });

  it("busca por alimento, por descrição sem acento e por nutricionista", async () => {
    render(<CuradoriaMedidasAdmin />);
    const busca = await screen.findByLabelText(
      "Buscar medida por alimento, descrição ou nutricionista",
    );
    await screen.findByText("Arroz branco");

    fireEvent.change(busca, { target: { value: "arroz" } });
    expect(screen.getByText("Arroz branco")).toBeInTheDocument();
    expect(screen.queryByText("Aveia em flocos")).not.toBeInTheDocument();

    fireEvent.change(busca, { target: { value: "xicara" } });
    expect(screen.getByText("Feijão carioca")).toBeInTheDocument();
    expect(screen.queryByText("Arroz branco")).not.toBeInTheDocument();

    fireEvent.change(busca, { target: { value: "Bia" } });
    expect(screen.getByText("concha média")).toBeInTheDocument();
    expect(screen.queryByText("Feijão carioca")).not.toBeInTheDocument();
  });

  it("filtro 'só alimentos sem medida padrão' mostra só quem tem medida e nenhuma padrão", async () => {
    render(<CuradoriaMedidasAdmin />);
    await screen.findByText("Aveia em flocos");

    fireEvent.click(
      screen.getByLabelText(/Só alimentos sem medida padrão/),
    );
    expect(screen.queryByText("Aveia em flocos")).not.toBeInTheDocument();
    expect(screen.getByText("Arroz branco")).toBeInTheDocument();
    expect(screen.getByText("Feijão carioca")).toBeInTheDocument();
  });

  it("filtro por tipo separa padrão de criada por nutricionista", async () => {
    render(<CuradoriaMedidasAdmin />);
    await screen.findByText("Aveia em flocos");
    const tipo = screen.getByLabelText("Filtrar por tipo de medida");

    fireEvent.change(tipo, { target: { value: "padrao" } });
    expect(screen.getByText("colher de sopa")).toBeInTheDocument();
    expect(screen.queryByText("Arroz branco")).not.toBeInTheDocument();

    fireEvent.change(tipo, { target: { value: "pessoal" } });
    expect(screen.queryByText("colher de sopa")).not.toBeInTheDocument();
    expect(screen.getByText("Arroz branco")).toBeInTheDocument();
  });

  it("busca sem resultado mostra vazio e 'Limpar filtros' restaura a lista", async () => {
    render(<CuradoriaMedidasAdmin />);
    const busca = await screen.findByLabelText(
      "Buscar medida por alimento, descrição ou nutricionista",
    );
    await screen.findByText("Aveia em flocos");

    fireEvent.change(busca, { target: { value: "zzz" } });
    expect(
      screen.getByText(/Nenhuma medida encontrada com esses filtros/),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getAllByRole("button", { name: /Limpar filtros/ })[0]!,
    );
    expect(await screen.findByText("Aveia em flocos")).toBeInTheDocument();
    expect(busca).toHaveValue("");
  });

  it("padrão arquivada não conta como medida padrão do alimento", async () => {
    render(<CuradoriaMedidasAdmin />);
    await screen.findByText("Feijão carioca");

    fireEvent.click(screen.getByLabelText(/Mostrar arquivadas/));
    expect(await screen.findByText("Arquivada")).toBeInTheDocument();
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/admin/medidas?incluirArquivadas=true",
    );
    // Feijão continua sem padrão ativa, mesmo com a arquivada na lista.
    expect(screen.getAllByText("Sem medida padrão")).toHaveLength(2);
  });
});
