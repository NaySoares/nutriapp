import type { ResumoAppPaciente } from "@salgaapp/shared";
import type { DiarioService } from "./diarioService.js";
import type { MensagemPacienteService } from "./mensagemPacienteService.js";
import type { MetaPacienteService } from "./metaPacienteService.js";
import type { SaudePacienteService } from "./saudePacienteService.js";

/**
 * Resumo rápido do aplicativo do paciente para o modal da listagem
 * (`GET /patients/:id/resumo-app`): compõe as mesmas leituras das
 * abas Diário, Metas, Saúde e Mensagens da ficha, sem duplicar
 * regra — cada serviço confere a posse do paciente (persona
 * inclusa) e qualquer recusa dele é a resposta daqui.
 *
 * Somente leitura: em especial, o resumo de mensagens não marca
 * nada como lido (abrir a caixa na aba é que marca) e nenhum texto
 * de mensagem, observação ou sintoma atravessa esta resposta — só
 * contagens, datas e o último peso.
 *
 * "Hoje" é a data de referência das metas (fuso das Configurações
 * da nutricionista), a mesma que a aba Diário usa ao abrir.
 */

export type ResumoAppResult =
  | { success: true; data: ResumoAppPaciente }
  | {
      success: false;
      reason: string;
      mensagem?: string;
    };

type Dependencies = {
  diario: Pick<DiarioService, "diaNaFicha" | "ultimaDataNaFicha">;
  metas: Pick<MetaPacienteService, "getFicha">;
  saude: Pick<SaudePacienteService, "getFicha">;
  mensagens: Pick<MensagemPacienteService, "resumoNaFicha">;
};

export function createResumoAppPacienteService({
  diario,
  metas,
  saude,
  mensagens,
}: Dependencies) {
  return {
    async getResumo(
      sessionId: string,
      pacienteId: string,
      personaAlvoId?: string | null,
    ): Promise<ResumoAppResult> {
      const metasFicha = await metas.getFicha(
        sessionId,
        pacienteId,
        personaAlvoId,
      );
      if (!metasFicha.success) return metasFicha;
      const dataReferencia = metasFicha.data.dataReferencia;

      const [dia, ultimaDataDiario, saudeFicha, mensagensResumo] =
        await Promise.all([
          diario.diaNaFicha(
            sessionId,
            pacienteId,
            dataReferencia,
            personaAlvoId,
          ),
          diario.ultimaDataNaFicha(sessionId, pacienteId, personaAlvoId),
          saude.getFicha(sessionId, pacienteId, personaAlvoId),
          mensagens.resumoNaFicha(sessionId, pacienteId, personaAlvoId),
        ]);
      if (!dia.success) return dia;
      if (!ultimaDataDiario.success) return ultimaDataDiario;
      if (!saudeFicha.success) return saudeFicha;
      if (!mensagensResumo.success) return mensagensResumo;

      const conjunto = metasFicha.data.metas;
      return {
        success: true,
        data: {
          dataReferencia,
          diario: {
            registrosHoje: dia.data.registros.length,
            energiaKcalHoje: dia.data.totais.energiaKcal,
            ultimaData: ultimaDataDiario.data,
          },
          metas: {
            total: conjunto.length,
            alcancadas: conjunto.filter(
              (meta) =>
                meta.progresso.estado === "alcancada" ||
                meta.progresso.estado === "consulta_mantida",
            ).length,
            emAndamento: conjunto.filter(
              (meta) => meta.progresso.estado === "em_andamento",
            ).length,
          },
          saude: {
            ultimoPesoKg: saudeFicha.data.resumo.ultimoPesoKg,
            ultimaDataPeso: saudeFicha.data.resumo.ultimaData,
            // Registros chegam do mais recente para o mais antigo.
            ultimaAnotacaoData: saudeFicha.data.registros[0]?.data ?? null,
            totalDocumentos: saudeFicha.data.documentos.length,
          },
          mensagens: mensagensResumo.data,
        },
      };
    },
  };
}

export type ResumoAppPacienteService = ReturnType<
  typeof createResumoAppPacienteService
>;
