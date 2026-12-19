import {
  resumoDiarioPacienteSchema,
  resumoMetasPacienteSchema,
  type ResumoDiarioPaciente,
  type ResumoMetasPaciente,
} from "@salgaapp/shared";

/**
 * Integração resiliente do resumo do dia com diário e metas (pacotes
 * seguintes, ordem de integração: diário → metas → início).
 *
 * O início consome os resumos dos endpoints deles de forma opcional:
 * rota ainda inexistente (404), falha de rede, resposta fora do
 * contrato mínimo do shared ou de outro dia viram "indisponível"
 * (null) — nunca zero, progresso inventado nem erro na tela. Quando os
 * pacotes entrarem, se o formato fechado for outro, o ajuste é nos
 * schemas tolerantes do shared e nestas funções, num lugar só.
 */

export const CAMINHO_RESUMO_DIARIO = "/paciente/diario/resumo";
export const CAMINHO_RESUMO_METAS = "/paciente/metas/resumo";

/** Valida o resumo do diário; qualquer dúvida = indisponível. */
export function interpretarResumoDiario(
  dados: unknown,
  dataEsperada: string,
): ResumoDiarioPaciente | null {
  const resultado = resumoDiarioPacienteSchema.safeParse(dados);
  if (!resultado.success || resultado.data.data !== dataEsperada) {
    return null;
  }
  return resultado.data;
}

/** Valida o resumo das metas; qualquer dúvida = indisponível. */
export function interpretarResumoMetas(
  dados: unknown,
  dataEsperada: string,
): ResumoMetasPaciente | null {
  const resultado = resumoMetasPacienteSchema.safeParse(dados);
  if (!resultado.success || resultado.data.data !== dataEsperada) {
    return null;
  }
  // Concluídas acima do total é dado inconsistente: não mostra.
  if (resultado.data.concluidas > resultado.data.total) return null;
  return resultado.data;
}
