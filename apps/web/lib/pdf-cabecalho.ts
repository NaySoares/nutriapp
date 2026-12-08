import type { jsPDF } from "jspdf";

/** Dados do consultório usados no cabeçalho dos PDFs (nome e CRN). */
export type PerfilConsultorio = {
  nome: string;
  crn: string | null;
};

/** Margem lateral dos PDFs do consultório (mm, página A4). */
export const MARGEM_PDF = 20;

/** Largura útil da página A4 com a margem do consultório. */
export const LARGURA_UTIL_PDF = 210 - MARGEM_PDF * 2;

/**
 * Cabeçalho comum dos PDFs: nome do consultório, CRN e título. Devolve a
 * posição vertical (y) onde o conteúdo começa. Só usa o tipo do jsPDF —
 * a lib em si é importada dinamicamente por quem gera o documento, para
 * não pesar o bundle inicial das páginas.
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
