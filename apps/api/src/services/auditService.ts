import { nomeComPrefixo } from "@salgaapp/shared";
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

      // Nome de exibição com prefixo (Dr./Dra.) composto na API: a
      // auditoria só exibe o nome; a ordenação da lista de usuários
      // continua pelo nome puro no repositório.
      const itemsComPrefixo = items.map((item) => ({
        ...item,
        nutricionista: item.nutricionista
          ? {
              id: item.nutricionista.id,
              nome: nomeComPrefixo(
                item.nutricionista.nome,
                item.nutricionista.prefixoNome
              ),
              email: item.nutricionista.email,
            }
          : item.nutricionista,
      }));
      const usuariosComPrefixo = usuarios.map((usuario) => ({
        id: usuario.id,
        nome: nomeComPrefixo(usuario.nome, usuario.prefixoNome),
        email: usuario.email,
      }));

      return {
        auditoria: {
          items: itemsComPrefixo,
          page: filters.page,
          pageSize: filters.pageSize,
          total,
        },
        resumo: {
          totalEventos,
          loginsSucesso,
          loginsFalha,
          usuariosAtivos: usuarios.length,
          usuarios: usuariosComPrefixo,
        },
      };
    },
  };
}

export type AuditService = ReturnType<typeof createAuditService>;
