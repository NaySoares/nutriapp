import {
  TERMO_VERSAO_ATUAL,
  type AdminPedidoLgpd,
  type AvaliarPedidoLgpdInput,
  type ConsentimentoInput,
  type PedidoLgpd,
  type TipoPedidoLgpd,
} from "@salgaapp/shared";
import type {
  PedidoLgpdAdminEmail,
  PedidoLgpdRespostaEmail,
} from "../email.js";
import type { LgpdRepository } from "../repositories/lgpdRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AccountService } from "./accountService.js";
import type { AuditRecorder } from "./auditService.js";

/**
 * Consentimento LGPD e pedidos de direitos (ver docs/decisoes.md).
 *
 * Consentimento: modal obrigatório no primeiro login (e de novo a
 * cada versão nova do termo). Sem o aceite da versão vigente a API
 * recusa o uso (middleware/consentimento.ts) — só restam consentir
 * ou sair. O aceite grava versão, data/hora e IP em
 * `consentimentos` (tabela que já existia).
 *
 * Pedidos: exclusão/exportação abertos em Configurações > Termos e
 * direitos são registrados em `pedidos_lgpd` e avisados ao admin
 * por e-mail (suporte/encarregado). O admin avalia na aba Pedidos
 * LGPD: confirmar exclusão executa o soft-delete existente (sem
 * exclusão permanente automática), confirmar exportação gera os
 * dados e envia ao e-mail cadastrado; recusar exige motivo. A
 * resposta sempre vai ao e-mail cadastrado do usuário.
 */

export type LgpdServiceResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      reason:
        | "UNAUTHORIZED"
        | "INVALID_INPUT"
        | "NAO_ENCONTRADO"
        | "JA_AVALIADO"
        | "GATEWAY_ERRO"
        | "EMAIL_ERRO";
      mensagem?: string;
    };

type LgpdServiceDependencies = {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
  lgpd: LgpdRepository;
  /** Soft-delete existente, reusado na exclusão confirmada. */
  account: Pick<AccountService, "deletarContaPorPedidoLgpd">;
  audit?: AuditRecorder;
  sendPedidoAdminEmail?: (email: PedidoLgpdAdminEmail) => Promise<void>;
  sendPedidoRespostaEmail?: (
    email: PedidoLgpdRespostaEmail,
  ) => Promise<void>;
};

type PedidoRow = {
  id: string;
  tipo: TipoPedidoLgpd;
  status: "pendente" | "confirmado" | "recusado";
  criadoEm: Date;
  avaliadoEm: Date | null;
  avaliadoPorId?: string | null;
  observacaoAvaliacao?: string | null;
  nutricionista?: {
    id: string;
    nome: string;
    email: string;
    deletadoEm: Date | null;
  };
};

function toPedido(row: PedidoRow): PedidoLgpd {
  return {
    id: row.id,
    tipo: row.tipo,
    status: row.status,
    criadoEm: row.criadoEm.toISOString(),
    avaliadoEm: row.avaliadoEm?.toISOString() ?? null,
  };
}

function toAdminPedido(row: PedidoRow): AdminPedidoLgpd {
  return {
    ...toPedido(row),
    nutricionista: {
      id: row.nutricionista?.id ?? "",
      nome: row.nutricionista?.nome ?? "",
      email: row.nutricionista?.email ?? "",
      contaDeletada: row.nutricionista?.deletadoEm != null,
    },
    avaliadoPor: row.avaliadoPorId ?? null,
    observacaoAvaliacao: row.observacaoAvaliacao ?? null,
  };
}

export function createLgpdService({
  sessions,
  nutritionists,
  lgpd,
  account,
  audit,
  sendPedidoAdminEmail,
  sendPedidoRespostaEmail,
}: LgpdServiceDependencies) {
  async function donoDaSessao(sessionId: string) {
    const nutricionistaId = await sessions.findSessionOwner(sessionId);
    if (!nutricionistaId) return null;
    const row = await nutritionists.findWithSubscription(nutricionistaId);
    if (!row || row.deletadoEm) return null;
    return row;
  }

  return {
    /** Estado do termo para o dono da sessão (modal + aba). */
    async statusTermos(sessionId: string) {
      const row = await donoDaSessao(sessionId);
      if (!row) return null;
      const [vigente, ultimo] = await Promise.all([
        lgpd.findConsentimento(row.id, TERMO_VERSAO_ATUAL),
        lgpd.findUltimoConsentimento(row.id),
      ]);
      const aceite = vigente ?? ultimo;
      return {
        versaoAtual: TERMO_VERSAO_ATUAL,
        consentimentoPendente: vigente === null,
        aceite: aceite
          ? {
              versaoTermo: aceite.versaoTermo,
              aceitoEm: aceite.aceitoEm.toISOString(),
              ip: aceite.ip,
            }
          : null,
      };
    },

    /**
     * Registra o aceite da versão vigente. Idempotente: consentir de
     * novo na mesma versão devolve o aceite já registrado, sem linha
     * duplicada. Versão diferente da vigente é recusada (o termo
     * mudou com o modal aberto — a tela recarrega).
     */
    async consentir(
      sessionId: string,
      input: ConsentimentoInput,
      ip: string,
    ): Promise<
      LgpdServiceResult<{
        status: "ok";
        versaoTermo: string;
        aceitoEm: string;
      }>
    > {
      const row = await donoDaSessao(sessionId);
      if (!row) return { success: false, reason: "UNAUTHORIZED" };
      if (input.versaoTermo !== TERMO_VERSAO_ATUAL) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Os termos foram atualizados. Recarregue a página para ler e consentir com a versão atual.",
        };
      }
      const existente = await lgpd.findConsentimento(
        row.id,
        TERMO_VERSAO_ATUAL,
      );
      if (existente) {
        return {
          success: true,
          data: {
            status: "ok",
            versaoTermo: existente.versaoTermo,
            aceitoEm: existente.aceitoEm.toISOString(),
          },
        };
      }
      const criado = await lgpd.createConsentimento({
        nutricionistaId: row.id,
        versaoTermo: TERMO_VERSAO_ATUAL,
        aceitoEm: new Date(),
        ip: ip || "desconhecido",
      });
      await audit?.record({
        nutricionistaId: row.id,
        acao: "CONSENTIMENTO_ACEITO",
        entidade: "nutricionista",
        entidadeId: row.id,
        detalhes: `Termo versão ${TERMO_VERSAO_ATUAL} aceito`,
      });
      return {
        success: true,
        data: {
          status: "ok",
          versaoTermo: criado.versaoTermo,
          aceitoEm: criado.aceitoEm.toISOString(),
        },
      };
    },

    /** Pedidos do próprio usuário + e-mail de destino da resposta. */
    async meusPedidos(sessionId: string) {
      const row = await donoDaSessao(sessionId);
      if (!row) return null;
      const pedidos = await lgpd.listPedidosDoUsuario(row.id);
      return {
        pedidos: pedidos.map(toPedido),
        emailDestino: row.email,
      };
    },

    /**
     * Abre um pedido de exclusão/exportação: registra no banco e
     * avisa o admin por e-mail (best-effort — o registro é a fonte
     * da verdade e aparece na aba do admin mesmo se o e-mail
     * falhar). Pedido pendente do mesmo tipo não duplica: devolve o
     * que já está na fila. Conta de administrador não pede exclusão
     * por aqui (mesma trava do deletar conta).
     */
    async criarPedido(
      sessionId: string,
      tipo: TipoPedidoLgpd,
    ): Promise<
      LgpdServiceResult<{ pedido: PedidoLgpd; emailDestino: string }>
    > {
      const row = await donoDaSessao(sessionId);
      if (!row) return { success: false, reason: "UNAUTHORIZED" };
      if (tipo === "exclusao" && row.papel === "ADMINISTRADOR") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Conta de administrador não pode ser excluída por aqui. Fale com o suporte.",
        };
      }
      const pendente = await lgpd.findPedidoPendente(row.id, tipo);
      if (pendente) {
        return {
          success: true,
          data: { pedido: toPedido(pendente), emailDestino: row.email },
        };
      }
      const pedido = await lgpd.createPedido({
        nutricionistaId: row.id,
        tipo,
      });
      await audit?.record({
        nutricionistaId: row.id,
        acao: "PEDIDO_LGPD_CRIADO",
        entidade: "pedido_lgpd",
        entidadeId: pedido.id,
        detalhes: `Pedido de ${tipo === "exclusao" ? "exclusão da conta" : "resgate das informações"} aberto pelo usuário`,
      });
      try {
        await sendPedidoAdminEmail?.({
          nome: row.nome,
          email: row.email,
          tipo,
        });
      } catch (error) {
        console.error(
          "Falha ao avisar o admin do pedido LGPD (o pedido está registrado):",
          error,
        );
      }
      return {
        success: true,
        data: { pedido: toPedido(pedido), emailDestino: row.email },
      };
    },

    /** Fila de pedidos para o admin avaliar. */
    async listarPedidosAdmin(): Promise<{ pedidos: AdminPedidoLgpd[] }> {
      const pedidos = await lgpd.listPedidosAdmin();
      return { pedidos: pedidos.map(toAdminPedido) };
    },

    /**
     * Avaliação do admin. A execução vem ANTES de marcar o pedido:
     * se o gateway recusar o cancelamento da renovação (exclusão)
     * ou o e-mail com os dados falhar (exportação), o pedido
     * continua pendente para tentar de novo — nunca "confirmado"
     * sem ter acontecido. A marcação é condicional (só pendente),
     * então dois admins avaliando ao mesmo tempo não executam duas
     * vezes o registro; a exclusão em si é idempotente.
     */
    async avaliarPedido(
      adminSessionId: string,
      pedidoId: string,
      input: AvaliarPedidoLgpdInput,
    ): Promise<LgpdServiceResult<{ pedido: AdminPedidoLgpd }>> {
      const admin = await donoDaSessao(adminSessionId);
      if (!admin) return { success: false, reason: "UNAUTHORIZED" };

      const pedido = await lgpd.findPedido(pedidoId);
      if (!pedido) return { success: false, reason: "NAO_ENCONTRADO" };
      if (pedido.status !== "pendente") {
        return {
          success: false,
          reason: "JA_AVALIADO",
          mensagem: "Este pedido já foi avaliado.",
        };
      }

      const dono = pedido.nutricionista;
      let dadosExportados: Buffer | undefined;

      if (input.acao === "confirmar" && pedido.tipo === "exclusao") {
        const resultado = await account.deletarContaPorPedidoLgpd(dono.id);
        if (!resultado.success) {
          return {
            success: false,
            reason:
              resultado.reason === "GATEWAY_ERRO"
                ? "GATEWAY_ERRO"
                : "INVALID_INPUT",
            mensagem:
              resultado.mensagem ??
              "Não foi possível excluir a conta agora. O pedido continua pendente.",
          };
        }
      }

      if (input.acao === "confirmar" && pedido.tipo === "exportacao") {
        const dados = await lgpd.exportarDados(dono.id);
        dadosExportados = Buffer.from(
          JSON.stringify(dados, null, 2),
          "utf8",
        );
      }

      // Resposta ao e-mail cadastrado: na exportação confirmada ela
      // carrega os dados, então a falha aqui mantém o pedido
      // pendente. Na exclusão/recusa a conta já foi encerrada (ou
      // nada mudou) — a falha fica no log e o registro se conclui.
      try {
        await sendPedidoRespostaEmail?.({
          to: dono.email,
          nome: dono.nome,
          tipo: pedido.tipo,
          acao: input.acao,
          observacao: input.observacao ?? null,
          dadosExportados,
        });
      } catch (error) {
        console.error("Falha ao enviar a resposta do pedido LGPD:", error);
        if (dadosExportados) {
          return {
            success: false,
            reason: "EMAIL_ERRO",
            mensagem:
              "Não foi possível enviar os dados ao e-mail cadastrado agora. O pedido continua pendente — tente confirmar de novo.",
          };
        }
      }

      const avaliado = await lgpd.avaliarPedido(pedidoId, {
        status: input.acao === "confirmar" ? "confirmado" : "recusado",
        avaliadoEm: new Date(),
        avaliadoPorId: admin.id,
        observacaoAvaliacao: input.observacao?.trim() || null,
      });
      if (!avaliado) {
        return {
          success: false,
          reason: "JA_AVALIADO",
          mensagem: "Este pedido já foi avaliado.",
        };
      }

      await audit?.record({
        nutricionistaId: admin.id,
        acao: "PEDIDO_LGPD_AVALIADO",
        entidade: "pedido_lgpd",
        entidadeId: pedidoId,
        detalhes: `Pedido de ${pedido.tipo === "exclusao" ? "exclusão da conta" : "resgate das informações"} de ${dono.email} ${input.acao === "confirmar" ? "confirmado" : "recusado"} pelo admin`,
      });

      return { success: true, data: { pedido: toAdminPedido(avaliado) } };
    },
  };
}

export type LgpdService = ReturnType<typeof createLgpdService>;
