// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  DEFAULT_SETTINGS,
  PLANOS_ASSINATURA,
  type Assinatura,
  type Settings,
  type User,
} from "@salgaapp/shared";
import { useAuthStore } from "../../../stores/auth-store";
import SettingsPage from "./page";

const { apiMock, FakeApiError } = vi.hoisted(() => {
  class FakeApiError extends Error {
    status?: number;
    constructor(message: string, status?: number) {
      super(message);
      this.status = status;
    }
  }
  return {
    apiMock: { apiRequest: vi.fn() },
    FakeApiError,
  };
});

vi.mock("../../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: FakeApiError,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const searchParamsState = vi.hoisted(() => ({ value: "" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamsState.value),
}));

const user: User = {
  id: "nutri-1",
  nome: "Ana Souza",
  email: "ana@example.com",
  role: "NUTRICIONISTA",
  crn: "CRN-1 12345",
  avatarUrl: null,
  logoPath: null,
};

const settings: Settings = {
  ...DEFAULT_SETTINGS,
  valorConsultaBase: 150,
  valorRetornoBase: 100,
  valorRetornoUsaBase: false,
  horaInicioExpediente: "08:00",
  horaFimExpediente: "16:00",
};

function renderPage() {
  return render(<SettingsPage />);
}

async function waitForLoaded() {
  await waitFor(() =>
    expect(screen.getByText("Valor base da consulta")).toBeInTheDocument()
  );
}

describe("SettingsPage — valor do retorno", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("o checkbox faz o retorno espelhar o valor base", async () => {
    renderPage();
    await waitForLoaded();

    const retorno = screen.getByPlaceholderText("Ex.: 100,00");
    const base = screen.getByPlaceholderText("Ex.: 150,00");
    expect(retorno).toHaveValue(100);

    fireEvent.click(screen.getByLabelText("Usar o mesmo valor da consulta"));
    expect(retorno).toHaveValue(150);

    fireEvent.change(base, { target: { value: "200" } });
    expect(retorno).toHaveValue(200);
  });

  it("editar o retorno desmarca o checkbox", async () => {
    renderPage();
    await waitForLoaded();

    const checkbox = screen.getByLabelText("Usar o mesmo valor da consulta");
    const retorno = screen.getByPlaceholderText("Ex.: 100,00");

    fireEvent.click(checkbox);
    expect(retorno).toHaveValue(150);

    fireEvent.change(retorno, { target: { value: "120" } });
    expect(checkbox).not.toBeChecked();
    expect(retorno).toHaveValue(120);
  });
});

describe("SettingsPage — expediente", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("mostra o total de horas e avisa quando o horário é inválido", async () => {
    renderPage();
    await waitForLoaded();

    expect(screen.getByText("8 horas de expediente")).toBeInTheDocument();

    const fim = screen.getByLabelText("Fim do expediente");
    fireEvent.change(fim, { target: { value: "18:00" } });
    expect(screen.getByText("10 horas de expediente")).toBeInTheDocument();

    fireEvent.change(fim, { target: { value: "08:00" } });
    expect(
      screen.getByText("Horário inválido: o fim precisa ser depois do início.")
    ).toBeInTheDocument();
  });
});

describe("SettingsPage — alterações não salvas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("troca de aba sem sujeira não mostra o diálogo", async () => {
    renderPage();
    await waitForLoaded();

    fireEvent.click(screen.getByRole("button", { name: /Cálculos/ }));
    expect(screen.getByText("Fórmula padrão")).toBeInTheDocument();
    expect(
      screen.queryByText("Alterações não salvas")
    ).not.toBeInTheDocument();
  });

  it("trocar de aba com sujeira pede confirmação; descartar restaura os valores", async () => {
    renderPage();
    await waitForLoaded();

    fireEvent.change(screen.getByPlaceholderText("Ex.: 150,00"), {
      target: { value: "180" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Cálculos/ }));

    expect(screen.getByText("Alterações não salvas")).toBeInTheDocument();
    // ainda na aba Consultório até decidir
    expect(screen.getByText("Valor base da consulta")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Descartar alterações" })
    );
    expect(screen.getByText("Fórmula padrão")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Consultório/ }));
    expect(screen.getByPlaceholderText("Ex.: 150,00")).toHaveValue(150);
  });

  it("continuar editando fecha o diálogo e mantém a aba e o valor", async () => {
    renderPage();
    await waitForLoaded();

    fireEvent.change(screen.getByPlaceholderText("Ex.: 150,00"), {
      target: { value: "180" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Cálculos/ }));
    expect(screen.getByText("Alterações não salvas")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Continuar editando" })
    );
    expect(
      screen.queryByText("Alterações não salvas")
    ).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Ex.: 150,00")).toHaveValue(180);
  });

  it("clicar num link da sidebar com sujeira pede confirmação", async () => {
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValue(false);
    renderPage();
    await waitForLoaded();

    fireEvent.change(screen.getByPlaceholderText("Ex.: 150,00"), {
      target: { value: "180" },
    });

    const anchor = document.createElement("a");
    anchor.href = "/app/agenda";
    anchor.textContent = "Agenda";
    document.body.appendChild(anchor);
    fireEvent.click(anchor);
    document.body.removeChild(anchor);

    expect(confirmSpy).toHaveBeenCalledWith(
      "Você tem alterações não salvas. Sair sem salvar?"
    );
    confirmSpy.mockRestore();
  });

  it("clicar num link da sidebar sem sujeira não pede confirmação", async () => {
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValue(false);
    renderPage();
    await waitForLoaded();

    const anchor = document.createElement("a");
    anchor.href = "/app/agenda";
    anchor.textContent = "Agenda";
    document.body.appendChild(anchor);
    fireEvent.click(anchor);
    document.body.removeChild(anchor);

    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});

describe("SettingsPage — fatores de atividade", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("cada label fica junto do seu input (label em bloco acima do input)", async () => {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Cálculos/ }));

    const sedentario = screen.getByLabelText("Sedentário");
    expect(sedentario).toHaveValue(1.2);
    expect(sedentario.closest("label")).toHaveClass("block");
    expect(screen.getByLabelText("Muito ativo")).toHaveValue(1.9);
  });
});

describe("SettingsPage — máscara do CRN", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("sanitiza o CRN carregado e filtra letras e símbolos ao digitar", async () => {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Conta/ }));

    const crn = screen.getByPlaceholderText("Ex.: 123456");
    // "CRN-1 12345" carregado vira só o número
    expect(crn).toHaveValue("12345");

    fireEvent.change(crn, { target: { value: "CRN-1 123456" } });
    expect(crn).toHaveValue("123456");

    fireEvent.change(crn, { target: { value: "abc1234567" } });
    expect(crn).toHaveValue("123456");
  });
});

describe("SettingsPage — logo do consultório", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error(`rota não mockada: ${path}`);
    });
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:logo-preview"),
      revokeObjectURL: vi.fn(),
    });
  });

  async function openContaTab() {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Conta/ }));
    await waitFor(() =>
      expect(screen.getByText("Logo do consultório")).toBeInTheDocument(),
    );
  }

  it("mostra 'Sem logo' quando o perfil não tem logo", async () => {
    await openContaTab();

    expect(screen.getByText("Sem logo")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remover" }),
    ).not.toBeInTheDocument();
  });

  it("mostra a logo atual e remove ao clicar em Remover", async () => {
    useAuthStore.setState({
      user: { ...user, logoPath: "logos/nutri-1/logo.png" },
      isAuthenticated: true,
    });
    apiMock.apiRequest.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/logo" && options?.method === "DELETE") return { status: "ok" };
      throw new Error(`rota não mockada: ${path}`);
    });
    await openContaTab();

    const image = screen.getByAltText("Logo do consultório");
    expect(image).toHaveAttribute("src", "/api/me/logo?v=0");

    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/me/logo", {
        method: "DELETE",
      }),
    );
    expect(screen.getByText("Sem logo")).toBeInTheDocument();
  });

  it("envia o arquivo escolhido para /me/logo", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/logo" && options?.method === "POST") {
        return { logoPath: "logos/nutri-1/nova-logo.png" };
      }
      throw new Error(`rota não mockada: ${path}`);
    });
    await openContaTab();

    const file = new File(["logo"], "logo.png", { type: "image/png" });
    const input = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    fireEvent.click(screen.getByRole("button", { name: "Enviar logo" }));
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/logo",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const sent = apiMock.apiRequest.mock.calls.find(
      (call) => call[0] === "/me/logo",
    )?.[1]?.data as FormData;
    expect(sent.get("arquivo")).toBe(file);
    expect(screen.getByAltText("Logo do consultório")).toHaveAttribute(
      "src",
      "/api/me/logo?v=1",
    );
  });

  it("recusa arquivo que não é imagem", async () => {
    await openContaTab();

    const file = new File(["texto"], "logo.txt", { type: "text/plain" });
    const input = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    expect(
      screen.queryByRole("button", { name: "Enviar logo" }),
    ).not.toBeInTheDocument();
  });
});

describe("SettingsPage — plano e cobrança (Stripe)", () => {
  const assignMock = vi.fn();
  const originalLocation = window.location;

  const planos = PLANOS_ASSINATURA.map(
    ({ id, nome, descricao, recursos, preco }) => ({
      id,
      nome,
      descricao,
      recursos,
      preco,
    }),
  );

  function subscriptionResponse(assinatura: Assinatura) {
    return { assinatura, planos };
  }

  const semPlano: Assinatura = {
    planoId: null,
    planoNome: null,
    status: "sem_plano",
    renovacaoEm: null,
    cancelamentoAgendado: false,
    stripeConfigurado: false,
  };

  const unicoAtivo: Assinatura = {
    planoId: "unico",
    planoNome: "Único",
    status: "ativa",
    renovacaoEm: "2026-02-09T10:00:00.000Z",
    cancelamentoAgendado: false,
    stripeConfigurado: true,
  };

  const semPlanoConfigurado: Assinatura = {
    ...semPlano,
    stripeConfigurado: true,
  };

  function mockApi(assinatura: Assinatura | null) {
    apiMock.apiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === "/me/settings") return { configuracoes: settings };
        if (path === "/me/subscription")
          return subscriptionResponse(assinatura ?? semPlano);
        if (path === "/me/subscription/checkout" && options?.method === "POST")
          return { url: "https://checkout.stripe.com/pay/cs_test" };
        if (path === "/me/subscription/portal" && options?.method === "POST")
          return { url: "https://billing.stripe.com/session/abc" };
        throw new Error(`rota não mockada: ${path}`);
      },
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    mockApi(semPlano);
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...originalLocation, assign: assignMock },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
  });

  async function openPlanoTab() {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Plano/ }));
    await waitFor(() =>
      expect(screen.getByText("Plano ativo")).toBeInTheDocument(),
    );
  }

  it("mostra 'Sem plano ativo' e desabilita a assinatura sem Stripe configurado", async () => {
    await openPlanoTab();

    expect(screen.getByText("Sem plano ativo")).toBeInTheDocument();
    expect(
      screen.getByText("Você ainda não tem um plano ativo."),
    ).toBeInTheDocument();
    expect(screen.getByText("Único")).toBeInTheDocument();
    expect(screen.getByText("R$ 35/mês")).toBeInTheDocument();
    expect(
      screen.getByText(/A cobrança ainda não foi configurada/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Assinar plano" }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Gerenciar cobrança" }),
    ).not.toBeInTheDocument();
  });

  it("mostra o plano ativo com renovação e abre o portal de cobrança", async () => {
    mockApi(unicoAtivo);
    await openPlanoTab();

    // "Único" aparece no plano ativo e no card do plano.
    expect(screen.getAllByText("Único")).toHaveLength(2);
    expect(screen.getByText("Ativa")).toBeInTheDocument();
    expect(screen.getByText("Renova em 09/02/2026")).toBeInTheDocument();
    // "Plano atual" aparece no selo do card e no botão desabilitado dele.
    expect(screen.getAllByText("Plano atual")).toHaveLength(2);

    fireEvent.click(
      screen.getByRole("button", { name: "Gerenciar cobrança" }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/subscription/portal",
        { method: "POST", data: {} },
      ),
    );
    expect(assignMock).toHaveBeenCalledWith(
      "https://billing.stripe.com/session/abc",
    );
  });

  it("assinar o plano único abre o checkout do Stripe", async () => {
    mockApi(semPlanoConfigurado);
    await openPlanoTab();

    fireEvent.click(
      screen.getByRole("button", { name: "Assinar plano" }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/subscription/checkout",
        { method: "POST", data: { planoId: "unico" } },
      ),
    );
    expect(assignMock).toHaveBeenCalledWith(
      "https://checkout.stripe.com/pay/cs_test",
    );
  });

  it("mostra erro quando a assinatura não carrega", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error("falha de rede");
    });
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Plano/ }));
    await waitFor(() =>
      expect(
        screen.getByText(/Não foi possível carregar o plano/),
      ).toBeInTheDocument(),
    );
  });
});

describe("SettingsPage — lembretes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("oferece apenas no sistema, apenas no e-mail e no e-mail e sistema", async () => {
    renderPage();
    await waitForLoaded();

    fireEvent.click(screen.getByRole("button", { name: /Lembretes/ }));
    expect(screen.getByText("Lembrete de consulta")).toBeInTheDocument();

    const selects = screen.getAllByLabelText("Canal");
    expect(selects).toHaveLength(3);
    for (const select of selects) {
      const options = Array.from(
        (select as HTMLSelectElement).options,
      ).map((option) => option.textContent);
      expect(options).toEqual([
        "Apenas no sistema",
        "Apenas no e-mail",
        "No e-mail e sistema",
      ]);
    }
  });

  it("avisa que o e-mail está em breve ao escolher um canal com e-mail", async () => {
    renderPage();
    await waitForLoaded();

    fireEvent.click(screen.getByRole("button", { name: /Lembretes/ }));
    expect(
      screen.queryByText(/O envio por e-mail está em breve/),
    ).not.toBeInTheDocument();

    const [consulta] = screen.getAllByLabelText("Canal");
    expect(consulta).toBeDefined();
    fireEvent.change(consulta!, { target: { value: "ambos" } });
    expect(
      screen.getByText(/O envio por e-mail está em breve/),
    ).toBeInTheDocument();
  });
});

describe("SettingsPage — aba por query string (?aba=)", () => {
  const planos = PLANOS_ASSINATURA.map(
    ({ id, nome, descricao, recursos }) => ({ id, nome, descricao, recursos }),
  );

  const semPlano: Assinatura = {
    planoId: null,
    planoNome: null,
    status: "sem_plano",
    renovacaoEm: null,
    cancelamentoAgendado: false,
    stripeConfigurado: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsState.value = "";
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/subscription")
        return { assinatura: semPlano, planos };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("?aba=Plano abre direto a aba Plano", async () => {
    searchParamsState.value = "aba=Plano";
    renderPage();
    await waitFor(() =>
      expect(screen.getByText("Plano ativo")).toBeInTheDocument(),
    );
    expect(
      screen.queryByText("Valor base da consulta"),
    ).not.toBeInTheDocument();
  });

  it("?aba= inválida mantém a aba inicial (Consultório)", async () => {
    searchParamsState.value = "aba=Inexistente";
    renderPage();
    await waitForLoaded();
    expect(screen.getByText("Valor base da consulta")).toBeInTheDocument();
  });
});
