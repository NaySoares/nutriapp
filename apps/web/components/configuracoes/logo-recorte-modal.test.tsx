// @vitest-environment jsdom
import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { LogoRecorteModal } from "./logo-recorte-modal";

const { gerarArquivoMock, gerarPreviaMock, cropperProps } = vi.hoisted(() => ({
  gerarArquivoMock: vi.fn(),
  gerarPreviaMock: vi.fn(),
  cropperProps: { current: null as Record<string, unknown> | null },
}));

// Cropper de verdade depende de layout/medidas do navegador; aqui ele só
// expõe as props e simula imagem carregada + área recortada.
vi.mock("react-easy-crop", () => ({
  default: (props: Record<string, unknown>) => {
    cropperProps.current = props;
    return (
      <div data-testid="cropper" data-aspect={String(props.aspect)} data-image={String(props.image)}>
        <button
          type="button"
          onClick={() =>
            (props.onMediaLoaded as (media: unknown) => void)({
              width: 600,
              height: 180,
              naturalWidth: 1200,
              naturalHeight: 360,
            })
          }
        >
          simular imagem larga
        </button>
        <button
          type="button"
          onClick={() =>
            (props.onCropComplete as (a: unknown, b: unknown) => void)(
              { x: 0, y: 0, width: 100, height: 30 },
              { x: 10, y: 20, width: 600, height: 180 },
            )
          }
        >
          simular recorte
        </button>
      </div>
    );
  },
}));

vi.mock("../../lib/logo-recorte", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../lib/logo-recorte")>();
  return {
    ...original,
    gerarArquivoLogoRecortada: gerarArquivoMock,
    gerarPreviaLogoRecortada: gerarPreviaMock,
  };
});

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const arquivo = new File(["logo"], "logo.png", { type: "image/png" });

function renderModal() {
  const onConfirmar = vi.fn();
  const onCancelar = vi.fn();
  render(
    <LogoRecorteModal
      arquivo={arquivo}
      nomeConsultorio="Dra. Ana Souza"
      onConfirmar={onConfirmar}
      onCancelar={onCancelar}
    />,
  );
  return { onConfirmar, onCancelar };
}

describe("LogoRecorteModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gerarArquivoMock.mockResolvedValue(
      new File(["recortada"], "logo.png", { type: "image/png" }),
    );
    gerarPreviaMock.mockResolvedValue("data:image/png;base64,previa");
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:logo-original"),
      revokeObjectURL: vi.fn(),
    });
  });

  it("imagem larga começa no formato largo, o do cabeçalho dos PDFs", () => {
    renderModal();

    fireEvent.click(screen.getByText("simular imagem larga"));

    expect(screen.getByTestId("cropper")).toHaveAttribute(
      "data-aspect",
      String(10 / 3),
    );
    expect(screen.getByRole("button", { name: "Larga" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("trocar para quadrada muda a área de corte para 1:1", () => {
    renderModal();
    fireEvent.click(screen.getByText("simular imagem larga"));

    fireEvent.click(screen.getByRole("button", { name: "Quadrada" }));

    expect(screen.getByTestId("cropper")).toHaveAttribute("data-aspect", "1");
    expect(screen.getByRole("button", { name: "Quadrada" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("mostra a prévia do recorte nos PDFs e em Configurações", async () => {
    renderModal();

    fireEvent.click(screen.getByText("simular recorte"));

    expect(
      await screen.findByAltText("Prévia da logo no cabeçalho do PDF"),
    ).toHaveAttribute("src", "data:image/png;base64,previa");
    expect(
      screen.getByAltText("Prévia da logo em Configurações"),
    ).toBeInTheDocument();
    expect(screen.getByText("Dra. Ana Souza")).toBeInTheDocument();
  });

  it("confirmar gera o arquivo recortado e entrega para o upload", async () => {
    const { onConfirmar, onCancelar } = renderModal();

    // Sem área recortada ainda, confirmar fica desabilitado.
    expect(screen.getByRole("button", { name: /Usar esta logo/ })).toBeDisabled();

    fireEvent.click(screen.getByText("simular recorte"));
    fireEvent.click(screen.getByRole("button", { name: /Usar esta logo/ }));

    await waitFor(() => expect(onConfirmar).toHaveBeenCalledTimes(1));
    expect(gerarArquivoMock).toHaveBeenCalledWith("blob:logo-original", {
      x: 10,
      y: 20,
      width: 600,
      height: 180,
    });
    const enviado = onConfirmar.mock.calls[0]?.[0] as File;
    expect(enviado.name).toBe("logo.png");
    expect(enviado.type).toBe("image/png");
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it("imagem continua válida após a remontagem do StrictMode", () => {
    // Regressão: a URL criada no useMemo era revogada na limpeza do
    // efeito e reusada inválida na remontagem — tela de corte vazia.
    let contador = 0;
    const revogadas: string[] = [];
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => `blob:logo-${++contador}`),
      revokeObjectURL: vi.fn((url: string) => revogadas.push(url)),
    });
    render(
      <StrictMode>
        <LogoRecorteModal
          arquivo={arquivo}
          onConfirmar={vi.fn()}
          onCancelar={vi.fn()}
        />
      </StrictMode>,
    );
    const imagem = screen.getByTestId("cropper").getAttribute("data-image");
    expect(imagem).toMatch(/^blob:logo-/);
    expect(revogadas).not.toContain(imagem);
  });

  it("cancelar fecha sem gerar arquivo nem enviar", () => {
    const { onConfirmar, onCancelar } = renderModal();

    fireEvent.click(screen.getByText("simular recorte"));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(gerarArquivoMock).not.toHaveBeenCalled();
    expect(onConfirmar).not.toHaveBeenCalled();
  });
});
