// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dimensoesFinaisLogo,
  formatoInicialLogo,
  gerarArquivoLogoRecortada,
  LADO_MAXIMO_LOGO_PX,
} from "./logo-recorte";

describe("formatoInicialLogo", () => {
  it("imagem larga começa no formato largo (cabeçalho dos PDFs)", () => {
    expect(formatoInicialLogo(1200, 360)).toBe("larga");
    expect(formatoInicialLogo(1600, 1000)).toBe("larga");
  });

  it("imagem quadrada ou alta começa no formato quadrado", () => {
    expect(formatoInicialLogo(800, 800)).toBe("quadrada");
    expect(formatoInicialLogo(600, 900)).toBe("quadrada");
  });

  it("dimensões inválidas caem no formato quadrado", () => {
    expect(formatoInicialLogo(0, 0)).toBe("quadrada");
    expect(formatoInicialLogo(Number.NaN, 100)).toBe("quadrada");
  });
});

describe("dimensoesFinaisLogo", () => {
  it("recorte menor que o teto sai no tamanho original, sem ampliar", () => {
    expect(dimensoesFinaisLogo({ x: 0, y: 0, width: 400, height: 120 })).toEqual(
      { width: 400, height: 120 },
    );
  });

  it("recorte grande é reduzido proporcionalmente até o maior lado caber", () => {
    const dimensoes = dimensoesFinaisLogo({
      x: 0,
      y: 0,
      width: 3000,
      height: 900,
    });
    expect(dimensoes.width).toBe(LADO_MAXIMO_LOGO_PX);
    expect(dimensoes.height).toBe(307);
  });

  it("recorte quadrado grande vira 1024×1024", () => {
    expect(
      dimensoesFinaisLogo({ x: 0, y: 0, width: 2400, height: 2400 }),
    ).toEqual({ width: 1024, height: 1024 });
  });
});

describe("gerarArquivoLogoRecortada", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mockCanvasEImagem(tamanhoBlob: number) {
    const drawImage = vi.fn();
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({
        drawImage,
        imageSmoothingEnabled: false,
        imageSmoothingQuality: "low",
      })),
      toBlob: vi.fn((callback: (blob: Blob) => void) => {
        callback(new Blob(["x".repeat(tamanhoBlob)], { type: "image/png" }));
      }),
      toDataURL: vi.fn(() => "data:image/png;base64,previa"),
    };
    vi.spyOn(document, "createElement").mockImplementation(
      () => canvas as unknown as HTMLCanvasElement,
    );
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("Image", FakeImage);
    return { canvas, drawImage };
  }

  it("gera PNG com a área recortada, sem fundo (transparência preservada)", async () => {
    const { canvas, drawImage } = mockCanvasEImagem(100);

    const arquivo = await gerarArquivoLogoRecortada("blob:logo", {
      x: 10,
      y: 20,
      width: 600,
      height: 180,
    });

    expect(arquivo.name).toBe("logo.png");
    expect(arquivo.type).toBe("image/png");
    expect(canvas.width).toBe(600);
    expect(canvas.height).toBe(180);
    expect(drawImage).toHaveBeenCalledWith(
      expect.anything(),
      10,
      20,
      600,
      180,
      0,
      0,
      600,
      180,
    );
  });

  it("reduz a imagem até caber no limite de 5 MB", async () => {
    const { canvas } = mockCanvasEImagem(6 * 1024 * 1024);
    // Primeira geração passa do limite; a reduzida cabe.
    canvas.toBlob
      .mockImplementationOnce((callback: (blob: Blob) => void) =>
        callback(new Blob(["x".repeat(6 * 1024 * 1024)])),
      )
      .mockImplementation((callback: (blob: Blob) => void) =>
        callback(new Blob(["ok"])),
      );

    const arquivo = await gerarArquivoLogoRecortada("blob:logo", {
      x: 0,
      y: 0,
      width: 1024,
      height: 1024,
    });

    expect(arquivo.size).toBeLessThanOrEqual(5 * 1024 * 1024);
    expect(canvas.width).toBe(768);
    expect(canvas.height).toBe(768);
  });
});
