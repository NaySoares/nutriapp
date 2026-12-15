import type {
  LancamentoFinanceiroRecord,
  ResumoFinanceiro,
} from "@salgaapp/shared";
import type { PerfilConsultorio } from "../../../lib/pdf-cabecalho";
import type { VerificacaoReciboPdf } from "../../../lib/recibo-verificavel";
import { DocumentoRecibo, linhasCorpoRecibo } from "../../../lib/pdf/recibo";

/** Reexportado para quem já importava o tipo daqui. */
export type { PerfilConsultorio } from "../../../lib/pdf-cabecalho";

/** Reexportado para quem já importava as linhas do extrato daqui. */
export {
  linhasExtrato,
  type LinhaExtrato,
} from "../../../lib/pdf/extrato";

/** Texto do corpo do recibo (puro, para teste). */
export function montarTextoRecibo(
  entry: LancamentoFinanceiroRecord,
  perfil: PerfilConsultorio,
  verificacao?: VerificacaoReciboPdf,
): string[] {
  const codigo = verificacao?.codigo ?? entry.codigoVerificadorRecibo;
  return [
    ...linhasCorpoRecibo(entry),
    ...(entry.nfseUrl ? [`Consulte a NFS-e em: ${entry.nfseUrl}`] : []),
    "",
    perfil.nome,
    perfil.crn ? `CRN ${perfil.crn}` : "",
    ...(codigo
      ? [
          "",
          "Confira a autenticidade deste recibo na página pública de verificação com o código:",
          codigo,
          ...(verificacao ? [verificacao.url] : []),
        ]
      : []),
  ];
}

/**
 * Gera o recibo em PDF de uma receita paga no cliente (o web é export
 * estático, sem servidor para gerar documentos). Usa @react-pdf/renderer
 * via import dinâmico para não pesar o bundle inicial da página nem
 * executar na pré-renderização estática — o documento é montado pelo
 * sistema de PDFs em `apps/web/lib/pdf/` (layout padrão com cabeçalho,
 * seções e tabelas) e devolvido como Blob; quem chama baixa o arquivo.
 */
export async function gerarReciboPdf(
  entry: LancamentoFinanceiroRecord,
  perfil: PerfilConsultorio,
  verificacao?: VerificacaoReciboPdf,
): Promise<Blob> {
  const { pdf } = await import("@react-pdf/renderer");
  return pdf(
    <DocumentoRecibo entry={entry} perfil={perfil} verificacao={verificacao} />,
  ).toBlob();
}

/**
 * Gera o extrato em PDF dos lançamentos filtrados do mês, no mesmo
 * sistema de PDFs do recibo. Devolve o Blob; quem chama baixa o arquivo.
 */
export async function gerarExtratoPdf(
  mes: string,
  resumo: ResumoFinanceiro,
  lancamentos: LancamentoFinanceiroRecord[],
  perfil: PerfilConsultorio,
): Promise<Blob> {
  const { pdf } = await import("@react-pdf/renderer");
  const { DocumentoExtrato } = await import("../../../lib/pdf/extrato");
  return pdf(
    <DocumentoExtrato
      mes={mes}
      resumo={resumo}
      lancamentos={lancamentos}
      perfil={perfil}
    />,
  ).toBlob();
}
