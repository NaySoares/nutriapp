import type { RelatorioPaciente } from "@salgaapp/shared";
import type { PerfilConsultorio } from "../../../lib/pdf-cabecalho";

/**
 * Gera o PDF do relatório de um paciente no cliente (o web é export
 * estático, sem servidor para gerar documentos). Usa @react-pdf/renderer
 * via import dinâmico para não pesar o bundle inicial da página nem
 * executar na pré-renderização estática — o documento é montado pelo
 * sistema de PDFs em `apps/web/lib/pdf/` (layout padrão com cabeçalho,
 * seções e tabelas) e devolvido como Blob.
 */
export async function gerarRelatorioPacientePdf(
  relatorio: RelatorioPaciente,
  perfil: PerfilConsultorio,
): Promise<Blob> {
  const { pdf } = await import("@react-pdf/renderer");
  const { DocumentoRelatorioPaciente } = await import(
    "../../../lib/pdf/relatorio-paciente"
  );
  return pdf(
    <DocumentoRelatorioPaciente relatorio={relatorio} perfil={perfil} />,
  ).toBlob();
}
