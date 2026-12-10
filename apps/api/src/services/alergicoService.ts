import type { AlergicoCreateInput, ListAlergicosResult, CreateAlergicoResult } from "@salgaapp/shared";
import { normalizeSearchName } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AlergicoFilters, AlergicoRepository } from "../repositories/alergicoRepository.js";
import type { AuditRecorder } from "./auditService.js";

type AlergicoServiceDependencies = {
  sessions: SessionRepository;
  alergicos: AlergicoRepository;
  // Opcional: sem ele o serviço funciona, só não registra auditoria.
  audit?: AuditRecorder;
};

/** Erro de unicidade do Prisma (corrida entre duas criações do mesmo nome). */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export function createAlergicoService({
  sessions,
  alergicos,
  audit,
}: AlergicoServiceDependencies) {
  return {
    async list(sessionId: string, filters: AlergicoFilters): Promise<ListAlergicosResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const result = await alergicos.list(filters);
      return { success: true, data: result };
    },

    /**
     * Criação livre (governança do catálogo, como alimentos/receitas):
     * qualquer nutricionista cria, sem aprovação. Idempotente pelo
     * `nomeBusca`: se o nome já existe (sem acento, sem maiúscula), devolve
     * o registro existente em vez de duplicar — a ficha usa isso quando o
     * digitado não apareceu na busca (corrida ou diferença de acento).
     */
    async create(sessionId: string, input: AlergicoCreateInput): Promise<CreateAlergicoResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };

      const nome = input.nome.trim();
      const nomeBusca = normalizeSearchName(nome);
      const existente = await alergicos.findByNomeBusca(nomeBusca);
      if (existente) return { success: true, data: existente, jaExistia: true };

      let result;
      try {
        result = await alergicos.create({ nome, nomeBusca }, ownerId);
      } catch (error) {
        // Corrida: outro nutricionista criou o mesmo nome entre o
        // `findByNomeBusca` e o `create` — devolve o existente.
        if (!isUniqueViolation(error)) throw error;
        const criadoNaCorrida = await alergicos.findByNomeBusca(nomeBusca);
        if (!criadoNaCorrida) throw error;
        return { success: true, data: criadoNaCorrida, jaExistia: true };
      }

      await audit?.record({
        nutricionistaId: ownerId,
        acao: "ALERGICO_CRIADO",
        entidade: "alergico",
        entidadeId: result.id,
        detalhes: result.nome,
      });

      return { success: true, data: result };
    },
  };
}

export type AlergicoService = ReturnType<typeof createAlergicoService>;
