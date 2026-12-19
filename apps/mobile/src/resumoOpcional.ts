import {
  resumoDiarioPacienteSchema,
  resumoMetasPacienteSchema,
  type DiarioDiaResponse,
  type MetasPacienteResponse,
  type ResumoDiarioPaciente,
  type ResumoMetasPaciente,
} from "@salgaapp/shared";

/**
 * Resumo do dia ligado ao diário (pacote 5) e às metas (pacote 6)
 * reais, na integração dos pacotes 4–6 (diário → metas → início).
 *
 * O início lê os endpoints que já existem — `GET /paciente/diario`
 * e `GET /paciente/metas` — e adapta as respostas para os contratos
 * mínimos do shared. A leitura continua resiliente: falha de rede,
 * resposta fora do contrato ou de outro dia viram "indisponível"
 * (null) — nunca zero nem progresso inventado, e o cartão convida
 * para as abas do diário e das metas do mesmo jeito.
 *
 * Calorias e proteína das metas do plano continuam com o valor
 * anotado manualmente pelo paciente (decisão do pacote 6): o total
 * do diário ainda não alimenta essas metas — a troca da fonte fica
 * para quando for decidida, sem mudar conjunto nem histórico.
 */

export const CAMINHO_RESUMO_DIARIO = "/paciente/diario";
export const CAMINHO_RESUMO_METAS = "/paciente/metas";

/** Adapta o dia do diário; outro dia ou formato errado = indisponível. */
export function adaptarResumoDiario(
  dia: DiarioDiaResponse,
  dataEsperada: string,
): ResumoDiarioPaciente | null {
  if (dia.data !== dataEsperada) return null;
  const resultado = resumoDiarioPacienteSchema.safeParse({
    data: dia.data,
    refeicoesRegistradas: dia.registros.length,
  });
  return resultado.success ? resultado.data : null;
}

/** Adapta as metas do dia; outro dia ou dado inconsistente = indisponível. */
export function adaptarResumoMetas(
  resposta: MetasPacienteResponse,
  dataEsperada: string,
): ResumoMetasPaciente | null {
  if (resposta.dataReferencia !== dataEsperada) return null;
  const resultado = resumoMetasPacienteSchema.safeParse({
    data: resposta.dataReferencia,
    total: resposta.resumo.total,
    concluidas: resposta.resumo.alcancadas,
    itens: resposta.metas.map((meta) => ({
      titulo: meta.titulo,
      // Mesma regra do resumo da API: alcançada ou consulta mantida.
      concluida:
        meta.progresso.estado === "alcancada" ||
        meta.progresso.estado === "consulta_mantida",
    })),
  });
  if (!resultado.success) return null;
  // Concluídas acima do total é dado inconsistente: não mostra.
  if (resultado.data.concluidas > resultado.data.total) return null;
  return resultado.data;
}
