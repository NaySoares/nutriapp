import type { jsPDF } from "jspdf";
import { api } from "./api";

/** Dados do consultório usados no cabeçalho dos PDFs (nome e CRN). */
export type PerfilConsultorio = {
  nome: string;
  crn: string | null;
  /** Logo do consultório (data URL PNG + proporção largura/altura). Null sem logo. */
  logo?: { dataUrl: string; proporcao: number } | null;
};

/** Margem lateral dos PDFs do consultório (mm, página A4). */
export const MARGEM_PDF = 20;

/** Largura útil da página A4 com a margem do consultório. */
export const LARGURA_UTIL_PDF = 210 - MARGEM_PDF * 2;

/** Altura da logo no cabeçalho (mm); a largura segue a proporção. */
const ALTURA_LOGO_PDF = 12;

/** Largura máxima da logo no cabeçalho (mm). */
const LARGURA_MAX_LOGO_PDF = 45;

/**
 * Busca a logo do nutricionista (`GET /me/logo`) e devolve uma data URL
 * PNG com a proporção da imagem, pronta para o cabeçalho. Retorna null
 * sem logo ou quando não dá para carregar/converter — o PDF segue sem
 * logo em vez de falhar. A conversão para PNG normaliza JPEG/WebP, que
 * o jsPDF nem sempre aceita direto.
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

/**
 * Cabeçalho comum dos PDFs: nome do consultório, CRN e título, com a logo
 * à direita quando informada. Devolve a posição vertical (y) onde o
 * conteúdo começa. Só usa o tipo do jsPDF — a lib em si é importada
 * dinamicamente por quem gera o documento, para não pesar o bundle
 * inicial das páginas. Uma logo inválida nunca quebra o PDF: o desenho é
 * ignorado e o cabeçalho segue só com texto.
 */
export function cabecalhoConsultorio(
  doc: jsPDF,
  perfil: PerfilConsultorio,
  titulo: string,
): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(perfil.nome, MARGEM_PDF, MARGEM_PDF);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    perfil.crn ? `Nutricionista — CRN ${perfil.crn}` : "Nutricionista",
    MARGEM_PDF,
    MARGEM_PDF + 6,
  );
  if (perfil.logo) {
    try {
      const largura = Math.min(
        ALTURA_LOGO_PDF * perfil.logo.proporcao,
        LARGURA_MAX_LOGO_PDF,
      );
      doc.addImage(
        perfil.logo.dataUrl,
        "PNG",
        MARGEM_PDF + LARGURA_UTIL_PDF - largura,
        MARGEM_PDF - 4,
        largura,
        ALTURA_LOGO_PDF,
      );
    } catch {
      // Logo inválida: o cabeçalho segue só com texto.
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(titulo, MARGEM_PDF, MARGEM_PDF + 18);
  doc.setDrawColor(180, 180, 180);
  doc.line(
    MARGEM_PDF,
    MARGEM_PDF + 22,
    MARGEM_PDF + LARGURA_UTIL_PDF,
    MARGEM_PDF + 22,
  );
  return MARGEM_PDF + 32;
}
