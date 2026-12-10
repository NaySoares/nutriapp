import {
  PLANOS_ASSINATURA,
  type AdminMetricasResponse,
  type AdminUsuario,
  type AdminUsuariosQuery,
  type AtualizarPapelInput,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  AdminUserRow,
  NutritionistRepository,
} from "../repositories/nutritionistRepository.js";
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
    statusPagamento: row.assinatura ? row.assinatura.status : "sem_plano",
  };
}

function rotuloPapel(papel: "NUTRICIONISTA" | "ADMINISTRADOR"): string {
  return papel === "ADMINISTRADOR" ? "Administrador" : "Nutricionista";
}

/**
 * Agrega as métricas da área de admin a partir de todos os usuários com
 * assinatura. "Ativo" é quem tem assinatura ativa ou em teste; "novo no
 * mês" usa o mês corrente em UTC; cancelamentos recentes são os 5 com
 * atualização mais recente.
 */
export function calcularMetricasAdmin(
  rows: AdminUserRow[],
  agora = new Date()
): AdminMetricasResponse["metricas"] {
  const inicioMes = new Date(
    Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1)
  );

  const porStatus = (
    ["sem_plano", "ativa", "inadimplente", "cancelada", "teste"] as const
  ).map((status) => ({
    status,
    total:
      status === "sem_plano"
        ? rows.filter((row) => !row.assinatura).length
        : rows.filter((row) => row.assinatura?.status === status).length,
  }));

  return {
    totalUsuarios: rows.length,
    usuariosAtivos: rows.filter(
      (row) =>
        row.assinatura?.status === "ativa" ||
        row.assinatura?.status === "teste"
    ).length,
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
