import { randomBytes, randomUUID } from "node:crypto";
import argon2 from "argon2";
import type { RetencaoRepository } from "../repositories/retencaoRepository.js";
import type { LogoStorage } from "./profileService.js";

/**
 * Retenção de dados (decisão do usuário em 2026-12-18, ver
 * docs/decisoes.md):
 *
 * - Conta deletada (soft-delete) é restaurável por 1 ANO. Passado o
 *   ano, a rotina apaga de verdade os dados pessoais/clínicos e
 *   anonimiza a conta (lápide), liberando o e-mail original para um
 *   cadastro novo. Isto substitui o "exclusão permanente descartada
 *   por enquanto" de 2026-12-15.
 * - Registros financeiros (assinatura/cobranças) e de auditoria/
 *   consentimento, já anonimizados, ficam por 5 ANOS contados do
 *   apagamento definitivo; depois a lápide inteira sai.
 * - Logs de acesso ficam por 6 MESES: sessões revogadas/expiradas e
 *   os registros de auditoria de acesso (lista abaixo), de qualquer
 *   conta, ativa ou não.
 * - Arquivos do bucket privado (exames/documentos e fotos do diário
 *   dos pacientes, mais a logo): ao apagar os pacientes — aqui ou no
 *   começar do zero — as chaves entram na fila
 *   `arquivos_pendentes_exclusao` na mesma transação, e esta rotina
 *   drena a fila removendo os objetos, com nova tentativa na
 *   próxima passada se o bucket falhar. Objeto órfão sem registro
 *   nunca sobra (ver repositories/arquivosPendentes.ts).
 * - Marcadores de e-mail de assinatura (`emails_assinatura`) são
 *   apagados junto da anonimização, nunca antes (duplicaria e-mail
 *   de evento já avisado) nem depois (guardaria a chave do evento
 *   além do prazo).
 *
 * A rotina é idempotente (rodar de novo não muda nada nem erra) e
 * trata cada conta isolada: a falha numa não derruba as outras, e a
 * próxima passada tenta de novo. O registro (log) leva só contagens
 * e ids internos — nunca e-mail, nome ou CPF.
 */

export const RETENCAO_CONTA_DELETADA_ANOS = 1;
export const RETENCAO_FINANCEIRO_AUDITORIA_ANOS = 5;
export const RETENCAO_LOGS_ACESSO_MESES = 6;

/**
 * Ações de auditoria que contam como log de acesso (entrada/saída e
 * eventos de sessão). As demais ações (paciente criado, assinatura
 * cancelada, conta deletada etc.) são trilha de auditoria e seguem o
 * prazo de 5 anos, anonimizadas junto com a conta.
 */
export const ACOES_AUDITORIA_ACESSO = [
  "LOGIN_SUCESSO",
  "LOGIN_FALHA",
  "LOGOUT",
  "REFRESH_TOKEN_REUTILIZADO",
  "SESSOES_ENCERRADAS",
  "PERSONA_INICIADA",
  "PERSONA_ENCERRADA",
] as const;

/**
 * Subtrai anos/meses de calendário em UTC, com o dia limitado ao
 * último dia do mês de destino (29/02 menos 1 ano vira 28/02, não
 * 01/03). Função pura: os prazos são testáveis sem banco.
 */
function subtrairCalendario(
  data: Date,
  anos: number,
  meses: number,
): Date {
  const resultado = new Date(data.getTime());
  const diaOriginal = resultado.getUTCDate();
  resultado.setUTCDate(1);
  resultado.setUTCFullYear(resultado.getUTCFullYear() - anos);
  resultado.setUTCMonth(resultado.getUTCMonth() - meses);
  const ultimoDiaDoMes = new Date(
    Date.UTC(resultado.getUTCFullYear(), resultado.getUTCMonth() + 1, 0),
  ).getUTCDate();
  resultado.setUTCDate(Math.min(diaOriginal, ultimoDiaDoMes));
  return resultado;
}

/**
 * Limites da retenção para um instante `agora`: um registro vence
 * quando a idade dele alcança o prazo (`data <= limite`). Conta
 * deletada exatamente há 1 ano já é apagada; um dia antes, não.
 */
export function limitesRetencao(agora: Date): {
  /** `deletadoEm` até aqui: apagar de verdade. */
  contaDeletada: Date;
  /** `apagadoDefinitivamenteEm` até aqui: remover a lápide. */
  lapide: Date;
  /** Sessão revogada/expirada ou auditoria de acesso até aqui: apagar. */
  logsAcesso: Date;
} {
  return {
    contaDeletada: subtrairCalendario(agora, RETENCAO_CONTA_DELETADA_ANOS, 0),
    lapide: subtrairCalendario(
      agora,
      RETENCAO_FINANCEIRO_AUDITORIA_ANOS,
      0,
    ),
    logsAcesso: subtrairCalendario(agora, 0, RETENCAO_LOGS_ACESSO_MESES),
  };
}

/** A conta deletada em `deletadoEm` já passou do ano de restauração? */
export function prazoRestauracaoVencido(
  deletadoEm: Date,
  agora: Date,
): boolean {
  return deletadoEm <= limitesRetencao(agora).contaDeletada;
}

export type RetencaoResumo = {
  contasApagadas: number;
  contasComFalha: number;
  lapidesRemovidas: number;
  lapidesComFalha: number;
  sessoesRemovidas: number;
  auditoriasAcessoRemovidas: number;
  arquivosRemovidos: number;
  arquivosComFalha: number;
};

/** Teto de objetos removidos do bucket por passada diária. */
export const RETENCAO_ARQUIVOS_POR_PASSADA = 500;

export type RetencaoLogger = {
  info: (obj: Record<string, unknown>, msg?: string) => void;
  error: (obj: Record<string, unknown>, msg?: string) => void;
};

const defaultLogger: RetencaoLogger = {
  info: (obj, msg) =>
    console.info(JSON.stringify({ level: "info", ...obj, msg })),
  error: (obj, msg) =>
    console.error(JSON.stringify({ level: "error", ...obj, msg })),
};

type RetencaoServiceDependencies = {
  retencao: RetencaoRepository;
  /**
   * Remoção de objetos por origem/bucket: "logo" sai do bucket de
   * logos (`S3_BUCKET`) e "paciente" (exames e fotos) do bucket de
   * arquivos de paciente (`S3_BUCKET_PACIENTES`). `remove` precisa
   * LANÇAR em falha: é o que mantém a linha na fila para a próxima
   * passada tentar de novo. Sem o storage da origem, aquela linha
   * não drena e fica registrada como pendente — nunca é apagada da
   * fila sem o objeto ter saído do bucket certo.
   */
  storages?: {
    logo?: Pick<LogoStorage, "remove">;
    paciente?: Pick<LogoStorage, "remove">;
  };
  logger?: RetencaoLogger;
};

export function createRetencaoService({
  retencao,
  storages,
  logger = defaultLogger,
}: RetencaoServiceDependencies) {
  return {
    /**
     * Uma passada completa da retenção. Nunca lança: cada conta é
     * isolada e a limpeza de logs tem o próprio try — o agendador só
     * registra o resumo. `agora` é injetável para teste.
     */
    async executarRetencao(agora = new Date()): Promise<RetencaoResumo> {
      const limites = limitesRetencao(agora);
      const resumo: RetencaoResumo = {
        contasApagadas: 0,
        contasComFalha: 0,
        lapidesRemovidas: 0,
        lapidesComFalha: 0,
        sessoesRemovidas: 0,
        auditoriasAcessoRemovidas: 0,
        arquivosRemovidos: 0,
        arquivosComFalha: 0,
      };

      // 1) Contas deletadas há mais de 1 ano: apagar de verdade.
      const contas = await retencao.listarContasParaApagar(
        limites.contaDeletada,
      );
      for (const conta of contas) {
        try {
          // Placeholder único e não-reversível: uuid aleatório, sem
          // relação com o id da conta nem com o e-mail original. O
          // domínio `.invalid` nunca recebe e-mail.
          const emailPlaceholder = `conta-apagada+${randomUUID()}@apagado.invalid`;
          // Senha inutilizável: hash argon2 de um segredo aleatório
          // que ninguém conhece (login na lápide é impossível, e o
          // formato continua válido para o argon2.verify).
          const senhaHashInutilizavel = await argon2.hash(
            randomBytes(32).toString("base64url"),
            { type: argon2.argon2id },
          );
          const resultado = await retencao.apagarContaDefinitivamente(
            conta.id,
            { agora, emailPlaceholder, senhaHashInutilizavel },
          );
          if (!resultado) continue; // já tratada/restaurada: idempotência
          resumo.contasApagadas += 1;
          // Os arquivos da conta já entraram na fila na transação;
          // a drenagem abaixo (passo 4) remove os objetos ainda
          // nesta passada.
        } catch (error) {
          resumo.contasComFalha += 1;
          logger.error(
            {
              evento: "retencao_conta_falha",
              nutricionistaId: conta.id,
              err: {
                name: error instanceof Error ? error.name : "Error",
                message:
                  error instanceof Error ? error.message : String(error),
              },
            },
            "Falha ao apagar conta deletada há mais de 1 ano; tenta na próxima passada",
          );
        }
      }

      // 2) Lápides com mais de 5 anos: financeiro/auditoria e a
      // própria lápide saem de vez.
      const lapides = await retencao.listarLapidesParaRemover(limites.lapide);
      for (const lapide of lapides) {
        try {
          if (await retencao.removerLapide(lapide.id)) {
            resumo.lapidesRemovidas += 1;
          }
        } catch (error) {
          resumo.lapidesComFalha += 1;
          logger.error(
            {
              evento: "retencao_lapide_falha",
              nutricionistaId: lapide.id,
              err: {
                name: error instanceof Error ? error.name : "Error",
                message:
                  error instanceof Error ? error.message : String(error),
              },
            },
            "Falha ao remover lápide com mais de 5 anos; tenta na próxima passada",
          );
        }
      }

      // 3) Logs de acesso com mais de 6 meses (todas as contas).
      try {
        const logs = await retencao.apagarLogsDeAcesso(
          limites.logsAcesso,
          ACOES_AUDITORIA_ACESSO,
        );
        resumo.sessoesRemovidas = logs.sessoes;
        resumo.auditoriasAcessoRemovidas = logs.auditorias;
      } catch (error) {
        logger.error(
          {
            evento: "retencao_logs_falha",
            err: {
              name: error instanceof Error ? error.name : "Error",
              message: error instanceof Error ? error.message : String(error),
            },
          },
          "Falha ao apagar logs de acesso com mais de 6 meses; tenta na próxima passada",
        );
      }

      // 4) Fila de exclusão de arquivos: remove cada objeto do
      // bucket da sua origem e só então tira a linha da fila.
      // Falha num arquivo não derruba os outros nem a passada — a
      // linha fica e a próxima passada tenta de novo. A chave nunca
      // vai para log (carrega o id do paciente no caminho); só o id
      // da fila e a origem.
      try {
        const pendentes = await retencao.listarArquivosPendentes(
          RETENCAO_ARQUIVOS_POR_PASSADA,
        );
        for (const pendente of pendentes) {
          const storage =
            pendente.origem === "logo"
              ? storages?.logo
              : pendente.origem === "paciente"
                ? storages?.paciente
                : undefined;
          if (!storage) {
            resumo.arquivosComFalha += 1;
            logger.error(
              {
                evento: "retencao_arquivo_sem_storage",
                arquivoPendenteId: pendente.id,
                origem: pendente.origem,
              },
              "Arquivo pendente de exclusão sem storage da origem; fica na fila",
            );
            continue;
          }
          try {
            await storage.remove(pendente.chave);
            await retencao.removerArquivoPendente(pendente.id);
            resumo.arquivosRemovidos += 1;
          } catch (error) {
            resumo.arquivosComFalha += 1;
            logger.error(
              {
                evento: "retencao_arquivo_falha",
                arquivoPendenteId: pendente.id,
                origem: pendente.origem,
                err: {
                  name: error instanceof Error ? error.name : "Error",
                  message:
                    error instanceof Error ? error.message : String(error),
                },
              },
              "Falha ao remover arquivo pendente do bucket; tenta na próxima passada",
            );
          }
        }
      } catch (error) {
        logger.error(
          {
            evento: "retencao_arquivos_falha",
            err: {
              name: error instanceof Error ? error.name : "Error",
              message: error instanceof Error ? error.message : String(error),
            },
          },
          "Falha ao drenar a fila de exclusão de arquivos; tenta na próxima passada",
        );
      }

      logger.info(
        { evento: "retencao_executada", ...resumo },
        "Passada de retenção de dados concluída",
      );
      return resumo;
    },
  };
}

export type RetencaoService = ReturnType<typeof createRetencaoService>;
