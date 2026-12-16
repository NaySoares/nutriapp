/**
 * Recorte da logo do consultório no navegador, antes do upload.
 *
 * Onde a logo aparece hoje:
 * - Cabeçalho dos PDFs (recibos, relatórios, plano alimentar): caixa de
 *   até 120×36pt, proporção preservada (ver `dimensoesLogoPdf` em
 *   lib/pdf/layout.tsx) — ou seja, um formato largo de até 10:3.
 * - Tela de Configurações: prévia quadrada de 48×48px com
 *   `object-contain`.
 * A logo não aparece no login nem na sidebar. Como os dois formatos são
 * diferentes, o modal de recorte oferece os dois e mostra a prévia nos
 * dois lugares; o formato inicial segue o formato da imagem escolhida
 * (imagem larga começa em "larga", o resto em "quadrada"), para não
 * fatiar uma logo quadrada nem uma assinatura horizontal.
 */

export type FormatoLogo = "larga" | "quadrada";

/** Proporção largura/altura de cada formato de recorte. */
export const ASPECTO_FORMATO_LOGO: Record<FormatoLogo, number> = {
  // 120×36pt do cabeçalho dos PDFs.
  larga: 10 / 3,
  // Prévia 48×48px de Configurações.
  quadrada: 1,
};

/**
 * Maior lado da imagem final, em pixels. 1024px sobra para o cabeçalho
 * do PDF (120pt ≈ 500px a 300dpi) e mantém o arquivo leve. Recorte
 * menor que isso não é ampliado: sai no tamanho original.
 */
export const LADO_MAXIMO_LOGO_PX = 1024;

/**
 * Teto do arquivo final: o mesmo limite de 5 MB que a tela já exigia
 * do arquivo original (e que a API aceita). Se o PNG passar disso
 * (foto grande e cheia de detalhe), a imagem é reduzida até caber.
 */
export const TAMANHO_MAXIMO_LOGO_BYTES = 5 * 1024 * 1024;

/** Área de recorte em pixels da imagem original (formato do Cropper). */
export type AreaRecorteLogo = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Formato inicial do recorte a partir das dimensões da imagem escolhida. */
export function formatoInicialLogo(
  largura: number,
  altura: number,
): FormatoLogo {
  if (!Number.isFinite(largura) || !Number.isFinite(altura) || altura <= 0) {
    return "quadrada";
  }
  return largura / altura >= 1.6 ? "larga" : "quadrada";
}

/**
 * Dimensões finais da imagem recortada: a área escolhida, reduzida
 * proporcionalmente se o maior lado passar de LADO_MAXIMO_LOGO_PX.
 * Nunca amplia (recorte pequeno sai pequeno, sem inventar pixel).
 */
export function dimensoesFinaisLogo(area: AreaRecorteLogo): {
  width: number;
  height: number;
} {
  const escala = Math.min(
    1,
    LADO_MAXIMO_LOGO_PX / Math.max(area.width, area.height, 1),
  );
  return {
    width: Math.max(1, Math.round(area.width * escala)),
    height: Math.max(1, Math.round(area.height * escala)),
  };
}

function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("Não foi possível carregar a imagem escolhida."));
    image.src = src;
  });
}

function desenharRecorte(
  image: HTMLImageElement,
  area: AreaRecorteLogo,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Não foi possível preparar a imagem recortada.");
  }
  // Sem preenchimento de fundo: o canvas nasce transparente e o PNG
  // final preserva a transparência da logo original.
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    width,
    height,
  );
  return canvas;
}

function canvasParaBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Não foi possível gerar a imagem recortada."));
    }, "image/png");
  });
}

/**
 * Gera o arquivo final da logo a partir da área recortada: PNG (preserva
 * transparência; JPEG/WebP de origem viram PNG, que a API já aceita),
 * maior lado de até 1024px e no máximo 5 MB — se passar, reduz em
 * passos de 25% até caber. O nome é sempre "logo.png".
 */
export async function gerarArquivoLogoRecortada(
  imageSrc: string,
  area: AreaRecorteLogo,
): Promise<File> {
  const image = await carregarImagem(imageSrc);
  let { width, height } = dimensoesFinaisLogo(area);
  let blob = await canvasParaBlob(desenharRecorte(image, area, width, height));
  while (blob.size > TAMANHO_MAXIMO_LOGO_BYTES && width > 128) {
    width = Math.max(128, Math.round(width * 0.75));
    height = Math.max(1, Math.round(height * 0.75));
    blob = await canvasParaBlob(desenharRecorte(image, area, width, height));
  }
  return new File([blob], "logo.png", { type: "image/png" });
}

/**
 * Prévia rápida do recorte (data URL pequena, até 480px de largura)
 * para o modal mostrar como a logo fica nos PDFs e em Configurações
 * enquanto a pessoa arrasta e dá zoom.
 */
export async function gerarPreviaLogoRecortada(
  imageSrc: string,
  area: AreaRecorteLogo,
): Promise<string> {
  const image = await carregarImagem(imageSrc);
  const escala = Math.min(1, 480 / Math.max(area.width, 1));
  const canvas = desenharRecorte(
    image,
    area,
    Math.max(1, Math.round(area.width * escala)),
    Math.max(1, Math.round(area.height * escala)),
  );
  return canvas.toDataURL("image/png");
}
