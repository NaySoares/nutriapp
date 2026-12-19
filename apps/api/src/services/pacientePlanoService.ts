import {
  montarListaCompras,
  proximaRefeicaoDoDia,
  type PacienteInicioResponse,
  type PacienteListaComprasMarcacaoResponse,
  type PacienteListaComprasResponse,
  type PacientePlanoDetalheResponse,
  type PacientePlanoResponse,
  type PlanoPacienteAppResumo,
} from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type {
  PlanoPacienteInterno,
  PacientePlanoRepository,
} from "../repositories/pacientePlanoRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import { getCurrentDateTimeInTimezone } from "../utils/date.js";

/**
 * Início e plano alimentar do paciente no aplicativo (pacote 4 — ver
 * docs/decisoes.md).
 *
 * O paciente é sempre o da sessão (conta vinculada): nenhum método
 * recebe pacienteId de fora, então não há como pedir o plano de outra
 * pessoa. Atendimento pausado NÃO bloqueia nada daqui — plano, resumo
 * e lista continuam (decisão de 2026-12-19; o guard de permissão é só
 * para marcar consulta nova e enviar mensagem nova). Encerrado e
 * pendências do primeiro acesso já são barrados pelo guard de sessão
 * antes de chegar aqui.
 *
 * "Hoje" e a hora local seguem o fuso das Configurações da
 * nutricionista vinculada, mesmo padrão do restante do sistema.
 */

export type PacientePlanoResult<T> =
  | { success: true; data: T }
  | { success: false; reason: "UNAUTHORIZED" | "NOT_FOUND" };

type Dependencies = {
  contasPaciente: Pick<ContaPacienteRepository, "findSessaoValidaById">;
  planosPaciente: PacientePlanoRepository;
  settings: Pick<SettingsRepository, "findSettings">;
};

function resumoDe(interno: PlanoPacienteInterno): PlanoPacienteAppResumo {
  const { plano } = interno;
  return {
    id: plano.id,
    nome: plano.nome,
    objetivo: plano.objetivo,
    atualizadoEm: plano.atualizadoEm,
    totalRefeicoes: plano.refeicoes.length,
  };
}

export function createPacientePlanoService({
  contasPaciente,
  planosPaciente,
  settings,
}: Dependencies) {
  /** Conta da sessão ou null (sessão inválida/revogada). */
  async function contaDaSessao(sessionId: string) {
    const sessao = await contasPaciente.findSessaoValidaById(sessionId);
    return sessao?.contaPaciente ?? null;
  }

  return {
    /** Resumo do dia: plano atual, refeições de hoje e próxima consulta. */
    async inicio(
      sessionId: string,
      agora: Date = new Date(),
    ): Promise<PacientePlanoResult<PacienteInicioResponse>> {
      const conta = await contaDaSessao(sessionId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      const pacienteId = conta.paciente.id;
      const config = await settings.findSettings(
        conta.paciente.nutricionistaId,
      );
      const { date, time } = getCurrentDateTimeInTimezone(
        config?.timezone ?? "America/Sao_Paulo",
        agora,
      );
      const [planos, proximaConsulta] = await Promise.all([
        planosPaciente.listPlanosDoPaciente(pacienteId),
        planosPaciente.findProximaConsulta(pacienteId, date, time),
      ]);
      const atual = planos[0] ?? null;
      const refeicoesHoje = (atual?.plano.refeicoes ?? []).map(
        (refeicao) => ({
          id: refeicao.id,
          nome: refeicao.nome,
          categoria: refeicao.categoria,
          horario: refeicao.horario,
        }),
      );
      return {
        success: true,
        data: {
          data: date,
          horaLocal: time,
          planoAtual: atual ? resumoDe(atual) : null,
          refeicoesHoje,
          proximaRefeicao: proximaRefeicaoDoDia(refeicoesHoje, time),
          proximaConsulta,
        },
      };
    },

    /** Plano atual completo + anteriores resumidos. */
    async plano(
      sessionId: string,
    ): Promise<PacientePlanoResult<PacientePlanoResponse>> {
      const conta = await contaDaSessao(sessionId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      const planos = await planosPaciente.listPlanosDoPaciente(
        conta.paciente.id,
      );
      return {
        success: true,
        data: {
          plano: planos[0]?.plano ?? null,
          anteriores: planos.slice(1).map(resumoDe),
        },
      };
    },

    /** Um plano do próprio paciente (anterior em leitura, ou o atual). */
    async planoDetalhe(
      sessionId: string,
      planoId: string,
    ): Promise<PacientePlanoResult<PacientePlanoDetalheResponse>> {
      const conta = await contaDaSessao(sessionId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      const interno = await planosPaciente.findPlanoDoPaciente(
        conta.paciente.id,
        planoId,
      );
      if (!interno) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: { plano: interno.plano } };
    },

    /** Lista de compras derivada do plano atual, com as marcações dele. */
    async listaCompras(
      sessionId: string,
    ): Promise<PacientePlanoResult<PacienteListaComprasResponse>> {
      const conta = await contaDaSessao(sessionId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      const pacienteId = conta.paciente.id;
      const planos = await planosPaciente.listPlanosDoPaciente(pacienteId);
      const atual = planos[0] ?? null;
      if (!atual) {
        return {
          success: true,
          data: { planoId: null, planoNome: null, itens: [], totalMarcados: 0 },
        };
      }
      const marcadas = await planosPaciente.listChavesMarcadas(
        pacienteId,
        atual.plano.id,
      );
      const itens = montarListaCompras(atual.refeicoesListaCompras, marcadas);
      return {
        success: true,
        data: {
          planoId: atual.plano.id,
          planoNome: atual.plano.nome,
          itens,
          // Só conta marcação que ainda existe na lista derivada:
          // marcação órfã de plano editado não infla o progresso.
          totalMarcados: itens.filter((item) => item.marcado).length,
        },
      };
    },

    /**
     * Marca/desmarca um item da lista do plano atual. Chave que não
     * existe na lista derivada (plano mudou, chave inventada) é 404 —
     * não grava marcação para alimento que não está no plano.
     */
    async marcarItemListaCompras(
      sessionId: string,
      input: { chave: string; marcado: boolean },
    ): Promise<PacientePlanoResult<PacienteListaComprasMarcacaoResponse>> {
      const conta = await contaDaSessao(sessionId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      const pacienteId = conta.paciente.id;
      const planos = await planosPaciente.listPlanosDoPaciente(pacienteId);
      const atual = planos[0] ?? null;
      if (!atual) return { success: false, reason: "NOT_FOUND" };
      const itens = montarListaCompras(atual.refeicoesListaCompras);
      if (!itens.some((item) => item.chave === input.chave)) {
        return { success: false, reason: "NOT_FOUND" };
      }
      await planosPaciente.definirMarcacao(
        pacienteId,
        atual.plano.id,
        input.chave,
        input.marcado,
      );
      const marcadas = await planosPaciente.listChavesMarcadas(
        pacienteId,
        atual.plano.id,
      );
      return {
        success: true,
        data: {
          chave: input.chave,
          marcado: input.marcado,
          totalMarcados: itens.filter((item) => marcadas.has(item.chave))
            .length,
        },
      };
    },

    /** Desmarca tudo na lista do plano atual. Sem plano, nada a limpar. */
    async limparListaCompras(
      sessionId: string,
    ): Promise<PacientePlanoResult<{ status: "ok" }>> {
      const conta = await contaDaSessao(sessionId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      const pacienteId = conta.paciente.id;
      const planos = await planosPaciente.listPlanosDoPaciente(pacienteId);
      const atual = planos[0] ?? null;
      if (atual) {
        await planosPaciente.limparMarcacoes(pacienteId, atual.plano.id);
      }
      return { success: true, data: { status: "ok" } };
    },
  };
}

export type PacientePlanoService = ReturnType<typeof createPacientePlanoService>;
