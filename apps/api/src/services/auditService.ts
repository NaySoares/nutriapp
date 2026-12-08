import type {
  AuditListFilters,
  AuditRecordInput,
  AuditRepository,
} from "../repositories/auditRepository.js";

// Serviços recebem apenas o `record`. A gravação é best-effort
// e nunca lança um erro ao gravar para não quebrar o fluxo
// principal (login, cadastro etc.).
export type AuditRecorder = {
  record: (input: AuditRecordInput) => Promise<unknown>;
};

export function createAuditService({ audit }: { audit: AuditRepository }) {
  return {
    async record(input: AuditRecordInput) {
      try {
        await audit.record(input);
      } catch {
        // best-effort (ver acima): a falha fica só no log da API.
      }
    },

    async list(filters: AuditListFilters) {
      const { items, total } = await audit.list(filters);

      // O resumo respeita período e usuário, mas ignora os filtros de ação
      // e de resultado: filtrar por "falha de login" não pode zerar o KPI
      // de "logins com sucesso", senão os cartões perdem o sentido.
      const base = {
        de: filters.de,
        ate: filters.ate,
        nutricionistaId: filters.nutricionistaId,
      };
      const [totalEventos, loginsSucesso, loginsFalha, usuarios] =
        await Promise.all([
          audit.count(base),
          audit.count({ ...base, acao: "LOGIN_SUCESSO" }),
          audit.count({ ...base, acao: "LOGIN_FALHA" }),
          audit.listUsers(base),
        ]);

      return {
        auditoria: {
          items,
          page: filters.page,
          pageSize: filters.pageSize,
          total,
        },
        resumo: {
          totalEventos,
          loginsSucesso,
          loginsFalha,
          usuariosAtivos: usuarios.length,
          usuarios,
        },
      };
    },
  };
}

export type AuditService = ReturnType<typeof createAuditService>;
