import {
  PLANOS_ASSINATURA,
  statusAssinaturaEfetivo,
  type AdminMetricasResponse,
  type AdminUsuario,
  type AdminUsuariosQuery,
  type AtualizarPapelInput,
  type BloquearUsuarioInput,
  type CancelarAssinaturaInput,
  type ConcederVipInput,
  type DesbloquearUsuarioInput,
  type RevogarVipInput,
  type SenhaPadraoUpdate,
  type StatusAssinatura,
} from "@salgaapp/shared";
import argon2 from "argon2";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  AdminUserRow,
  NutritionistRepository,
} from "../repositories/nutritionistRepository.js";
import type { SubscriptionRepository } from "../repositories/subscriptionRepository.js";
import type { SystemSettingsRepository } from "../repositories/systemSettingsRepository.js";
import type { AuditRecorder } from "./auditService.js";

export type AdminServiceResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      reason: "UNAUTHORIZED" | "NOT_FOUND" | "INVALID_INPUT";
      mensagem?: string;
    };

type AdminServiceDependencies = {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
  subscriptions: SubscriptionRepository;
  configuracoesSistema: SystemSettingsRepository;
  audit: AuditRecorder;
};

function planoPorId(planoId: string | null) {
  if (!planoId) return undefined;
  return PLANOS_ASSINATURA.find((plano) => plano.id === planoId);
}

function toAdminUsuario(row: AdminUserRow): AdminUsuario {
  const plano = planoPorId(row.assinatura?.planoId ?? null);
  return {
    id: row.id,
    nome: row.nome,
    email: row.email,
    crn: row.crn,
    papel: row.papel,
    criadoEm: row.criadoEm.toISOString(),
    planoId: plano ? plano.id : null,
    planoNome: plano ? plano.nome : null,
    statusPagamento: statusEfetivoDaLinha(row),
    bloqueado: row.bloqueadoEm !== null,
    bloqueioMotivo: row.bloqueioMotivo,
    cancelamentoMotivo: row.assinatura?.cancelamentoMotivo ?? null,
    deveTrocarSenha: row.deveTrocarSenhaEm !== null,
  };
}

/**
 * Status de pagamento efetivo de um usuário: um teste expirado conta
 * como `sem_plano` (ver `statusAssinaturaEfetivo` em shared); sem
 * assinatura, também `sem_plano`.
 */
function statusEfetivoDaLinha(
  row: AdminUserRow,
  agora = new Date(),
): StatusAssinatura {
  if (!row.assinatura) return "sem_plano";
  return statusAssinaturaEfetivo(
    row.assinatura.status,
    row.assinatura.trialFimEm,
    agora,
  );
}

function rotuloPapel(papel: "NUTRICIONISTA" | "ADMINISTRADOR"): string {
  return papel === "ADMINISTRADOR" ? "Administrador" : "Nutricionista";
}

/**
 * Agrega as métricas da área de admin a partir de todos os usuários com
 * assinatura. "Ativo" é quem tem assinatura ativa, VIP ou em teste
 * (teste expirado não conta); "novo no mês" usa o mês corrente em UTC;
 * cancelamentos recentes são os 5 com atualização mais recente.
 */
export function calcularMetricasAdmin(
  rows: AdminUserRow[],
  agora = new Date()
): AdminMetricasResponse["metricas"] {
  const inicioMes = new Date(
    Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1)
  );

  const porStatus = (
    ["sem_plano", "ativa", "inadimplente", "cancelada", "teste", "vip"] as const
  ).map((status) => ({
    status,
    total: rows.filter((row) => statusEfetivoDaLinha(row, agora) === status)
      .length,
  }));

  return {
    totalUsuarios: rows.length,
    usuariosAtivos: rows.filter((row) => {
      const status = statusEfetivoDaLinha(row, agora);
      return status === "ativa" || status === "teste" || status === "vip";
    }).length,
    novosNoMes: rows.filter((row) => row.criadoEm >= inicioMes).length,
    inadimplentes: {
      total: rows.filter((row) => row.assinatura?.status === "inadimplente")
        .length,
      usuarios: rows
        .filter((row) => row.assinatura?.status === "inadimplente")
        .map((row) => ({
          id: row.id,
          nome: row.nome,
          email: row.email,
          planoNome: planoPorId(row.assinatura?.planoId ?? null)?.nome ?? null,
          renovacaoEm: row.assinatura?.currentPeriodEnd
            ? row.assinatura.currentPeriodEnd.toISOString()
            : null,
        })),
    },
    porPlano: PLANOS_ASSINATURA.map((plano) => ({
      planoId: plano.id,
      planoNome: plano.nome,
      total: rows.filter((row) => row.assinatura?.planoId === plano.id).length,
    })),
    porStatus,
    canceladosRecentes: rows
      .filter((row) => row.assinatura?.status === "cancelada")
      .sort(
        (a, b) => b.atualizadoEm.getTime() - a.atualizadoEm.getTime()
      )
      .slice(0, 5)
      .map((row) => ({
        id: row.id,
        nome: row.nome,
        email: row.email,
        planoNome: planoPorId(row.assinatura?.planoId ?? null)?.nome ?? null,
        atualizadoEm: row.atualizadoEm.toISOString(),
      })),
  };
}

export function createAdminService({
  sessions,
  nutritionists,
  subscriptions,
  configuracoesSistema,
  audit,
}: AdminServiceDependencies) {
  return {
    async listUsers(
      sessionId: string,
      query: AdminUsuariosQuery
    ): Promise<
      AdminServiceResult<{
        usuarios: {
          items: AdminUsuario[];
          page: number;
          pageSize: number;
          total: number;
        };
      }>
    > {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const { page, pageSize, ...filters } = query;
      const [rows, total] = await Promise.all([
        nutritionists.listAllWithSubscription(
          filters,
          (page - 1) * pageSize,
          pageSize
        ),
        nutritionists.countAllWithSubscription(filters),
      ]);

      return {
        success: true,
        data: {
          usuarios: {
            items: rows.map(toAdminUsuario),
            page,
            pageSize,
            total,
          },
        },
      };
    },

    async updateRole(
      sessionId: string,
      targetId: string,
      input: AtualizarPapelInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const target = await nutritionists.findWithSubscription(targetId);
      if (!target) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode alterar o próprio papel.",
        };
      }
      if (target.papel === input.papel) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `Este usuário já é ${rotuloPapel(input.papel).toLowerCase()}.`,
        };
      }
      // Trava do último admin: remover o único administrador deixaria o
      // sistema sem ninguém para gerenciar usuários.
      if (
        target.papel === "ADMINISTRADOR" &&
        input.papel === "NUTRICIONISTA"
      ) {
        const admins = await nutritionists.countAdmins();
        if (admins <= 1) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              "Não é possível remover o último administrador do sistema.",
          };
        }
      }

      const updated = await nutritionists.updatePapel(targetId, input.papel);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "PAPEL_ALTERADO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `${target.nome}: ${rotuloPapel(target.papel)} → ${rotuloPapel(input.papel)}`,
      });

      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Cancelar assinatura (ver docs/decisoes.md): mudança de status no
    // sistema — a cobrança é demonstrativa e o Asaas não é tocado.
    // Independente do bloqueio: um usuário pode ter a assinatura
    // cancelada sem estar bloqueado, e vice-versa.
    async cancelarAssinatura(
      sessionId: string,
      targetId: string,
      input: CancelarAssinaturaInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const target = await nutritionists.findWithSubscription(targetId);
      if (!target) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode cancelar a própria assinatura.",
        };
      }
      if (!target.assinatura) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário não possui assinatura para cancelar.",
        };
      }
      if (target.assinatura.status === "cancelada") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "A assinatura deste usuário já está cancelada.",
        };
      }

      await subscriptions.cancelar(targetId, input.observacoes);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "ASSINATURA_CANCELADA",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Assinatura cancelada. Motivo: ${input.observacoes}`,
      });

      const updated = await nutritionists.findWithSubscription(targetId);
      if (!updated) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Conceder VIP (ver docs/decisoes.md): o usuário passa a ter acesso
    // como plano pago, sem cobrança e sem vínculo com o gateway. Não
    // toca no gateway e a sincronização nunca sobrescreve um VIP.
    // Independente do bloqueio; não pode ser aplicado a si mesmo.
    async concederVip(
      sessionId: string,
      targetId: string,
      input: ConcederVipInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const target = await nutritionists.findWithSubscription(targetId);
      if (!target) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode conceder VIP a si mesmo.",
        };
      }
      if (target.assinatura?.status === "vip") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário já tem assinatura VIP.",
        };
      }

      await subscriptions.concederVip(targetId);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "VIP_CONCEDIDO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Assinatura VIP concedida a ${target.nome}. Motivo: ${input.observacoes}`,
      });

      const updated = await nutritionists.findWithSubscription(targetId);
      if (!updated) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Revogar VIP (ver docs/decisoes.md): o acesso VIP termina e a
    // assinatura fica cancelada — o usuário pode assinar o plano pago
    // na aba Plano. Reusa o cancelamento do admin (mesmo status e
    // motivo guardado); não toca no gateway.
    async revogarVip(
      sessionId: string,
      targetId: string,
      input: RevogarVipInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const target = await nutritionists.findWithSubscription(targetId);
      if (!target) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode revogar o próprio VIP.",
        };
      }
      if (target.assinatura?.status !== "vip") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário não tem assinatura VIP para revogar.",
        };
      }

      await subscriptions.cancelar(targetId, input.observacoes);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "VIP_REVOGADO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Assinatura VIP revogada de ${target.nome}. Motivo: ${input.observacoes}`,
      });

      const updated = await nutritionists.findWithSubscription(targetId);
      if (!updated) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Bloquear usuário (ver docs/decisoes.md): o usuário não consegue
    // mais usar o sistema enquanto bloqueado. As sessões dele são
    // revogadas na hora, então uma sessão válida não sobrevive ao
    // bloqueio; o login e o GET /me recusam o acesso depois disso.
    // Independente do cancelamento de assinatura.
    async bloquearUsuario(
      sessionId: string,
      targetId: string,
      input: BloquearUsuarioInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const target = await nutritionists.findWithSubscription(targetId);
      if (!target) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode bloquear a si mesmo.",
        };
      }
      if (target.bloqueadoEm !== null) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário já está bloqueado.",
        };
      }
      // Trava do último admin: bloquear o único administrador deixaria
      // o sistema sem ninguém para desbloquear quem quer que seja.
      if (target.papel === "ADMINISTRADOR") {
        const admins = await nutritionists.countAdmins();
        if (admins <= 1) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              "Não é possível bloquear o último administrador do sistema.",
          };
        }
      }

      const updated = await nutritionists.bloquear(
        targetId,
        input.observacoes
      );
      await sessions.revokeSessions(targetId);
      // O detalhe da auditoria identifica quem foi bloqueado pelo
      // nome, além do motivo (ver docs/decisoes.md): antes aparecia
      // só o motivo e o admin não sabia de quem era o registro sem
      // cruzar o entidade_id.
      await audit.record({
        nutricionistaId: ownerId,
        acao: "USUARIO_BLOQUEADO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Usuário bloqueado: ${target.nome}. Motivo: ${input.observacoes}`,
      });

      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Desbloquear usuário: reverte o bloqueio (as sessões revogadas não
    // voltam — o usuário entra novamente com e-mail e senha).
    async desbloquearUsuario(
      sessionId: string,
      targetId: string,
      input: DesbloquearUsuarioInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const target = await nutritionists.findWithSubscription(targetId);
      if (!target) return { success: false, reason: "NOT_FOUND" };

      if (target.bloqueadoEm === null) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário não está bloqueado.",
        };
      }

      const updated = await nutritionists.desbloquear(targetId);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "USUARIO_DESBLOQUEADO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Usuário desbloqueado. Motivo: ${input.observacoes}`,
      });

      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Senha padrão do sistema (ver docs/decisoes.md): configuração
    // persistida em `configuracoes_sistema`, legível e alterável só
    // pelo admin. Null sem nenhuma definida — nesse caso o reset é
    // recusado até o admin definir uma (não há senha fixa em código).
    async getSenhaPadrao(
      sessionId: string
    ): Promise<AdminServiceResult<{ senhaPadrao: string | null }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
      return {
        success: true,
        data: { senhaPadrao: await configuracoesSistema.getSenhaPadrao() },
      };
    },

    async atualizarSenhaPadrao(
      sessionId: string,
      input: SenhaPadraoUpdate
    ): Promise<AdminServiceResult<{ senhaPadrao: string }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
      const senhaPadrao = await configuracoesSistema.updateSenhaPadrao(
        input.senhaPadrao,
        ownerId
      );
      await audit.record({
        nutricionistaId: ownerId,
        acao: "SENHA_PADRAO_ALTERADA",
        entidade: "configuracoes",
        entidadeId: null,
        detalhes: "Senha padrão do reset alterada.",
      });
      return { success: true, data: { senhaPadrao } };
    },

    // Reset de senha pelo admin (ver docs/decisoes.md): volta a senha
    // do nutricionista para a senha padrão atual e marca a troca
    // obrigatória no próximo login. As sessões dele são revogadas na
    // hora — um login antigo não sobrevive ao reset. O admin não reseta
    // a própria senha (usa a troca na aba Conta); a senha do alvo nunca
    // viaja na resposta, só a flag de troca pendente.
    async resetarSenha(
      sessionId: string,
      targetId: string
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const target = await nutritionists.findWithSubscription(targetId);
      if (!target) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Você não pode resetar a própria senha. Troque-a na aba Conta, em Configurações.",
        };
      }

      const senhaPadrao = await configuracoesSistema.getSenhaPadrao();
      if (!senhaPadrao) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Defina a senha padrão antes de resetar a senha de um usuário.",
        };
      }

      const senhaHash = await argon2.hash(senhaPadrao, {
        type: argon2.argon2id,
      });
      const updated = await nutritionists.resetPasswordToDefault(
        targetId,
        senhaHash
      );
      await sessions.revokeSessions(targetId);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "SENHA_RESETADA_PELO_ADMIN",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Senha de ${target.nome} redefinida para a senha padrão. Troca obrigatória no próximo login.`,
      });

      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    async metrics(
      sessionId: string
    ): Promise<AdminServiceResult<AdminMetricasResponse>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const rows = await nutritionists.findAllWithSubscription();
      return {
        success: true,
        data: { metricas: calcularMetricasAdmin(rows) },
      };
    },

    // Status do envio de e-mail do admin: só diz se o SES está
    // configurado (remetente + região). O envio em si ainda não existe —
    // depende do item 6 do roadmap (conta AWS, remetente verificado,
    // saída do sandbox); a seção de e-mail fica bloqueada até lá.
    async emailStatus(
      sessionId: string
    ): Promise<AdminServiceResult<{ configurado: boolean }>> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
      const configurado = Boolean(
        process.env.SES_FROM &&
          (process.env.SES_REGION ?? process.env.AWS_DEFAULT_REGION)
      );
      return { success: true, data: { configurado } };
    },

    // Modo persona (ver docs/decisoes.md): o admin passa a agir em nome
    // de um nutricionista. Estas rotas só validam o alvo e registram a
    // auditoria de entrada/saída — não criam estado no servidor: o modo
    // vive no cliente e cada requisição de agenda revalida o header
    // (ver personaService.ts). O alvo precisa ser um nutricionista
    // existente, diferente de quem chama; agir como outro admin não
    // faz sentido e é rejeitado.
    async iniciarPersona(
      sessionId: string,
      nutricionistaId: string
    ): Promise<
      AdminServiceResult<{
        persona: { nutricionistaId: string; nome: string; email: string };
      }>
    > {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const alvo = await nutritionists.findWithSubscription(nutricionistaId);
      if (!alvo) return { success: false, reason: "NOT_FOUND" };
      if (alvo.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode entrar no modo persona como você mesmo.",
        };
      }
      if (alvo.papel !== "NUTRICIONISTA") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "O modo persona só pode ser usado em nome de um nutricionista.",
        };
      }

      await audit.record({
        nutricionistaId: ownerId,
        acao: "PERSONA_INICIADA",
        entidade: "nutricionista",
        entidadeId: alvo.id,
        detalhes: `Modo persona iniciado em nome de ${alvo.nome} (${alvo.email})`,
      });
      return {
        success: true,
        data: {
          persona: {
            nutricionistaId: alvo.id,
            nome: alvo.nome,
            email: alvo.email,
          },
        },
      };
    },

    async encerrarPersona(
      sessionId: string,
      nutricionistaId: string
    ): Promise<
      AdminServiceResult<{
        persona: { nutricionistaId: string; nome: string; email: string };
      }>
    > {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const alvo = await nutritionists.findWithSubscription(nutricionistaId);
      if (!alvo) return { success: false, reason: "NOT_FOUND" };
      if (alvo.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode entrar no modo persona como você mesmo.",
        };
      }
      if (alvo.papel !== "NUTRICIONISTA") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "O modo persona só pode ser usado em nome de um nutricionista.",
        };
      }

      await audit.record({
        nutricionistaId: ownerId,
        acao: "PERSONA_ENCERRADA",
        entidade: "nutricionista",
        entidadeId: alvo.id,
        detalhes: `Modo persona encerrado (em nome de ${alvo.nome}, ${alvo.email})`,
      });
      return {
        success: true,
        data: {
          persona: {
            nutricionistaId: alvo.id,
            nome: alvo.nome,
            email: alvo.email,
          },
        },
      };
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;
