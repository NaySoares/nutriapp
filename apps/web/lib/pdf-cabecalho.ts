import type { PrefixoNome } from "@salgaapp/shared";
import { api } from "./api";

/** Dados do consultório usados no cabeçalho dos PDFs (nome e CRN). */
export type PerfilConsultorio = {
  nome: string;
  /** Prefixo de exibição ("dr"/"dra"); null/ausente = nenhum. */
  prefixoNome?: PrefixoNome | null;
  crn: string | null;
  /** Logo do consultório (data URL PNG + proporção largura/altura). Null sem logo. */
  logo?: { dataUrl: string; proporcao: number } | null;
};

/**
 * Busca a logo do nutricionista (`GET /me/logo`) e devolve uma data URL
 * PNG com a proporção da imagem, pronta para o cabeçalho. Retorna null
 * sem logo ou quando não dá para carregar/converter — o PDF segue sem
 * logo em vez de falhar. A conversão para PNG normaliza JPEG/WebP e a
 * orientação da imagem.
 */
export async function carregarLogoConsultorio(): Promise<
  { dataUrl: string; proporcao: number } | null
> {
  try {
    const response = await api.get("/me/logo", { responseType: "blob" });
    const blob = response.data as Blob;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("Não foi possível ler a logo."));
      reader.readAsDataURL(blob);
    });
    // Uma única carga da imagem: proporção + conversão para PNG no canvas
    // (também normaliza a orientação).
    return await new Promise<{ dataUrl: string; proporcao: number }>((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const proporcao = image.naturalWidth / image.naturalHeight;
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Não foi possível converter a logo."));
          return;
        }
        context.drawImage(image, 0, 0);
        resolve({ dataUrl: canvas.toDataURL("image/png"), proporcao });
      };
      image.onerror = () => reject(new Error("Não foi possível carregar a logo."));
      image.src = dataUrl;
    });
  } catch {
    return null;
  }
}
