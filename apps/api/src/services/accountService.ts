import argon2 from "argon2";
import type { AccountDeletedEmail } from "../email.js";
import type { ContaRepository } from "../repositories/contaRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { SubscriptionRepository } from "../repositories/subscriptionRepository.js";
import type { AsaasGateway } from "./asaasGateway.js";
import type { AuditRecorder } from "./auditService.js";
import { tokenHash } from "./authService.js";
import {
  assinaturaVigente,
  estadoAssinaturaAoDeletar,
  estadoAssinaturaAoReiniciar,
  estadoAssinaturaAoRestaurar,
  somenteLeituraRestaurada,
} from "./contaEstadoAssinatura.js";
import type { LogoStorage } from "./profileService.js";
import { prazoRestauracaoVencido } from "./retencaoService.js";

/**
 * Deletar/restaurar a própria conta (ver docs/decisoes.md).
 *
 * Deletar é soft-delete: marca `deletadoEm` sem apagar dados, revoga
 * todas as sessões, bloqueia o login (resposta genérica) e cancela a
 * renovação da assinatura no gateway, sem reembolso. Exige a senha
 * atual + confirmação explícita: sessão aberta num computador
 * desbloqueado não é prova de identidade.
 *
 * Desenho da falha do gateway: se o Asaas está configurado e o
 * cancelamento da renovação falha, a exclusão NÃO acontece e o
 * usuário tenta de novo — deletar a conta com a cobrança ainda ativa
 * geraria cobrança de quem já saiu. Sem gateway configurado (ou sem
 * assinatura no gateway), só o registro local é feito
 * (`cancelAtPeriodEnd`), com aviso no log e na auditoria.
 *
 * Restaurar/começar do zero só depois de provar a posse do e-mail
 * pelo link enviado no cadastro com o mesmo endereço (a resposta do
 * cadastro continua genérica — sem enumeração). Restaurar exige
 * senha nova e mantém os dados; começar do zero limpa os dados de
 * forma irreversível (detalhe no repositório). Nenhum dos dois cria
 * sessão nem novo teste gratuito: sem assinatura vigente, a conta
 * restaurada fica somente-leitura até assinar (decisão de
 * 2026-12-15, só este estado — sem imposição geral).
 */

export type AccountServiceResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      reason:
        | "UNAUTHORIZED"
        | "SENHA_INCORRETA"
        | "TOKEN_INVALIDO"
        | "INVALID_INPUT"
        | "GATEWAY_ERRO";
      mensagem?: string;
    };

type AccountServiceDependencies = {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
  subscriptions: SubscriptionRepository;
  conta: ContaRepository;
  gateway: AsaasGateway;
  audit?: AuditRecorder;
  /** Logo no S3 (começar do zero apaga o objeto, best-effort). */
  storage?: Pick<LogoStorage, "remove">;
  /** E-mail de encerramento injetável (testes usam fake). */
  sendAccountDeletedEmail?: (email: AccountDeletedEmail) => Promise<void>;
};

export function createAccountService({
  sessions,
  nutritionists,
  subscriptions,
  conta,
  gateway,
  audit,
  storage,
  sendAccountDeletedEmail,
}: AccountServiceDependencies) {
  /**
   * Encerramento da conta (soft-delete) compartilhado: o próprio
   * usuário deletando (senha + EXCLUIR) e o admin confirmando um
   * pedido LGPD de exclusão executam exatamente o mesmo caminho —
   * cancela a renovação no gateway antes, marca `deletadoEm`,
   * revoga sessões e audita. `origem` só muda o texto da auditoria
   * e quem manda o e-mail de encerramento (no pedido LGPD é o
   * e-mail de resposta do pedido, então aqui não se envia outro).
   */
  async function encerrarConta(
    row: { id: string; nome: string; email: string },
    origem: "usuario" | "pedido_lgpd",
  ): Promise<AccountServiceResult<{ status: "ok" }>> {
    const nutricionistaId = row.id;
    const assinatura = await subscriptions.findByNutritionistId(
      nutricionistaId,
    );
    const estado = estadoAssinaturaAoDeletar(assinatura);

    // Cancela a renovação no gateway ANTES de deletar: se o Asaas
    // falhar, a conta continua ativa e nada é perdido — tenta de
    // novo. Sem gateway configurado, só o registro local.
    let gatewayCancelado = false;
    let gatewaySemConfiguracao = false;
    if (
      assinatura &&
      (assinatura.status === "ativa" ||
        assinatura.status === "inadimplente") &&
      assinatura.asaasSubscriptionId
    ) {
      if (gateway.configured) {
        try {
          await gateway.cancelSubscription({
            subscriptionId: assinatura.asaasSubscriptionId,
          });
          gatewayCancelado = true;
        } catch (error) {
          console.error(
            "Falha ao cancelar a renovação no Asaas ao deletar a conta:",
            error,
          );
          await audit?.record({
            nutricionistaId,
            acao: "CONTA_DELECAO_FALHA",
            entidade: "nutricionista",
            entidadeId: nutricionistaId,
            sucesso: false,
            detalhes:
              "Gateway não cancelou a renovação; a conta não foi excluída",
          });
          return {
            success: false,
            reason: "GATEWAY_ERRO",
            mensagem:
              "Não foi possível cancelar a renovação da assinatura agora, então sua conta não foi excluída. Tente novamente em alguns minutos.",
          };
        }
      } else {
        gatewaySemConfiguracao = true;
        console.error(
          "Conta deletada com assinatura no gateway, mas sem ASAAS_API_KEY configurada: cancelamento registrado só localmente.",
        );
      }
    }

    await conta.deletarConta(nutricionistaId, estado);

    const detalhesAssinatura = !assinatura
      ? "sem assinatura"
      : assinatura.status === "vip"
        ? "VIP encerrado"
        : assinatura.status === "teste"
          ? "teste gratuito expira sozinho, sem prorrogação"
          : assinatura.status === "cancelada"
            ? "assinatura já cancelada"
            : gatewayCancelado
              ? "renovação cancelada no gateway, sem reembolso"
              : gatewaySemConfiguracao
                ? "renovação registrada como cancelada só localmente (gateway não configurado), sem reembolso"
                : "renovação cancelada localmente, sem reembolso";
    await audit?.record({
      nutricionistaId,
      acao: "CONTA_DELETADA",
      entidade: "nutricionista",
      entidadeId: nutricionistaId,
      detalhes: `Conta deletada ${origem === "pedido_lgpd" ? "por pedido LGPD confirmado pelo admin" : "pelo usuário"} (soft-delete, dados mantidos); ${detalhesAssinatura}; sessões revogadas`,
    });
    if (estado && assinatura?.status !== "vip") {
      await audit?.record({
        nutricionistaId,
        acao: "ASSINATURA_CANCELADA",
        entidade: "nutricionista",
        entidadeId: nutricionistaId,
        detalhes: `Renovação cancelada pela exclusão da conta, sem reembolso${assinatura?.currentPeriodEnd ? `; período pago até ${assinatura.currentPeriodEnd.toISOString().slice(0, 10)}` : ""}`,
      });
    }

    if (origem === "usuario") {
      // E-mail de encerramento: best-effort — a conta já está
      // deletada e a falha fica só no log do servidor.
      try {
        await sendAccountDeletedEmail?.({
          to: row.email,
          nome: row.nome,
          periodoPagoAte:
            assinatura &&
            (assinatura.status === "ativa" ||
              assinatura.status === "inadimplente") &&
            assinatura.currentPeriodEnd &&
            assinatura.currentPeriodEnd > new Date()
              ? assinatura.currentPeriodEnd
              : null,
        });
      } catch (error) {
        console.error("Falha ao enviar o e-mail de encerramento da conta:", error);
      }
    }

    return { success: true, data: { status: "ok" } };
  }

  return {
    /**
     * Deleta a conta do dono da sessão. Administrador não deleta a
     * própria conta por aqui (trava do último admin e da gestão da
     * plataforma); em persona a rota já é recusada no controller.
     */
    async deletarConta(
      sessionId: string,
      input: { senhaAtual: string; confirmacao: "EXCLUIR" },
    ): Promise<AccountServiceResult<{ status: "ok" }>> {
      const nutricionistaId = await sessions.findSessionOwner(sessionId);
      if (!nutricionistaId) return { success: false, reason: "UNAUTHORIZED" };

      const row = await nutritionists.findWithSubscription(nutricionistaId);
      if (!row || row.deletadoEm) {
        return { success: false, reason: "UNAUTHORIZED" };
      }
      if (row.papel === "ADMINISTRADOR") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Conta de administrador não pode ser excluída por aqui. Fale com o suporte.",
        };
      }

      const credentials = await nutritionists.findSenhaHash(nutricionistaId);
      if (!credentials) return { success: false, reason: "UNAUTHORIZED" };
      const senhaConfere = await argon2.verify(
        credentials.senhaHash,
        input.senhaAtual,
      );
      if (!senhaConfere) {
        await audit?.record({
          nutricionistaId,
          acao: "CONTA_DELECAO_FALHA",
          entidade: "nutricionista",
          entidadeId: nutricionistaId,
          sucesso: false,
          detalhes: "Senha atual incorreta na tentativa de deletar a conta",
        });
        return { success: false, reason: "SENHA_INCORRETA" };
      }

      return encerrarConta(row, "usuario");
    },

    /**
     * Exclusão confirmada pelo admin num pedido LGPD: mesmo
     * soft-delete do deletarConta, sem senha (quem pediu foi o dono
     * logado e quem confirma é o admin avaliando o pedido) e sem o
     * e-mail de encerramento padrão — a resposta ao pedido é o
     * e-mail que o usuário recebe. Conta de administrador continua
     * fora (mesma trava do deletarConta) e conta já deletada é
     * sucesso idempotente (o pedido se cumpre).
     */
    async deletarContaPorPedidoLgpd(
      nutricionistaId: string,
    ): Promise<AccountServiceResult<{ status: "ok" }>> {
      const row = await nutritionists.findWithSubscription(nutricionistaId);
      if (!row) return { success: false, reason: "UNAUTHORIZED" };
      if (row.deletadoEm) return { success: true, data: { status: "ok" } };
      if (row.papel === "ADMINISTRADOR") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Conta de administrador não pode ser excluída por pedido LGPD. Fale com o suporte.",
        };
      }
      return encerrarConta(row, "pedido_lgpd");
    },

    /**
     * Consulta do link de restauração: o token prova a posse do
     * e-mail, então só aqui a conta encerrada é revelada. Não consome
     * o token — quem consome é a confirmação da escolha.
     */
    async consultarRestauracao(token: string): Promise<
      AccountServiceResult<{
        nome: string;
        email: string;
        deletadoEm: string;
        assinatura: {
          status:
            | "sem_plano"
            | "ativa"
            | "inadimplente"
            | "cancelada"
            | "teste"
            | "vip";
          periodoPagoAte: string | null;
          testeAte: string | null;
        };
        somenteLeituraAposRestaurar: boolean;
      }>
    > {
      const restauracao = await conta.findValidRestauracao(tokenHash(token));
      if (!restauracao) return { success: false, reason: "TOKEN_INVALIDO" };
      const row = await nutritionists.findWithSubscription(
        restauracao.nutricionistaId,
      );
      // Retenção (2026-12-18): passado 1 ano da exclusão a conta é
      // apagada de verdade e a restauração não é mais oferecida —
      // vale mesmo se a rotina diária ainda não rodou, e a lápide
      // anonimizada nunca é restaurável.
      if (
        !row ||
        !row.deletadoEm ||
        row.apagadoDefinitivamenteEm ||
        prazoRestauracaoVencido(row.deletadoEm, new Date())
      ) {
        return { success: false, reason: "TOKEN_INVALIDO" };
      }
      const assinatura = await subscriptions.findByNutritionistId(row.id);
      const agora = new Date();
      const periodoPagoVigente =
        assinatura !== null &&
        assinatura.currentPeriodEnd !== null &&
        assinatura.currentPeriodEnd > agora &&
        (assinatura.status === "ativa" ||
          assinatura.status === "inadimplente" ||
          (assinatura.status === "cancelada" &&
            assinatura.cancelAtPeriodEnd));
      const testeVigente =
        assinatura?.status === "teste" &&
        assinatura.trialFimEm !== null &&
        assinatura.trialFimEm > agora;
      return {
        success: true,
        data: {
          nome: row.nome,
          email: row.email,
          deletadoEm: row.deletadoEm.toISOString(),
          assinatura: {
            status: assinatura?.status ?? "sem_plano",
            periodoPagoAte: periodoPagoVigente
              ? (assinatura?.currentPeriodEnd?.toISOString() ?? null)
              : null,
            testeAte: testeVigente
              ? (assinatura?.trialFimEm?.toISOString() ?? null)
              : null,
          },
          somenteLeituraAposRestaurar: !assinaturaVigente(assinatura, agora),
        },
      };
    },

    /**
     * Confirma a escolha do link de restauração, consumindo o token:
     * restaurar como estava (senha nova obrigatória, dados mantidos)
     * ou começar do zero (limpeza irreversível + nome/senha novos).
     * Sem sessão nova e sem novo teste gratuito; sem assinatura
     * vigente, a conta volta somente-leitura até assinar.
     */
    async confirmarRestauracao(
      input:
        | { token: string; acao: "restaurar"; novaSenha: string }
        | {
            token: string;
            acao: "comecar_do_zero";
            nome: string;
            novaSenha: string;
            confirmacao: "APAGAR_TUDO";
          },
    ): Promise<
      AccountServiceResult<{ status: "ok"; acao: typeof input.acao }>
    > {
      const hash = tokenHash(input.token);
      const restauracao = await conta.findValidRestauracao(hash);
      if (!restauracao) return { success: false, reason: "TOKEN_INVALIDO" };
      const row = await nutritionists.findWithSubscription(
        restauracao.nutricionistaId,
      );
      // Retenção (2026-12-18): passado 1 ano da exclusão a conta é
      // apagada de verdade e a restauração não é mais oferecida —
      // vale mesmo se a rotina diária ainda não rodou, e a lápide
      // anonimizada nunca é restaurável.
      if (
        !row ||
        !row.deletadoEm ||
        row.apagadoDefinitivamenteEm ||
        prazoRestauracaoVencido(row.deletadoEm, new Date())
      ) {
        return { success: false, reason: "TOKEN_INVALIDO" };
      }
      if (
        (await conta.claimRestauracao(restauracao.id, hash, new Date())) !== 1
      ) {
        return { success: false, reason: "TOKEN_INVALIDO" };
      }

      const assinatura = await subscriptions.findByNutritionistId(row.id);
      const senhaHash = await argon2.hash(input.novaSenha, {
        type: argon2.argon2id,
      });

      if (input.acao === "restaurar") {
        const estado = estadoAssinaturaAoRestaurar(assinatura);
        await conta.restaurarConta(row.id, senhaHash, estado);
        const somenteLeitura = somenteLeituraRestaurada(
          new Date(),
          assinatura
            ? { ...assinatura, status: estado?.status ?? assinatura.status }
            : null,
        );
        await audit?.record({
          nutricionistaId: row.id,
          acao: "CONTA_RESTAURADA",
          entidade: "nutricionista",
          entidadeId: row.id,
          detalhes: somenteLeitura
            ? "Conta restaurada como estava, com senha nova; sem assinatura vigente e sem novo teste gratuito — somente-leitura até assinar"
            : "Conta restaurada como estava, com senha nova; assinatura vigente até o fim do período, sem renovação",
        });
        return { success: true, data: { status: "ok", acao: "restaurar" } };
      }

      const estado = estadoAssinaturaAoReiniciar(assinatura);
      const { logoPathAnterior } = await conta.reiniciarConta(
        row.id,
        { nome: input.nome, senhaHash },
        estado,
      );
      if (logoPathAnterior && storage) {
        // Best-effort: a coluna já foi limpa na transação.
        try {
          await storage.remove(logoPathAnterior);
        } catch {
          // Objeto órfão no bucket não desfaz a limpeza.
        }
      }
      await audit?.record({
        nutricionistaId: row.id,
        acao: "CONTA_REINICIADA",
        entidade: "nutricionista",
        entidadeId: row.id,
        detalhes:
          "Conta reiniciada do zero pelo usuário: dados do consultório apagados; auditoria, consentimentos e histórico de cobranças mantidos; catálogo compartilhado sem dono; sem novo teste gratuito — somente-leitura até assinar",
      });
      return {
        success: true,
        data: { status: "ok", acao: "comecar_do_zero" },
      };
    },
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
