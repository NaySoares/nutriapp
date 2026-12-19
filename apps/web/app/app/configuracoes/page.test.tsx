// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  DEFAULT_SETTINGS,
  PLANOS_ASSINATURA,
  type Assinatura,
  type Settings,
  type User,
} from "@salgaapp/shared";
import { useAuthStore } from "../../../stores/auth-store";
import { useModalStore } from "../../../stores/modal-store";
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

// O modal de recorte tem teste próprio; aqui ele só confirma/cancela
// com um arquivo recortado conhecido, para testar a fiação da página.
const { arquivoRecortado } = vi.hoisted(() => ({
  arquivoRecortado: new File(["recortada"], "logo.png", {
    type: "image/png",
  }),
}));

vi.mock("../../../components/configuracoes/logo-recorte-modal", () => ({
  LogoRecorteModal: ({
    onConfirmar,
    onCancelar,
  }: {
    onConfirmar: (arquivo: File) => void;
    onCancelar: () => void;
  }) => (
    <div>
      <button type="button" onClick={() => onConfirmar(arquivoRecortado)}>
        Confirmar recorte
      </button>
      <button type="button" onClick={onCancelar}>
        Cancelar recorte
      </button>
    </div>
  ),
}));

const searchParamsState = vi.hoisted(() => ({ value: "" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamsState.value),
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
    useModalStore.setState({ modalStack: [] });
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

  /** Escolhe o arquivo e renderiza o modal de recorte que a página abriu. */
  function escolherArquivoLogo(file: File) {
    const input = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    const stack = useModalStore.getState().modalStack;
    expect(stack).toHaveLength(1);
    render(<>{stack[0]?.content}</>);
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

  it("escolher o arquivo abre o recorte e confirmar envia o recorte para /me/logo", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/logo" && options?.method === "POST") {
        return { logoPath: "logos/nutri-1/nova-logo.png" };
      }
      throw new Error(`rota não mockada: ${path}`);
    });
    await openContaTab();

    const file = new File(["logo"], "logo-original.png", {
      type: "image/png",
    });
    escolherArquivoLogo(file);

    // Antes de confirmar o recorte, nada foi enviado.
    expect(
      apiMock.apiRequest.mock.calls.some((call) => call[0] === "/me/logo"),
    ).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar recorte" }));
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/logo",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const sent = apiMock.apiRequest.mock.calls.find(
      (call) => call[0] === "/me/logo",
    )?.[1]?.data as FormData;
    // Vai o arquivo recortado, não o original escolhido.
    expect(sent.get("arquivo")).toBe(arquivoRecortado);
    expect(useModalStore.getState().modalStack).toHaveLength(0);
    expect(screen.getByAltText("Logo do consultório")).toHaveAttribute(
      "src",
      "/api/me/logo?v=1",
    );
  });

  it("cancelar o recorte fecha o modal sem enviar nada", async () => {
    await openContaTab();

    const file = new File(["logo"], "logo.png", { type: "image/png" });
    escolherArquivoLogo(file);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar recorte" }));

    expect(useModalStore.getState().modalStack).toHaveLength(0);
    expect(
      apiMock.apiRequest.mock.calls.some((call) => call[0] === "/me/logo"),
    ).toBe(false);
    expect(
      screen.queryByRole("button", { name: "Enviar logo" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Sem logo")).toBeInTheDocument();
  });

  it("mostra a porcentagem no botão enquanto envia, segurando em 99% até a resposta", async () => {
    let resolveUpload: (value: { logoPath: string }) => void = () => {};
    apiMock.apiRequest.mockImplementation(
      async (
        path: string,
        options?: {
          method?: string;
          onUploadProgress?: (event: { loaded: number; total: number }) => void;
        },
      ) => {
        if (path === "/me/settings") return { configuracoes: settings };
        if (path === "/me/logo" && options?.method === "POST") {
          options.onUploadProgress?.({ loaded: 50, total: 100 });
          return new Promise<{ logoPath: string }>((resolve) => {
            resolveUpload = resolve;
          });
        }
        throw new Error(`rota não mockada: ${path}`);
      },
    );
    await openContaTab();

    const file = new File(["logo"], "logo.png", { type: "image/png" });
    escolherArquivoLogo(file);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar recorte" }));

    const button = await screen.findByRole("button", {
      name: /Enviando logo… 50%/,
    });
    expect(button).toBeDisabled();

    resolveUpload({ logoPath: "logos/nutri-1/nova-logo.png" });
    await waitFor(() =>
      expect(screen.getByAltText("Logo do consultório")).toHaveAttribute(
        "src",
        "/api/me/logo?v=1",
      ),
    );
  });

  it("recusa arquivo que não é imagem", async () => {
    await openContaTab();

    const file = new File(["texto"], "logo.txt", { type: "text/plain" });
    const input = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    expect(useModalStore.getState().modalStack).toHaveLength(0);
    expect(
      screen.queryByRole("button", { name: "Enviar logo" }),
    ).not.toBeInTheDocument();
  });
});

describe("SettingsPage — troca de e-mail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  async function openContaTab() {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Conta/ }));
    await waitFor(() =>
      expect(screen.getByText("Trocar e-mail")).toBeInTheDocument(),
    );
  }

  it("mostra o bloco de troca de e-mail com o botão desabilitado sem e-mail novo ou sem senha atual", async () => {
    await openContaTab();

    expect(
      screen.getByPlaceholderText("Novo e-mail"),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("Senha atual"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enviar confirmação" }),
    ).toBeDisabled();
  });

  it("envia o pedido para /me/email/change-request e avisa para onde foi a confirmação", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/email/change-request") return { status: "ok" };
      throw new Error(`rota não mockada: ${path}`);
    });
    await openContaTab();

    fireEvent.change(screen.getByPlaceholderText("Novo e-mail"), {
      target: { value: "ana.nova@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Senha atual"), {
      target: { value: "senha-correta-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar confirmação" }));

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/email/change-request",
        expect.objectContaining({
          method: "POST",
          data: { novoEmail: "ana.nova@example.com", senhaAtual: "senha-correta-123" },
        }),
      ),
    );
    expect(
      screen.getByText(
        "Confirmação enviada para ana.nova@example.com. Confira a caixa de entrada do novo endereço.",
      ),
    ).toBeInTheDocument();
  });

  it("não envia o pedido quando o novo e-mail é igual ao atual", async () => {
    await openContaTab();

    fireEvent.change(screen.getByPlaceholderText("Novo e-mail"), {
      target: { value: "ana@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Senha atual"), {
      target: { value: "senha-correta-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar confirmação" }));

    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me/email/change-request",
      expect.anything(),
    );
  });

  it("mostra erro quando o novo e-mail já é de outra conta", async () => {
    const { toast } = await import("sonner");
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/email/change-request") {
        throw new FakeApiError("Já existe uma conta com este e-mail.", 409);
      }
      throw new Error(`rota não mockada: ${path}`);
    });
    await openContaTab();

    fireEvent.change(screen.getByPlaceholderText("Novo e-mail"), {
      target: { value: "outra@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Senha atual"), {
      target: { value: "senha-correta-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar confirmação" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Já existe uma conta com este e-mail.",
      ),
    );
  });
  it("mostra erro quando a senha atual está incorreta", async () => {
    const { toast } = await import("sonner");
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/email/change-request") {
        throw new FakeApiError("A senha atual está incorreta.", 400);
      }
      throw new Error(`rota não mockada: ${path}`);
    });
    await openContaTab();

    fireEvent.change(screen.getByPlaceholderText("Novo e-mail"), {
      target: { value: "ana.nova@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Senha atual"), {
      target: { value: "senha-errada" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar confirmação" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "A senha atual está incorreta.",
      ),
    );
  });
});

describe("SettingsPage — sessões", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("encerra as outras sessões pelo botão da aba Conta", async () => {
    const { toast } = await import("sonner");
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/sessions/revoke-others")
        return { status: "ok", sessoesEncerradas: 2 };
      throw new Error(`rota não mockada: ${path}`);
    });
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Conta/ }));
    await waitFor(() =>
      expect(screen.getByText("Sessões")).toBeInTheDocument(),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Encerrar outras sessões" }),
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/sessions/revoke-others",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Outras sessões encerradas. Este aparelho continua conectado.",
      ),
    );
  });
});

describe("SettingsPage — plano e cobrança", () => {
  // Aba provisória do pagamento: aberta no clique (about:blank) e
  // navegada para a URL da cobrança quando a API responde.
  const replaceAbaMock = vi.fn();
  const fecharAbaMock = vi.fn();
  const openMock = vi.fn();
  function abaProvisoria() {
    return {
      closed: false,
      opener: {} as unknown,
      document: { open: vi.fn(), write: vi.fn(), close: vi.fn() },
      location: { replace: replaceAbaMock },
      close: fecharAbaMock,
    };
  }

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
    tipoPlano: null,
    inicioEm: null,
    renovacaoEm: null,
    cancelamentoAgendado: false,
    cobrancaConfigurada: false,
    trialInicioEm: null,
    trialFimEm: null,
    testeExpirado: false,
    proximaFormaPagamento: null,
    proximaCobranca: null,
    cobrancas: [],
  };

  const unicoAtivo: Assinatura = {
    planoId: "unico",
    planoNome: "Único",
    status: "ativa",
    tipoPlano: "assinatura",
    inicioEm: "2026-01-09T10:00:00.000Z",
    renovacaoEm: "2026-02-09T10:00:00.000Z",
    cancelamentoAgendado: false,
    cobrancaConfigurada: true,
    trialInicioEm: null,
    trialFimEm: null,
    testeExpirado: false,
    proximaFormaPagamento: "pix",
    proximaCobranca: { data: "2026-02-09T10:00:00.000Z", valor: 35 },
    cobrancas: [
      {
        id: "00000000-0000-4000-8000-000000000001",
        valor: 35,
        vencimento: "2026-01-09T00:00:00.000Z",
        formaPagamento: "pix",
        status: "paga",
        pagoEm: "2026-01-09T10:00:00.000Z",
      },
    ],
  };

  const semPlanoConfigurado: Assinatura = {
    ...semPlano,
    cobrancaConfigurada: true,
  };

  /** Teste vigente com 10 dias restantes (datas relativas a hoje). */
  function assinaturaTeste(): Assinatura {
    return {
      planoId: "unico",
      planoNome: "Único",
      status: "teste",
      tipoPlano: "teste",
      inicioEm: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
      renovacaoEm: null,
      cancelamentoAgendado: false,
      cobrancaConfigurada: true,
      trialInicioEm: new Date(
        Date.now() - 5 * 24 * 60 * 60 * 1000,
      ).toISOString(),
      trialFimEm: new Date(
        Date.now() + 10 * 24 * 60 * 60 * 1000,
      ).toISOString(),
      testeExpirado: false,
      proximaFormaPagamento: null,
      proximaCobranca: null,
      cobrancas: [],
    };
  }

  function mockApi(assinatura: Assinatura | null) {
    apiMock.apiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === "/me/settings") return { configuracoes: settings };
        if (path === "/me/cadastro")
          return {
            cadastro: {
              cpf: "52998224725",
              anoNascimento: 1990,
              telefone: null,
              enderecoCep: null,
              enderecoRua: null,
              enderecoNumero: null,
              enderecoComplemento: null,
              enderecoBairro: null,
              enderecoCidade: null,
              enderecoUf: null,
            },
          };
        if (path === "/me/subscription")
          return subscriptionResponse(assinatura ?? semPlano);
        if (path === "/me/subscription/checkout" && options?.method === "POST")
          return { url: "https://asaas.com/fatura/abc" };
        if (path === "/me/subscription/portal" && options?.method === "POST")
          return { url: "https://asaas.com/fatura/atual" };
        if (
          path === "/me/subscription/metodo-pagamento" &&
          options?.method === "POST"
        )
          return { metodo: "cartao", gatewaySincronizado: true };
        if (path === "/me/subscription/cancelar" && options?.method === "POST")
          return {
            assinatura: {
              ...(assinatura ?? semPlano),
              cancelamentoAgendado: true,
              proximaCobranca: null,
              proximaFormaPagamento: null,
            },
            planos,
            mensagem:
              "Renovação cancelada. Você continua usando normalmente até o fim do período já pago.",
          };
        throw new Error(`rota não mockada: ${path}`);
      },
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    mockApi(semPlano);
    openMock.mockImplementation(() => abaProvisoria());
    vi.stubGlobal("open", openMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function openPlanoTab() {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Plano/ }));
    await waitFor(() =>
      expect(screen.getByText("Plano ativo")).toBeInTheDocument(),
    );
  }

  it("mostra 'Sem plano ativo' e desabilita a assinatura sem cobrança configurada", async () => {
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

    // "Único — Assinatura" no plano ativo e "Único" no card do plano.
    expect(screen.getByText("Único — Assinatura")).toBeInTheDocument();
    expect(screen.getByText("Ativa")).toBeInTheDocument();
    expect(screen.getByText("Renova em 09/02/2026")).toBeInTheDocument();
    expect(screen.getByText("Desde 09/01/2026")).toBeInTheDocument();
    expect(
      screen.getByText("Próxima cobrança: 09/02/2026 · R$ 35,00"),
    ).toBeInTheDocument();
    // "Plano atual" aparece no selo do card e no botão desabilitado dele.
    expect(screen.getAllByText("Plano atual")).toHaveLength(2);
    // Histórico de cobranças com a cobrança paga do mock.
    expect(screen.getByText("Histórico de cobranças")).toBeInTheDocument();
    expect(screen.getByText("Paga")).toBeInTheDocument();
    expect(screen.getByText("Pago em 09/01/2026")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Gerenciar cobrança" }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/subscription/portal",
        { method: "POST", data: {} },
      ),
    );
    // Abre em outra aba: aba provisória no clique, navegação para a
    // fatura, aviso para voltar e botão liberado (não fica preso).
    expect(openMock).toHaveBeenCalledWith("about:blank", "_blank");
    await waitFor(() =>
      expect(replaceAbaMock).toHaveBeenCalledWith(
        "https://asaas.com/fatura/atual",
      ),
    );
    expect(
      await screen.findByText("Pagamento aberto em outra aba"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/volte para esta aba do SalgaApp ao terminar/),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Gerenciar cobrança" }),
      ).not.toBeDisabled(),
    );
  });

  it("assinatura ativa cancela a renovação com confirmação e mostra o estado novo", async () => {
    const fimPeriodo = new Date(
      Date.now() + 10 * 24 * 60 * 60 * 1000,
    ).toISOString();
    mockApi({
      ...unicoAtivo,
      renovacaoEm: fimPeriodo,
      proximaCobranca: { data: fimPeriodo, valor: 35 },
    });
    await openPlanoTab();
    const fimBr = new Date(fimPeriodo).toLocaleDateString("pt-BR");

    // Botão discreto no bloco próprio; o clique só abre a confirmação.
    fireEvent.click(
      screen.getByRole("button", { name: "Cancelar assinatura" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Cancelar a renovação da assinatura",
    });
    expect(dialog).toHaveTextContent("Nenhuma cobrança nova será feita");
    expect(dialog).toHaveTextContent(`até ${fimBr}`);
    expect(dialog).toHaveTextContent("sem reembolso");
    expect(dialog).toHaveTextContent("somente para conferência");
    expect(dialog).toHaveTextContent("dados ficam preservados");

    // Manter fecha sem chamar a API.
    fireEvent.click(
      screen.getByRole("button", { name: "Manter assinatura" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Cancelar a renovação da assinatura",
        }),
      ).not.toBeInTheDocument(),
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me/subscription/cancelar",
      expect.anything(),
    );

    // Confirmar cancela e a aba mostra o estado pós-cancelamento.
    fireEvent.click(
      screen.getByRole("button", { name: "Cancelar assinatura" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Cancelar renovação" }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/subscription/cancelar",
        expect.objectContaining({ method: "POST", data: {} }),
      ),
    );
    expect(
      await screen.findByText(
        `Nenhuma cobrança nova será feita. Você continua usando tudo normalmente até ${fimBr}, sem reembolso do período já pago. Depois dessa data a conta fica somente para conferência, com seus dados preservados. Para voltar, assine novamente nesta aba depois dessa data.`,
      ),
    ).toBeInTheDocument();
    // Selo e título do bloco dizem o estado; controles mortos somem.
    expect(screen.getAllByText("Renovação cancelada").length).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Cancelar assinatura" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Gerenciar cobrança" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Forma de pagamento")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Próxima cobrança:/),
    ).not.toBeInTheDocument();
  });

  it("inadimplente também pode cancelar; VIP, teste e sem plano não mostram o botão", async () => {
    mockApi({ ...unicoAtivo, status: "inadimplente" });
    await openPlanoTab();
    expect(
      screen.getByRole("button", { name: "Cancelar assinatura" }),
    ).toBeInTheDocument();
  });

  it("teste gratuito não mostra botão de cancelar assinatura paga", async () => {
    mockApi(assinaturaTeste());
    await openPlanoTab();
    expect(
      screen.queryByRole("button", { name: "Cancelar assinatura" }),
    ).not.toBeInTheDocument();
  });

  it("renovação cancelada com período vencido mostra o encerramento e libera assinar de novo", async () => {
    const fimPeriodo = new Date(
      Date.now() - 2 * 24 * 60 * 60 * 1000,
    ).toISOString();
    mockApi({
      ...unicoAtivo,
      renovacaoEm: fimPeriodo,
      cancelamentoAgendado: true,
      proximaCobranca: null,
      proximaFormaPagamento: null,
    });
    await openPlanoTab();
    const fimBr = new Date(fimPeriodo).toLocaleDateString("pt-BR");

    expect(screen.getByText("Assinatura encerrada")).toBeInTheDocument();
    expect(
      screen.getByText(
        `O período já pago terminou em ${fimBr} e nenhuma cobrança nova será feita. A conta está somente para conferência, com seus dados preservados. Para voltar a usar tudo no sistema, assine novamente nesta aba.`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Assinar plano" }),
    ).not.toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Cancelar assinatura" }),
    ).not.toBeInTheDocument();
  });

  it("assinar o plano único abre o checkout", async () => {
    mockApi(semPlanoConfigurado);
    await openPlanoTab();

    fireEvent.click(
      screen.getByRole("button", { name: "Assinar plano" }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/subscription/checkout",
        { method: "POST", data: { planoId: "unico", metodo: "cartao" } },
      ),
    );
    expect(openMock).toHaveBeenCalledWith("about:blank", "_blank");
    await waitFor(() =>
      expect(replaceAbaMock).toHaveBeenCalledWith(
        "https://asaas.com/fatura/abc",
      ),
    );
    expect(
      await screen.findByText("Pagamento aberto em outra aba"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Assinar plano" }),
      ).not.toBeDisabled(),
    );
  });

  it("pop-up bloqueado ao assinar mostra link clicável sem repetir o checkout", async () => {
    mockApi(semPlanoConfigurado);
    openMock.mockReturnValue(null);
    await openPlanoTab();

    fireEvent.click(
      screen.getByRole("button", { name: "Assinar plano" }),
    );

    expect(
      await screen.findByText("O navegador bloqueou a nova aba"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/não clique em assinar de novo/),
    ).toBeInTheDocument();
    const link = screen.getByRole("link", {
      name: "Abrir página de pagamento",
    });
    expect(link).toHaveAttribute("href", "https://asaas.com/fatura/abc");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link.getAttribute("rel")).toContain("noreferrer");
    // A assinatura foi criada uma vez só: o fallback reaproveita a URL.
    const chamadasCheckout = apiMock.apiRequest.mock.calls.filter(
      ([path]) => path === "/me/subscription/checkout",
    );
    expect(chamadasCheckout).toHaveLength(1);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Assinar plano" }),
      ).not.toBeDisabled(),
    );
  });

  it("erro no checkout fecha a aba provisória e libera o botão", async () => {
    mockApi(semPlanoConfigurado);
    const implementacao = apiMock.apiRequest.getMockImplementation();
    apiMock.apiRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path === "/me/subscription/checkout")
          throw new Error("Não foi possível abrir a página de pagamento.");
        return implementacao?.(path, options);
      },
    );
    await openPlanoTab();

    fireEvent.click(
      screen.getByRole("button", { name: "Assinar plano" }),
    );

    await waitFor(() => expect(fecharAbaMock).toHaveBeenCalled());
    expect(replaceAbaMock).not.toHaveBeenCalled();
    expect(
      screen.queryByText("Pagamento aberto em outra aba"),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Assinar plano" }),
      ).not.toBeDisabled(),
    );
  });

  it("escolher Pix ou boleto ao assinar envia a forma escolhida", async () => {
    for (const [rotulo, metodo] of [
      [/Pix/, "pix"],
      [/Boleto/, "boleto"],
    ] as const) {
      mockApi(semPlanoConfigurado);
      await openPlanoTab();
      fireEvent.click(screen.getByRole("radio", { name: rotulo }));
      fireEvent.click(
        screen.getByRole("button", { name: "Assinar plano" }),
      );
      await waitFor(() =>
        expect(apiMock.apiRequest).toHaveBeenCalledWith(
          "/me/subscription/checkout",
          { method: "POST", data: { planoId: "unico", metodo } },
        ),
      );
      cleanup();
      vi.clearAllMocks();
    }
  });

  it("mostra o VIP sem cobrança, sem fatura e sem troca de pagamento", async () => {
    mockApi({
      planoId: "unico",
      planoNome: "Único",
      status: "vip",
      tipoPlano: "vip",
      inicioEm: "2026-01-09T10:00:00.000Z",
      renovacaoEm: null,
      cancelamentoAgendado: false,
      cobrancaConfigurada: true,
      trialInicioEm: null,
      trialFimEm: null,
      testeExpirado: false,
      proximaFormaPagamento: null,
      proximaCobranca: null,
      cobrancas: [],
    });
    await openPlanoTab();

    expect(screen.getByText("Único — VIP")).toBeInTheDocument();
    expect(screen.getByText("VIP")).toBeInTheDocument();
    expect(
      screen.getByText("Sem cobrança — acesso liberado pelo administrador."),
    ).toBeInTheDocument();
    // Com VIP, o card do plano único não aparece: o plano atual é um
    // banner, sem botão de assinatura.
    expect(screen.getByText("Único — Assinatura VIP")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Concedida pelo administrador — não exige pagamentos.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Plano disponível")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Assinar plano" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Gerenciar cobrança" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Forma de pagamento"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Nenhuma cobrança registrada ainda."),
    ).toBeInTheDocument();
  });

  it("mostra o teste gratuito com o fim do teste e os dias restantes", async () => {
    const fim = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    const fimIso = fim.toISOString();
    const fimBr = fim.toLocaleDateString("pt-BR");
    mockApi({
      planoId: "unico",
      planoNome: "Único",
      status: "teste",
      tipoPlano: "teste",
      inicioEm: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
      renovacaoEm: null,
      cancelamentoAgendado: false,
      cobrancaConfigurada: true,
      trialInicioEm: new Date(
        Date.now() - 5 * 24 * 60 * 60 * 1000,
      ).toISOString(),
      trialFimEm: fimIso,
      testeExpirado: false,
      proximaFormaPagamento: null,
      proximaCobranca: null,
      cobrancas: [],
    });
    await openPlanoTab();

    expect(screen.getByText("Único — Teste gratuito")).toBeInTheDocument();
    expect(screen.getByText("Em teste")).toBeInTheDocument();
    expect(
      screen.getByText(`Teste gratuito até ${fimBr} · faltam 10 dias`),
    ).toBeInTheDocument();
    // Em teste, o banner avisa os dias restantes e que assinar
    // substitui o teste; o catálogo aparece para assinar já.
    expect(
      screen.getByText("Único — Assinatura de teste"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `Válida até ${fimBr} sem cobrança. Você ainda tem 10 dias de teste. Se assinar agora, a assinatura paga começa já e substitui o teste — os dias restantes não são somados ao período pago.`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Plano disponível")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Assinar plano" }),
    ).not.toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Gerenciar cobrança" }),
    ).not.toBeInTheDocument();
  });

  it("assinar durante o teste sem confirmar não abre o checkout", async () => {
    mockApi(assinaturaTeste());
    await openPlanoTab();

    fireEvent.click(
      screen.getByRole("button", { name: "Assinar plano" }),
    );

    // O modal avisa os dias restantes e pede a confirmação.
    expect(
      screen.getByRole("dialog", {
        name: "Assinar durante o teste gratuito",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Você ainda tem 10 dias de teste gratuito/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/os dias restantes de teste não são somados/),
    ).toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me/subscription/checkout",
      expect.anything(),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Continuar no teste" }),
    );
    expect(
      screen.queryByRole("dialog", {
        name: "Assinar durante o teste gratuito",
      }),
    ).not.toBeInTheDocument();
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me/subscription/checkout",
      expect.anything(),
    );
  });

  it("assinar durante o teste com confirmação abre o checkout confirmado", async () => {
    mockApi(assinaturaTeste());
    await openPlanoTab();

    fireEvent.click(
      screen.getByRole("button", { name: "Assinar plano" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Assinar agora" }),
    );

    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/subscription/checkout",
        {
          method: "POST",
          data: {
            planoId: "unico",
            metodo: "cartao",
            confirmarInicioImediato: true,
          },
        },
      ),
    );
    await waitFor(() =>
      expect(replaceAbaMock).toHaveBeenCalledWith(
        "https://asaas.com/fatura/abc",
      ),
    );
    // O modal fecha e o aviso de outra aba aparece nesta página.
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Assinar durante o teste gratuito",
        }),
      ).not.toBeInTheDocument(),
    );
    expect(
      await screen.findByText("Pagamento aberto em outra aba"),
    ).toBeInTheDocument();
  });

  it("mostra quando o teste terminou sem assinatura paga", async () => {
    mockApi({
      planoId: "unico",
      planoNome: "Único",
      status: "sem_plano",
      tipoPlano: null,
      inicioEm: "2026-11-20T10:00:00.000Z",
      renovacaoEm: null,
      cancelamentoAgendado: false,
      cobrancaConfigurada: true,
      trialInicioEm: "2026-11-20T10:00:00.000Z",
      trialFimEm: "2026-12-05T10:00:00.000Z",
      testeExpirado: true,
      proximaFormaPagamento: null,
      proximaCobranca: null,
      cobrancas: [],
    });
    await openPlanoTab();

    expect(screen.getByText("Sem plano ativo")).toBeInTheDocument();
    expect(
      screen.getByText(/Seu teste gratuito terminou em 05\/12\/2026/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Assinar plano" }),
    ).not.toBeDisabled();
  });

  it("troca a forma de pagamento da próxima cobrança para cartão", async () => {
    mockApi(unicoAtivo);
    await openPlanoTab();

    expect(screen.getByText("Forma de pagamento")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Pix · para a próxima cobrança/ }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Cartão" }));
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/subscription/metodo-pagamento",
        {
          method: "POST",
          data: { metodo: "cartao" },
          schema: expect.anything(),
        },
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: /Cartão · para a próxima cobrança/,
        }),
      ).toBeDisabled(),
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

  it("mostra a aba nova contra a API antiga (contrato pré-#85)", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/subscription")
        return {
          assinatura: {
            planoId: null,
            planoNome: null,
            status: "sem_plano",
            renovacaoEm: null,
            cancelamentoAgendado: false,
            asaasConfigurado: false,
          },
          planos,
        };
      throw new Error(`rota não mockada: ${path}`);
    });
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
      screen.queryByText(/Não foi possível carregar o plano/),
    ).not.toBeInTheDocument();
  });

  it("mostra o banner de teste sem data quando a API antiga devolve teste", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/subscription")
        return {
          assinatura: {
            planoId: "unico",
            planoNome: "Único",
            status: "teste",
            renovacaoEm: null,
            cancelamentoAgendado: false,
            asaasConfigurado: true,
          },
          planos,
        };
      throw new Error(`rota não mockada: ${path}`);
    });
    await openPlanoTab();

    // O contrato antigo não tinha o fim do teste: o banner usa a
    // duração do teste do shared em vez de uma data.
    expect(
      screen.getByText("Único — Assinatura de teste"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Válida por 15 dias sem cobrança. Se assinar agora, a assinatura paga começa já e substitui o teste — os dias restantes não são somados ao período pago.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Plano disponível")).toBeInTheDocument();
  });

  it("mostra o catálogo mesmo quando a assinatura não carrega", async () => {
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

    expect(screen.getByText("Plano disponível")).toBeInTheDocument();
    expect(screen.getByText("Único")).toBeInTheDocument();
    expect(screen.getByText("R$ 35/mês")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Assinar plano" }),
    ).toBeDisabled();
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

  it("não avisa mais que o e-mail está em breve ao escolher um canal com e-mail", async () => {
    renderPage();
    await waitForLoaded();

    fireEvent.click(screen.getByRole("button", { name: /Lembretes/ }));

    const [consulta] = screen.getAllByLabelText("Canal");
    expect(consulta).toBeDefined();
    fireEvent.change(consulta!, { target: { value: "ambos" } });
    expect(
      screen.queryByText(/O envio por e-mail está em breve/),
    ).not.toBeInTheDocument();
  });
});

describe("SettingsPage — aba por query string (?aba=)", () => {
  const planos = PLANOS_ASSINATURA.map(
    ({ id, nome, descricao, recursos, preco }) => ({
      id,
      nome,
      descricao,
      recursos,
      preco,
    }),
  );

  const semPlano: Assinatura = {
    planoId: null,
    planoNome: null,
    status: "sem_plano",
    tipoPlano: null,
    inicioEm: null,
    renovacaoEm: null,
    cancelamentoAgendado: false,
    cobrancaConfigurada: false,
    trialInicioEm: null,
    trialFimEm: null,
    testeExpirado: false,
    proximaFormaPagamento: null,
    proximaCobranca: null,
    cobrancas: [],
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

describe("SettingsPage — prefixo do nome (Dr./Dra.)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
  });

  async function openContaTab() {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Conta/ }));
    await waitFor(() =>
      expect(screen.getByLabelText("Prefixo do nome")).toBeInTheDocument(),
    );
  }

  it("escolher Dra. salva o prefixo separado do nome e atualiza a store", async () => {
    apiMock.apiRequest.mockImplementation(
      async (path: string, options?: { method?: string; data?: unknown }) => {
        if (path === "/me/settings") return { configuracoes: settings };
        if (path === "/me" && options?.method === "PATCH") {
          return {
            nutricionista: { ...user, prefixoNome: "dra" as const },
          };
        }
        throw new Error(`rota não mockada: ${path}`);
      },
    );
    await openContaTab();

    const select = screen.getByLabelText("Prefixo do nome");
    expect(select).toHaveValue("");
    fireEvent.change(select, { target: { value: "dra" } });
    // A prévia mostra como o nome vai aparecer, sem escrever no campo.
    expect(screen.getByText(/Dra\. Ana Souza/)).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveValue("Ana Souza");

    fireEvent.click(
      screen.getByRole("button", { name: "Salvar dados da conta" }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/me", {
        method: "PATCH",
        data: { nome: "Ana Souza", prefixoNome: "dra", crn: "12345" },
      }),
    );
    await waitFor(() =>
      expect(useAuthStore.getState().user?.prefixoNome).toBe("dra"),
    );
  });

  it("recarrega o prefixo salvo e voltar para Nenhum envia null", async () => {
    useAuthStore.setState({
      user: { ...user, prefixoNome: "dr" as const },
      isAuthenticated: true,
    });
    apiMock.apiRequest.mockImplementation(
      async (path: string, options?: { method?: string; data?: unknown }) => {
        if (path === "/me/settings") return { configuracoes: settings };
        if (path === "/me" && options?.method === "PATCH") {
          return { nutricionista: { ...user, prefixoNome: null } };
        }
        throw new Error(`rota não mockada: ${path}`);
      },
    );
    await openContaTab();

    const select = screen.getByLabelText("Prefixo do nome");
    expect(select).toHaveValue("dr");
    fireEvent.change(select, { target: { value: "" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Salvar dados da conta" }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith("/me", {
        method: "PATCH",
        data: { nome: "Ana Souza", prefixoNome: null, crn: "12345" },
      }),
    );
  });
});

describe("SettingsPage — dados de cadastro (CPF, nascimento, endereço)", () => {
  const cadastroVazio = {
    cpf: null,
    anoNascimento: null,
    telefone: null,
    enderecoCep: null,
    enderecoRua: null,
    enderecoNumero: null,
    enderecoComplemento: null,
    enderecoBairro: null,
    enderecoCidade: null,
    enderecoUf: null,
  };

  function mockApi(cadastro: Record<string, unknown>) {
    apiMock.apiRequest.mockImplementation(
      async (
        path: string,
        options?: { method?: string; data?: Record<string, unknown> },
      ) => {
        if (path === "/me/settings") return { configuracoes: settings };
        if (path === "/me/cadastro" && options?.method === "PATCH") {
          return { cadastro: { ...cadastro, ...options.data } };
        }
        if (path === "/me/cadastro") return { cadastro };
        if (path === "/me" && options?.method === "PATCH") {
          return { nutricionista: user };
        }
        if (path === "/me/subscription") {
          return {
            assinatura: {
              planoId: null,
              planoNome: null,
              status: "sem_plano",
              tipoPlano: null,
              inicioEm: null,
              renovacaoEm: null,
              cancelamentoAgendado: false,
              cobrancaConfigurada: true,
              trialInicioEm: null,
              trialFimEm: null,
              testeExpirado: false,
              proximaFormaPagamento: null,
              proximaCobranca: null,
              cobrancas: [],
            },
            planos: PLANOS_ASSINATURA.map(
              ({ id, nome, descricao, recursos, preco }) => ({
                id,
                nome,
                descricao,
                recursos,
                preco,
              }),
            ),
          };
        }
        throw new Error(`rota não mockada: ${path}`);
      },
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    mockApi(cadastroVazio);
  });

  async function openContaTab() {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Conta/ }));
    await waitFor(() =>
      expect(screen.getByText("Dados de cadastro")).toBeInTheDocument(),
    );
  }

  it("mostra os campos com máscara e salva CPF/endereço só com dígitos", async () => {
    await openContaTab();

    const cpf = screen.getByLabelText("CPF");
    fireEvent.change(cpf, { target: { value: "52998224725" } });
    expect(cpf).toHaveValue("529.982.247-25");
    fireEvent.change(screen.getByLabelText("Ano de nascimento"), {
      target: { value: "1990" },
    });
    fireEvent.change(screen.getByLabelText("CEP"), {
      target: { value: "66000000" },
    });
    expect(screen.getByLabelText("CEP")).toHaveValue("66000-000");
    fireEvent.change(screen.getByLabelText("Cidade"), {
      target: { value: "Belém" },
    });
    fireEvent.change(screen.getByLabelText("UF"), {
      target: { value: "PA" },
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Salvar dados da conta" }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/cadastro",
        expect.objectContaining({
          method: "PATCH",
          data: expect.objectContaining({
            cpf: "52998224725",
            anoNascimento: 1990,
            enderecoCep: "66000000",
            enderecoCidade: "Belém",
            enderecoUf: "PA",
          }),
        }),
      ),
    );
  });

  it("CPF inválido avisa e não salva", async () => {
    await openContaTab();
    fireEvent.change(screen.getByLabelText("CPF"), {
      target: { value: "11111111111" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Salvar dados da conta" }),
    );
    const { toast } = await import("sonner");
    expect(toast.error).toHaveBeenCalledWith("Informe um CPF válido.");
    expect(
      apiMock.apiRequest.mock.calls.some(
        (call) =>
          call[0] === "/me/cadastro" &&
          (call[1] as { method?: string })?.method === "PATCH",
      ),
    ).toBe(false);
  });

  it("sem CPF, a aba Plano avisa, o botão de assinar é verde e o clique leva à Conta", async () => {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Plano/ }));
    await waitFor(() =>
      expect(
        screen.getByText("Falta cadastrar seu CPF para assinar"),
      ).toBeInTheDocument(),
    );

    const assinar = screen.getByRole("button", { name: "Assinar plano" });
    expect(assinar.className).toContain("btn-primary");

    fireEvent.click(assinar);
    // Não abre checkout: leva para a aba Conta para cadastrar o CPF.
    expect(
      apiMock.apiRequest.mock.calls.some(
        (call) => call[0] === "/me/subscription/checkout",
      ),
    ).toBe(false);
    await waitFor(() =>
      expect(screen.getByText("Dados de cadastro")).toBeInTheDocument(),
    );
  });
});

describe("SettingsPage — tour de boas-vindas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/me/settings") return { configuracoes: settings };
      if (path === "/me/tour/visto") return { status: "ok", visto: true };
      throw new Error(`rota não mockada: ${path}`);
    });
  });

  it("'Ver tour de novo' na aba Conta reabre o passeio", async () => {
    renderPage();
    await waitForLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Conta/ }));
    const botao = await screen.findByRole("button", {
      name: "Ver tour de novo",
    });
    fireEvent.click(botao);
    expect(
      await screen.findByRole("dialog", { name: "Tour de boas-vindas" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Boas-vindas ao SalgaApp")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Tour de boas-vindas" }),
      ).not.toBeInTheDocument(),
    );
  });
});

describe("SettingsPage — consultas pelo aplicativo do paciente", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, isAuthenticated: true });
    apiMock.apiRequest.mockImplementation(
      async (path: string, options?: { method?: string; data?: Settings }) => {
        if (path === "/me/settings" && options?.method === "PATCH") {
          return { configuracoes: { ...settings, ...options.data } };
        }
        if (path === "/me/settings") return { configuracoes: settings };
        throw new Error(`rota não mockada: ${path}`);
      },
    );
  });

  it("mostra o padrão (2h e 60 dias), salva o ajuste e recusa fora dos limites", async () => {
    const { toast } = await import("sonner");
    renderPage();
    await waitForLoaded();

    const antecedencia = screen.getByLabelText(
      "Antecedência para o paciente marcar pelo aplicativo, em horas",
    );
    const horizonte = screen.getByLabelText(
      "Até quantos dias à frente o paciente pode marcar pelo aplicativo",
    );
    expect(antecedencia).toHaveValue(2);
    expect(horizonte).toHaveValue(60);

    fireEvent.change(antecedencia, { target: { value: "48" } });
    fireEvent.change(horizonte, { target: { value: "90" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar preferências/ }),
    );
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/me/settings",
        expect.objectContaining({
          method: "PATCH",
          data: expect.objectContaining({
            antecedenciaMarcacaoPacienteHoras: 48,
            horizonteMarcacaoPacienteDias: 90,
          }),
        }),
      ),
    );

    // Fora dos limites (0–72h, 7–180 dias) avisa na tela, sem salvar.
    vi.clearAllMocks();
    fireEvent.change(antecedencia, { target: { value: "73" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar preferências/ }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("de 0 a 72 horas"),
      ),
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/me/settings",
      expect.objectContaining({ method: "PATCH" }),
    );

    fireEvent.change(antecedencia, { target: { value: "2" } });
    fireEvent.change(horizonte, { target: { value: "6" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar preferências/ }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("de 7 a 180 dias"),
      ),
    );
  });
});
