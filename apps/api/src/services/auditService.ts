import { nomeComPrefixo } from "@salgaapp/shared";
import type {
  AuditListFilters,
  AuditRecordInput,
  AuditRepository,
} from "../repositories/auditRepository.js";

// Serviços recebem apenas o `record`. A gravação é best-effort
// e nunca lança um erro ao gravar para não quebrar o fluxo
// principal (login, cadastro etc.): derrubar login/cadastro porque a
// tabela de auditoria falhou travaria todo mundo fora do sistema por
// um problema que não é do usuário. Best-effort, porém, não é
// silencioso (B3): a falha vira log de erro estruturado no servidor
// (evento `auditoria_falha_gravacao`), que é o ponto de alerta —
// monitorar esse evento no log da API em produção. O log NÃO leva
// `detalhes` (pode conter nome de paciente, motivo etc.): só ação,
// entidade, resultado e o erro.
export type AuditRecorder = {
  record: (input: AuditRecordInput) => Promise<unknown>;
};

/** Logger estruturado mínimo (compatível com o `app.log` do Fastify/pino). */
export type AuditLogger = {
  error: (obj: Record<string, unknown>, msg?: string) => void;
};

const defaultLogger: AuditLogger = {
  error: (obj, msg) =>
    console.error(JSON.stringify({ level: "error", ...obj, msg })),
};

export function createAuditService({
  audit,
  logger = defaultLogger,
}: {
  audit: AuditRepository;
  logger?: AuditLogger;
}) {
  return {
    async record(input: AuditRecordInput) {
      try {
        await audit.record(input);
      } catch (error) {
        logger.error(
          {
            evento: "auditoria_falha_gravacao",
            acao: input.acao,
            entidade: input.entidade,
            sucesso: input.sucesso ?? true,
            nutricionistaId: input.nutricionistaId ?? null,
            err: {
              name: error instanceof Error ? error.name : "Error",
              message:
                error instanceof Error ? error.message : String(error),
              ...(
                typeof error === "object" &&
                error !== null &&
                "code" in error
                  ? { code: String(error.code) }
                  : {}
              ),
            },
          },
          "Falha ao gravar evento de auditoria"
        );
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
